variable "environment" {
  description = "Environment name: local, staging or production."
  type        = string
  default     = "local"

  validation {
    condition     = contains(["local", "staging", "production"], var.environment)
    error_message = "environment must be local, staging or production."
  }
}

variable "region" {
  type    = string
  default = "us-east-1"
}

variable "localstack" {
  description = "True when deploying to LocalStack (changes only the API URL format)."
  type        = bool
  default     = false
}

variable "bucket_suffix" {
  description = "S3 bucket names are globally unique on real AWS; e.g. use the account id."
  type        = string
  default     = ""
}

variable "force_destroy_buckets" {
  description = "Allow `terraform destroy` to delete non-empty buckets (local only!)."
  type        = bool
  default     = false
}

variable "frontend_origins" {
  description = "Browser origins allowed by CORS (API and S3 uploads)."
  type        = list(string)
  default     = ["http://localhost:3000"]
}

variable "frontend_url" {
  type    = string
  default = "http://localhost:3000"
}

variable "api_zip_path" {
  type    = string
  default = "../../build/api.zip"
}

variable "processor_zip_path" {
  type    = string
  default = "../../build/processor.zip"
}

variable "processor_memory_mb" {
  description = "Lambda CPU scales with memory; FFmpeg benefits from more vCPUs."
  type        = number
  default     = 3008
}

variable "processor_timeout_seconds" {
  description = "Hard Lambda maximum is 900 s (15 min)."
  type        = number
  default     = 900
}

variable "processor_ephemeral_mb" {
  description = "/tmp size for source + outputs (512 MB default, 10240 MB max)."
  type        = number
  default     = 10240
}

variable "processor_reserved_concurrency" {
  description = "Cap on parallel transcodes (cost/blast-radius control). -1 = unreserved."
  type        = number
  default     = -1
}

variable "log_retention_days" {
  type    = number
  default = 14
}

variable "auth_mode" {
  description = "local (API-issued RS256 tokens) or cognito."
  type        = string
  default     = "local"

  validation {
    condition     = contains(["local", "cognito"], var.auth_mode)
    error_message = "auth_mode must be local or cognito."
  }
}

variable "jwt_private_key_pem" {
  description = "RSA private key for local auth mode. Pass via TF_VAR_jwt_private_key_pem."
  type        = string
  default     = ""
  sensitive   = true
}

# ---- Amazon Cognito (auth_mode = "cognito") ------------------------------------------------
variable "access_token_minutes" {
  description = "Lifetime of access tokens. The frontend refreshes them silently."
  type        = number
  default     = 60

  validation {
    condition     = var.access_token_minutes >= 5 && var.access_token_minutes <= 1440
    error_message = "Cognito allows 5 to 1440 minutes."
  }
}

variable "refresh_token_days" {
  description = "How long a student stays signed in on a device without entering a password."
  type        = number
  default     = 30
}

variable "ses_email_identity_arn" {
  description = "Optional verified Amazon SES identity for verification e-mails. Empty = Cognito's built-in sender (50 e-mails/day)."
  type        = string
  default     = ""
}

variable "email_from_address" {
  description = "Optional From address when ses_email_identity_arn is set, e.g. \"EduStream <no-reply@example.et>\"."
  type        = string
  default     = ""
}

variable "payment_gateway" {
  type    = string
  default = "mock"

  validation {
    condition     = contains(["mock", "chapa"], var.payment_gateway)
    error_message = "payment_gateway must be mock or chapa."
  }
}

variable "s3_public_endpoint_url" {
  description = "Browser-reachable S3 endpoint for pre-signed URLs (LocalStack only)."
  type        = string
  default     = ""
}

variable "media_url_ttl_seconds" {
  type    = number
  default = 900
}

variable "enable_point_in_time_recovery" {
  type    = bool
  default = false
}

# ---- Cost control (real AWS) ---------------------------------------------------------------
variable "budget_alert_email" {
  description = "E-mail for monthly cost alerts. Empty = no budget alarm."
  type        = string
  default     = ""
}

variable "monthly_budget_usd" {
  description = "Monthly cost limit (USD) that triggers the alert e-mails."
  type        = number
  default     = 10
}
