terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Local development keeps state in a local file (ignored by git). For a shared AWS
  # environment use a remote, encrypted, locked backend instead, e.g.:
  # backend "s3" { bucket = "<state-bucket>" key = "edustream/terraform.tfstate"
  #                region = "<region>" use_lockfile = true encrypt = true }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = "ethiocloud-edustream"
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}

data "aws_caller_identity" "current" {}
