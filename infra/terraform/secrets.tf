# Local auth mode only: the API's RSA signing key lives in Secrets Manager, and the Lambda
# reads it at cold start (it is never put in an environment variable).
# Caveat: a value set through Terraform is also stored in the Terraform state file, which
# is why state must be encrypted and access-controlled. In production (auth_mode=cognito)
# no signing key exists at all.

resource "aws_secretsmanager_secret" "jwt" {
  count                   = var.auth_mode == "local" ? 1 : 0
  name                    = "edustream/${var.environment}/jwt-private-key"
  recovery_window_in_days = local.production ? 7 : 0
}

resource "aws_secretsmanager_secret_version" "jwt" {
  count         = var.auth_mode == "local" ? 1 : 0
  secret_id     = aws_secretsmanager_secret.jwt[0].id
  secret_string = var.jwt_private_key_pem

  lifecycle {
    precondition {
      condition     = length(var.jwt_private_key_pem) > 0
      error_message = "Set TF_VAR_jwt_private_key_pem (scripts/dev_keys.sh creates one)."
    }
  }
}

# ---- Chapa payment keys (payment_gateway = "chapa") -------------------------------------
# Terraform creates only the empty secret *containers*. The values are written once by
# scripts/set_chapa_secrets.sh (straight from your terminal to Secrets Manager), so the
# keys never appear in Terraform files, state, plans or Lambda environment variables.
locals {
  chapa_secrets = var.payment_gateway == "chapa" ? toset(["chapa-secret-key", "chapa-webhook-secret"]) : toset([])
}

resource "aws_secretsmanager_secret" "chapa" {
  for_each                = local.chapa_secrets
  name                    = "edustream/${var.environment}/${each.key}"
  description             = each.key == "chapa-secret-key" ? "Chapa API secret key (CHASECK...)" : "Chapa webhook secret (Chapa dashboard > Webhooks)"
  recovery_window_in_days = local.production ? 7 : 0
}
