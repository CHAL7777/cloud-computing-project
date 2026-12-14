# Amazon Cognito user pool (auth_mode = "cognito"; real AWS — LocalStack's free plan has
# no Cognito, so local development keeps the API-issued tokens of auth_mode = "local").
#
# Cognito owns the credentials: password hashes, e-mail verification codes, brute-force
# lockout, token signing and refresh. The API calls it with a *public* app client (no
# secret to leak) and assigns roles as groups, which only the API's IAM role can change.

locals {
  cognito = var.auth_mode == "cognito"
}

resource "aws_cognito_user_pool" "this" {
  count = local.cognito ? 1 : 0
  name  = "${local.name}-users"

  # Lite covers everything used here (password sign-in, groups, e-mail codes) and is the
  # cheapest tier once the monthly free allowance of active users is used up.
  user_pool_tier = "LITE"

  # Students sign in with their e-mail address; "Abebe@x.et" and "abebe@x.et" are one user.
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  username_configuration {
    case_sensitive = false
  }

  # Matches the sign-up form: 8+ characters with a letter and a number.
  password_policy {
    minimum_length                   = 8
    require_lowercase                = true
    require_numbers                  = true
    require_uppercase                = false
    require_symbols                  = false
    temporary_password_validity_days = 3
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "Your EduStream code"
    email_message        = "Your EduStream code is {####}. Enter it on the sign-up page to verify your e-mail address. If you did not ask for this, ignore this message."
  }

  # COGNITO_DEFAULT sends from no-reply@verificationemail.com and is capped at 50 e-mails
  # per day — fine for testing. For launch, verify a domain in Amazon SES and set
  # ses_email_identity_arn + email_from_address.
  email_configuration {
    email_sending_account = var.ses_email_identity_arn == "" ? "COGNITO_DEFAULT" : "DEVELOPER"
    source_arn            = var.ses_email_identity_arn == "" ? null : var.ses_email_identity_arn
    from_email_address    = var.email_from_address == "" ? null : var.email_from_address
  }

  admin_create_user_config {
    allow_admin_create_user_only = false # self sign-up through the API
  }

  # A changed e-mail address only takes effect after the new address is verified.
  user_attribute_update_settings {
    attributes_require_verification_before_update = ["email"]
  }

  deletion_protection = local.production ? "ACTIVE" : "INACTIVE"
  mfa_configuration   = "OFF"
}

resource "aws_cognito_user_pool_client" "web" {
  count        = local.cognito ? 1 : 0
  name         = "${local.name}-web"
  user_pool_id = aws_cognito_user_pool.this[0].id

  # Public client: the API calls Cognito on the browser's behalf; no client secret exists.
  generate_secret     = false
  explicit_auth_flows = ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]

  # "Unknown user" and "wrong password" get the same answer (no account enumeration).
  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true # /auth/logout revokes the refresh token

  access_token_validity  = var.access_token_minutes
  id_token_validity      = var.access_token_minutes
  refresh_token_validity = var.refresh_token_days
  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }

  read_attributes  = ["email", "email_verified", "name"]
  write_attributes = ["email", "name"]
}

# Roles are groups: they appear in the access token's "cognito:groups" claim, and only the
# API (AdminAddUserToGroup) can assign them.
resource "aws_cognito_user_group" "roles" {
  for_each     = local.cognito ? toset(["STUDENT", "INSTRUCTOR"]) : toset([])
  name         = each.key
  user_pool_id = aws_cognito_user_pool.this[0].id
  description  = each.key == "INSTRUCTOR" ? "Creates courses and uploads lectures" : "Enrolls in courses"
}
