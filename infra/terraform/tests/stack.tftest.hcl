# Offline tests of the Terraform configuration: `terraform test` (run from infra/terraform).
# A mocked AWS provider fakes every API response, so no AWS account or LocalStack is
# needed and nothing is created. They check wiring between resources, not AWS behaviour.
# Requires build/api.zip and build/processor.zip (scripts/build_lambdas.sh).

mock_provider "aws" {
  # Policy documents are rendered by the provider; give the mock a syntactically valid one.
  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}"
    }
  }
  mock_data "aws_caller_identity" {
    defaults = {
      account_id = "123456789012"
    }
  }
  # Attributes other resources validate the format of.
  mock_resource "aws_iam_role" {
    defaults = {
      arn = "arn:aws:iam::123456789012:role/mock"
    }
  }
  mock_resource "aws_api_gateway_rest_api" {
    defaults = {
      execution_arn = "arn:aws:execute-api:eu-central-1:123456789012:mockapi"
    }
  }
  mock_resource "aws_s3_bucket" {
    defaults = {
      arn = "arn:aws:s3:::mock-bucket"
    }
  }
  mock_resource "aws_sqs_queue" {
    defaults = {
      arn = "arn:aws:sqs:eu-central-1:123456789012:mock"
    }
  }
  mock_resource "aws_lambda_function" {
    defaults = {
      arn        = "arn:aws:lambda:eu-central-1:123456789012:function:mock"
      invoke_arn = "arn:aws:apigateway:eu-central-1:lambda:path/2015-03-31/functions/arn:aws:lambda:eu-central-1:123456789012:function:mock/invocations"
    }
  }
  mock_resource "aws_cognito_user_pool" {
    defaults = {
      id  = "eu-central-1_Mock12345"
      arn = "arn:aws:cognito-idp:eu-central-1:123456789012:userpool/eu-central-1_Mock12345"
    }
  }
}

variables {
  environment = "staging"
  region      = "eu-central-1"
}

run "aws_with_cognito_and_chapa" {
  command = apply

  variables {
    auth_mode          = "cognito"
    payment_gateway    = "chapa"
    budget_alert_email = "owner@example.et"
  }

  assert {
    condition     = length(aws_budgets_budget.monthly) == 1
    error_message = "A cost alarm must exist when an alert e-mail is set"
  }

  assert {
    condition     = length(aws_cognito_user_pool.this) == 1
    error_message = "Cognito mode must create a user pool"
  }
  assert {
    condition     = toset(keys(aws_cognito_user_group.roles)) == toset(["STUDENT", "INSTRUCTOR"])
    error_message = "Both role groups must exist"
  }
  assert {
    condition     = aws_cognito_user_pool_client.web[0].generate_secret == false
    error_message = "The app client must be public (no secret)"
  }
  assert {
    condition     = aws_cognito_user_pool_client.web[0].prevent_user_existence_errors == "ENABLED"
    error_message = "Login errors must not reveal whether an account exists"
  }
  assert {
    condition     = contains(aws_cognito_user_pool.this[0].username_attributes, "email")
    error_message = "Users sign in with their e-mail address"
  }
  assert {
    condition     = aws_lambda_function.api.environment[0].variables["AUTH_MODE"] == "cognito"
    error_message = "The API must run in Cognito mode"
  }
  assert {
    condition     = aws_lambda_function.api.environment[0].variables["COGNITO_USER_POOL_ID"] == aws_cognito_user_pool.this[0].id
    error_message = "The API must receive the pool id"
  }
  assert {
    condition     = !contains(keys(aws_lambda_function.api.environment[0].variables), "JWT_PRIVATE_KEY_SECRET_ID")
    error_message = "No signing key exists in Cognito mode"
  }
  assert {
    condition     = length(aws_secretsmanager_secret.jwt) == 0
    error_message = "No JWT secret in Cognito mode"
  }
  assert {
    condition     = aws_lambda_function.api.environment[0].variables["CHAPA_SECRET_KEY_SECRET_ID"] == aws_secretsmanager_secret.chapa["chapa-secret-key"].arn
    error_message = "The API must get the Chapa key's secret ARN, never the key"
  }
  assert {
    condition     = aws_secretsmanager_secret.chapa["chapa-webhook-secret"].name == "edustream/staging/chapa-webhook-secret"
    error_message = "Secret names follow edustream/<environment>/<name>"
  }
  assert {
    condition     = length(aws_s3_bucket_policy.tls_only) == 4
    error_message = "Every bucket must refuse plain-HTTP requests on AWS"
  }
}

run "localstack_development" {
  command = apply

  variables {
    environment         = "local"
    localstack          = true
    auth_mode           = "local"
    payment_gateway     = "mock"
    jwt_private_key_pem = "dummy-test-key"
  }

  assert {
    condition     = length(aws_cognito_user_pool.this) == 0 && length(aws_cognito_user_group.roles) == 0
    error_message = "Local mode creates no Cognito resources"
  }
  assert {
    condition     = length(aws_budgets_budget.monthly) == 0
    error_message = "No budget (LocalStack has no Budgets API) unless an e-mail is set"
  }
  assert {
    condition     = length(aws_secretsmanager_secret.jwt) == 1 && length(aws_secretsmanager_secret.chapa) == 0
    error_message = "Local mode keeps its JWT key and needs no Chapa keys"
  }
  assert {
    condition     = startswith(output.api_base_url, "http://localhost:4566/")
    error_message = "LocalStack URLs go through the local gateway"
  }
}

run "unknown_environment_is_rejected" {
  command = plan

  variables {
    environment = "prod"
  }

  expect_failures = [var.environment]
}
