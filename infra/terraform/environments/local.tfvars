# LocalStack development environment.
environment            = "local"
localstack             = true
force_destroy_buckets  = true
s3_public_endpoint_url = "http://localhost:4566"
frontend_origins       = ["http://localhost:3000"]
frontend_url           = "http://localhost:3000"
auth_mode              = "local"
payment_gateway        = "mock"
log_retention_days     = 7
