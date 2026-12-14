# Least privilege: each Lambda gets its own role with only the actions and resource ARNs
# it needs. Note: LocalStack does not enforce IAM by default, so these policies are
# validated for syntax locally but only *enforced* on real AWS.

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

# ---- Processor -------------------------------------------------------------------------
resource "aws_iam_role" "processor" {
  name               = "${local.name}-processor"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

data "aws_iam_policy_document" "processor" {
  statement {
    sid       = "ReadRawVideos"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.this["raw"].arn}/videos/*"]
  }
  statement {
    sid       = "WriteProcessedMedia"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.this["processed"].arn}/processed/*"]
  }
  statement {
    sid       = "TrackLessonStatus"
    actions   = ["dynamodb:GetItem", "dynamodb:UpdateItem"]
    resources = [aws_dynamodb_table.lessons.arn]
  }
  statement {
    sid       = "WriteLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.processor.arn}:*"]
  }
  statement {
    sid       = "DeadLetter"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.processing_failures.arn]
  }
}

resource "aws_iam_role_policy" "processor" {
  role   = aws_iam_role.processor.id
  policy = data.aws_iam_policy_document.processor.json
}

# ---- API -------------------------------------------------------------------------------
resource "aws_iam_role" "api" {
  name               = "${local.name}-api"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

data "aws_iam_policy_document" "api" {
  statement {
    # Pre-signed URLs carry the permissions of the role that signed them.
    sid     = "SignUploads"
    actions = ["s3:PutObject"]
    resources = [
      "${aws_s3_bucket.this["raw"].arn}/videos/*",
      "${aws_s3_bucket.this["raw"].arn}/documents/*",
    ]
  }
  statement {
    sid     = "InspectUploadsAndSignDownloads"
    actions = ["s3:GetObject"]
    resources = [
      "${aws_s3_bucket.this["raw"].arn}/videos/*",
      "${aws_s3_bucket.this["raw"].arn}/documents/*",
      "${aws_s3_bucket.this["processed"].arn}/processed/*",
    ]
  }
  statement {
    sid       = "PublishDocuments"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.this["processed"].arn}/processed/*"]
  }
  statement {
    # TransactWriteItems is authorized through the underlying Put/Update actions.
    sid = "AppData"
    actions = [
      "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:Query",
      "dynamodb:ConditionCheckItem",
    ]
    resources = concat(local.all_table_arns, [for arn in local.all_table_arns : "${arn}/index/*"])
  }
  statement {
    sid       = "WriteLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.api.arn}:*"]
  }
  statement {
    # Only when an unverified sign-up is replaced: its stale profile is removed.
    sid       = "RemoveStaleProfiles"
    actions   = ["dynamodb:DeleteItem"]
    resources = [aws_dynamodb_table.users.arn]
  }
  dynamic "statement" {
    for_each = aws_secretsmanager_secret.jwt
    content {
      sid       = "ReadSigningKey"
      actions   = ["secretsmanager:GetSecretValue"]
      resources = [statement.value.arn]
    }
  }
  dynamic "statement" {
    for_each = length(aws_secretsmanager_secret.chapa) > 0 ? [1] : []
    content {
      sid       = "ReadPaymentKeys"
      actions   = ["secretsmanager:GetSecretValue"]
      resources = [for secret in aws_secretsmanager_secret.chapa : secret.arn]
    }
  }
  dynamic "statement" {
    # Public Cognito calls (SignUp, InitiateAuth, ...) need no IAM; these admin calls do:
    # assigning the role group, and replacing or rolling back an unfinished sign-up.
    for_each = aws_cognito_user_pool.this
    content {
      sid = "ManageAccounts"
      actions = [
        "cognito-idp:AdminAddUserToGroup",
        "cognito-idp:AdminGetUser",
        "cognito-idp:AdminDeleteUser",
      ]
      resources = [statement.value.arn]
    }
  }
}

resource "aws_iam_role_policy" "api" {
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api.json
}
