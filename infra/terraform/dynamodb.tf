# On-demand (PAY_PER_REQUEST) billing: no capacity planning, $0 when idle.
# Table and index definitions are mirrored in backend/tests/conftest.py.

locals {
  production = var.environment == "production"
}

resource "aws_dynamodb_table" "users" {
  name                        = "edustream-users"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "userId"
  deletion_protection_enabled = local.production

  attribute {
    name = "userId"
    type = "S"
  }

  point_in_time_recovery {
    enabled = var.enable_point_in_time_recovery
  }
}

resource "aws_dynamodb_table" "courses" {
  name                        = "edustream-courses"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "courseId"
  deletion_protection_enabled = local.production

  attribute {
    name = "courseId"
    type = "S"
  }
  attribute {
    name = "status"
    type = "S"
  }
  attribute {
    name = "instructorId"
    type = "S"
  }
  attribute {
    name = "createdAt"
    type = "S"
  }

  global_secondary_index {
    name            = "status-createdAt-index"
    projection_type = "ALL"

    key_schema {
      attribute_name = "status"
      key_type       = "HASH"
    }
    key_schema {
      attribute_name = "createdAt"
      key_type       = "RANGE"
    }
  }

  global_secondary_index {
    name            = "instructorId-createdAt-index"
    projection_type = "ALL"

    key_schema {
      attribute_name = "instructorId"
      key_type       = "HASH"
    }
    key_schema {
      attribute_name = "createdAt"
      key_type       = "RANGE"
    }
  }

  point_in_time_recovery {
    enabled = var.enable_point_in_time_recovery
  }
}

resource "aws_dynamodb_table" "lessons" {
  name                        = "edustream-lessons"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "courseId"
  range_key                   = "lessonId"
  deletion_protection_enabled = local.production

  attribute {
    name = "courseId"
    type = "S"
  }
  attribute {
    name = "lessonId"
    type = "S"
  }

  point_in_time_recovery {
    enabled = var.enable_point_in_time_recovery
  }
}

resource "aws_dynamodb_table" "enrollments" {
  name                        = "edustream-enrollments"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "userId"
  range_key                   = "courseId"
  deletion_protection_enabled = local.production

  attribute {
    name = "userId"
    type = "S"
  }
  attribute {
    name = "courseId"
    type = "S"
  }

  global_secondary_index {
    name            = "courseId-userId-index"
    projection_type = "ALL"

    key_schema {
      attribute_name = "courseId"
      key_type       = "HASH"
    }
    key_schema {
      attribute_name = "userId"
      key_type       = "RANGE"
    }
  }

  point_in_time_recovery {
    enabled = var.enable_point_in_time_recovery
  }
}

resource "aws_dynamodb_table" "payments" {
  name                        = "edustream-payments"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "txRef"
  deletion_protection_enabled = local.production

  attribute {
    name = "txRef"
    type = "S"
  }
  attribute {
    name = "userId"
    type = "S"
  }
  attribute {
    name = "createdAt"
    type = "S"
  }

  global_secondary_index {
    name            = "userId-createdAt-index"
    projection_type = "ALL"

    key_schema {
      attribute_name = "userId"
      key_type       = "HASH"
    }
    key_schema {
      attribute_name = "createdAt"
      key_type       = "RANGE"
    }
  }

  point_in_time_recovery {
    enabled = var.enable_point_in_time_recovery
  }
}

# The fake gateway's own ledger — exists only when the mock gateway is selected.
resource "aws_dynamodb_table" "mock_gateway_ledger" {
  count        = var.payment_gateway == "mock" ? 1 : 0
  name         = "edustream-mock-gateway-ledger"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "txRef"

  attribute {
    name = "txRef"
    type = "S"
  }
}

locals {
  app_tables = [
    aws_dynamodb_table.users,
    aws_dynamodb_table.courses,
    aws_dynamodb_table.lessons,
    aws_dynamodb_table.enrollments,
    aws_dynamodb_table.payments,
  ]
  all_table_arns = concat(
    [for t in local.app_tables : t.arn],
    [for t in aws_dynamodb_table.mock_gateway_ledger : t.arn],
  )
}
