output "api_base_url" {
  value = local.api_base_url
}

output "raw_bucket" {
  value = aws_s3_bucket.this["raw"].id
}

output "processed_bucket" {
  value = aws_s3_bucket.this["processed"].id
}

output "frontend_bucket" {
  value = aws_s3_bucket.this["frontend"].id
}

output "tables" {
  value = { for t in local.app_tables : t.name => t.arn }
}

output "processor_function" {
  value = aws_lambda_function.processor.function_name
}

output "api_function" {
  value = aws_lambda_function.api.function_name
}

output "processing_failures_queue_url" {
  value = aws_sqs_queue.processing_failures.url
}

output "cognito_user_pool_id" {
  value = local.cognito ? aws_cognito_user_pool.this[0].id : null
}

output "cognito_app_client_id" {
  description = "Public app client id (not a secret)."
  value       = local.cognito ? aws_cognito_user_pool_client.web[0].id : null
}

output "chapa_secret_names" {
  description = "Fill these once with scripts/set_chapa_secrets.sh."
  value       = [for secret in aws_secretsmanager_secret.chapa : secret.name]
}

output "chapa_webhook_url" {
  description = "Paste into Chapa dashboard > Settings > Webhooks."
  value       = "${local.api_base_url}/payments/webhook/chapa"
}

output "frontend_env" {
  description = "Put this line in frontend/.env.local, then rebuild the frontend."
  value       = "NEXT_PUBLIC_API_URL=${local.api_base_url}"
}

output "region" {
  value = var.region
}
