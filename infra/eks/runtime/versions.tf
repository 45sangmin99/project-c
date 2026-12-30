terraform {
  required_version = ">= 1.11, < 2"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
  backend "s3" {
    region       = "ap-northeast-2"
    encrypt      = true
    use_lockfile = true
    key          = "sphinx/runtime/dev/terraform.tfstate"
  }
}

variable "account_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "AWS account ID is required."
  }
}

provider "aws" {
  region              = "ap-northeast-2"
  allowed_account_ids = [var.account_id]
  default_tags {
    tags = {
      ManagedBy     = "sphinx-runtime"
      Environment   = var.environment
      SphinxRuntime = var.runtime_id
    }
  }
}
