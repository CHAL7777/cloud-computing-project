locals {
  name   = "edustream-${var.environment}"
  suffix = var.bucket_suffix == "" ? "" : "-${var.bucket_suffix}"

  buckets = {
    raw       = "ethio-edu-raw-uploads${local.suffix}"
    processed = "ethio-edu-processed-media${local.suffix}"
    frontend  = "ethio-edu-frontend${local.suffix}"
    # Lambda zips above 50 MB (the processor carries FFmpeg) must be deployed from S3.
    artifacts = "ethio-edu-lambda-artifacts${local.suffix}"
  }
}

resource "aws_s3_bucket" "this" {
  for_each      = local.buckets
  bucket        = each.value
  force_destroy = var.force_destroy_buckets
}

# Defense in depth: even a mistaken public ACL or policy cannot expose objects.
resource "aws_s3_bucket_public_access_block" "this" {
  for_each                = aws_s3_bucket.this
  bucket                  = each.value.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ACLs disabled: access is decided only by IAM and bucket policies.
resource "aws_s3_bucket_ownership_controls" "this" {
  for_each = aws_s3_bucket.this
  bucket   = each.value.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "this" {
  for_each = aws_s3_bucket.this
  bucket   = each.value.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# Refuse any request not made over HTTPS (enforced on AWS; LocalStack does not evaluate
# bucket policies unless IAM enforcement is enabled).
data "aws_iam_policy_document" "tls_only" {
  for_each = aws_s3_bucket.this
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [each.value.arn, "${each.value.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "tls_only" {
  for_each   = { for k, v in aws_s3_bucket.this : k => v if !var.localstack }
  bucket     = each.value.id
  policy     = data.aws_iam_policy_document.tls_only[each.key].json
  depends_on = [aws_s3_bucket_public_access_block.this]
}

# Browsers upload directly to the raw bucket with a pre-signed POST.
resource "aws_s3_bucket_cors_configuration" "raw" {
  bucket = aws_s3_bucket.this["raw"].id
  cors_rule {
    allowed_methods = ["POST"]
    allowed_origins = var.frontend_origins
    allowed_headers = ["*"]
    max_age_seconds = 3000
  }
}

# Players fetch byte ranges of processed media with pre-signed GET URLs.
resource "aws_s3_bucket_cors_configuration" "processed" {
  bucket = aws_s3_bucket.this["processed"].id
  cors_rule {
    allowed_methods = ["GET", "HEAD"]
    allowed_origins = var.frontend_origins
    allowed_headers = ["Range"]
    expose_headers  = ["Content-Length", "Content-Range", "Accept-Ranges", "ETag"]
    max_age_seconds = 3000
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "raw" {
  bucket = aws_s3_bucket.this["raw"].id

  rule {
    id     = "abort-incomplete-multipart-uploads"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }

  # Originals are rarely read after processing: cheaper storage class after 30 days.
  rule {
    id     = "originals-to-infrequent-access"
    status = "Enabled"
    filter {
      prefix = "videos/"
    }
    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }
  }
}

resource "aws_lambda_permission" "s3_invoke_processor" {
  statement_id   = "AllowRawBucketInvoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.processor.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = aws_s3_bucket.this["raw"].arn
  source_account = data.aws_caller_identity.current.account_id
}

# Only objects under videos/ trigger processing; PDFs (documents/) never reach FFmpeg.
# Processed files go to a *different* bucket, so the function can never trigger itself.
resource "aws_s3_bucket_notification" "raw_videos" {
  bucket = aws_s3_bucket.this["raw"].id

  lambda_function {
    lambda_function_arn = aws_lambda_function.processor.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "videos/"
  }

  depends_on = [aws_lambda_permission.s3_invoke_processor]
}
