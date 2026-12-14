# ---- Media processor (S3 event -> FFmpeg) ------------------------------------------------
resource "aws_cloudwatch_log_group" "processor" {
  name              = "/aws/lambda/${local.name}-processor"
  retention_in_days = var.log_retention_days
}

# The package key contains its content hash: every build is a new, immutable object.
resource "aws_s3_object" "processor_package" {
  bucket = aws_s3_bucket.this["artifacts"].id
  key    = "lambda/processor-${filesha256(var.processor_zip_path)}.zip"
  source = var.processor_zip_path
}

resource "aws_lambda_function" "processor" {
  function_name    = "${local.name}-processor"
  description      = "Transcodes uploaded lectures to 360p MP4 and 64 kbps MP3"
  role             = aws_iam_role.processor.arn
  runtime          = "python3.12"
  architectures    = ["x86_64"] # the bundled static FFmpeg binary is x86_64
  handler          = "processor.handler.lambda_handler"
  s3_bucket        = aws_s3_object.processor_package.bucket
  s3_key           = aws_s3_object.processor_package.key
  source_code_hash = filebase64sha256(var.processor_zip_path)
  memory_size      = var.processor_memory_mb
  timeout          = var.processor_timeout_seconds

  reserved_concurrent_executions = var.processor_reserved_concurrency

  ephemeral_storage {
    size = var.processor_ephemeral_mb
  }

  environment {
    variables = {
      PROCESSED_BUCKET = aws_s3_bucket.this["processed"].id
      LESSONS_TABLE    = aws_dynamodb_table.lessons.name
      LOG_LEVEL        = "INFO"
    }
  }

  depends_on = [aws_cloudwatch_log_group.processor, aws_iam_role_policy.processor]
}

# Events that still fail after Lambda's automatic retries are parked here for inspection
# and replay instead of being silently lost.
resource "aws_sqs_queue" "processing_failures" {
  name                      = "${local.name}-processing-failures"
  message_retention_seconds = 1209600 # 14 days
}

resource "aws_lambda_function_event_invoke_config" "processor" {
  function_name                = aws_lambda_function.processor.function_name
  maximum_retry_attempts       = 2
  maximum_event_age_in_seconds = 3600

  destination_config {
    on_failure {
      destination = aws_sqs_queue.processing_failures.arn
    }
  }
}

# ---- REST API (FastAPI + Mangum) ------------------------------------------------------------
resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/lambda/${local.name}-api"
  retention_in_days = var.log_retention_days
}

locals {
  api_base_url = (var.localstack
    ? "http://localhost:4566/_aws/execute-api/${aws_api_gateway_rest_api.this.id}/${var.environment}"
    : "https://${aws_api_gateway_rest_api.this.id}.execute-api.${var.region}.amazonaws.com/${var.environment}"
  )

  api_environment = merge(
    {
      APP_ENV               = var.environment
      LOG_LEVEL             = "INFO"
      AUTH_MODE             = var.auth_mode
      RAW_BUCKET            = aws_s3_bucket.this["raw"].id
      PROCESSED_BUCKET      = aws_s3_bucket.this["processed"].id
      USERS_TABLE           = aws_dynamodb_table.users.name
      COURSES_TABLE         = aws_dynamodb_table.courses.name
      LESSONS_TABLE         = aws_dynamodb_table.lessons.name
      ENROLLMENTS_TABLE     = aws_dynamodb_table.enrollments.name
      PAYMENTS_TABLE        = aws_dynamodb_table.payments.name
      CORS_ORIGINS          = jsonencode(var.frontend_origins)
      PUBLIC_API_URL        = local.api_base_url
      FRONTEND_URL          = var.frontend_url
      PAYMENT_GATEWAY       = var.payment_gateway
      MEDIA_URL_TTL_SECONDS = tostring(var.media_url_ttl_seconds)
    },
    var.auth_mode == "local" ? { JWT_PRIVATE_KEY_SECRET_ID = aws_secretsmanager_secret.jwt[0].arn } : {},
    local.cognito ? {
      COGNITO_USER_POOL_ID  = aws_cognito_user_pool.this[0].id
      COGNITO_APP_CLIENT_ID = aws_cognito_user_pool_client.web[0].id
    } : {},
    var.payment_gateway == "chapa" ? {
      CHAPA_SECRET_KEY_SECRET_ID     = aws_secretsmanager_secret.chapa["chapa-secret-key"].arn
      CHAPA_WEBHOOK_SECRET_SECRET_ID = aws_secretsmanager_secret.chapa["chapa-webhook-secret"].arn
    } : {},
    var.s3_public_endpoint_url != "" ? { S3_PUBLIC_ENDPOINT_URL = var.s3_public_endpoint_url } : {},
  )
}

resource "aws_lambda_function" "api" {
  function_name    = "${local.name}-api"
  description      = "EduStream REST API"
  role             = aws_iam_role.api.arn
  runtime          = "python3.12"
  architectures    = ["x86_64"]
  handler          = "lambda_api.handler"
  filename         = var.api_zip_path
  source_code_hash = filebase64sha256(var.api_zip_path)
  memory_size      = 512
  timeout          = 29 # API Gateway's integration timeout

  environment {
    variables = local.api_environment
  }

  depends_on = [aws_cloudwatch_log_group.api, aws_iam_role_policy.api]
}
