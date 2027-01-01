# Owned independently of both dev and the stoppable runtime.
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
    key          = "sphinx/production/base/terraform.tfstate"
  }
}
variable "account_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "Expected account ID required."
  }
}
variable "trial_id" {
  description = "An isolated, disposable rehearsal, with no public DNS, users or real data."
  type        = string
  default     = ""
  validation {
    condition     = var.trial_id == "" || can(regex("^[0-9a-f]{10}$", var.trial_id))
    error_message = "Invalid rehearsal ID."
  }
}
variable "cidr" {
  type    = string
  default = "10.92.0.0/16"
  validation {
    condition     = can(regex("^10\\.[0-9]+\\.0\\.0/16$", var.cidr)) && can(cidrnetmask(var.cidr))
    error_message = "Use a dedicated 10.x.0.0/16 VPC."
  }
}
# Only reviewed network metadata. The shared database and its master secret
# stay outside production state, including when the runtime is removed.
variable "shared_db" {
  type = object({
    identifier     = string
    resource_id    = string
    host           = string
    vpc_id         = string
    security_group = string
    subnets        = map(string)
  })
  default = null
  validation {
    condition = var.trial_id != "" ? var.shared_db == null : try(
      var.shared_db.identifier == "sphinx-judge-dev" && var.cidr == "10.92.0.0/16" &&
      can(regex("^db-[A-Z0-9]{26}$", var.shared_db.resource_id)) &&
      can(regex("^sphinx-judge-dev\\.[a-z0-9]+\\.ap-northeast-2\\.rds\\.amazonaws\\.com$", var.shared_db.host)) &&
      can(regex("^vpc-[a-f0-9]{17}$", var.shared_db.vpc_id)) &&
      can(regex("^sg-[a-f0-9]{17}$", var.shared_db.security_group)) &&
      keys(var.shared_db.subnets) == tolist(["10.88.0.0/20", "10.88.16.0/20"]) &&
      length(distinct(values(var.shared_db.subnets))) == 2 &&
      alltrue([for route in values(var.shared_db.subnets) : can(regex("^rtb-[a-f0-9]{17}$", route))]), false
    )
    error_message = "Live requires the checked shared RDS metadata. Trials must use their own instance."
  }
}
variable "postgres_version" {
  type    = string
  default = "17.12"
}
locals {
  trial  = var.trial_id != ""
  name   = local.trial ? "sphinx-prod-trial-${var.trial_id}" : "sphinx-prod"
  prefix = local.trial ? "SphinxProdTrial${var.trial_id}" : "SphinxProd"
  state  = "${local.name}-state-${var.account_id}-apne2"
  zones  = ["ap-northeast-2a", "ap-northeast-2c"]
  tiers = merge([for tier, first in { public = 0, worker = 2, data = 4 } : { for i, zone in local.zones :
    "${tier}-${zone}" => { zone = zone, tier = tier, index = first + i }
  }]...)
  operator_ip = cidrhost(cidrsubnet(var.cidr, 4, 2), 10)
}
provider "aws" {
  region              = "ap-northeast-2"
  allowed_account_ids = [var.account_id]
  default_tags {
    tags = { Environment = "prod", ManagedBy = "sphinx-prod-base", SphinxBase = local.name }
  }
}

resource "aws_vpc" "prod" {
  cidr_block           = var.cidr
  enable_dns_hostnames = true
  enable_dns_support   = true
  tags                 = { Name = local.name }
}
resource "aws_internet_gateway" "prod" {
  vpc_id = aws_vpc.prod.id
}
resource "aws_subnet" "tier" {
  for_each                = local.tiers
  vpc_id                  = aws_vpc.prod.id
  availability_zone       = each.value.zone
  cidr_block              = cidrsubnet(var.cidr, 4, each.value.index)
  map_public_ip_on_launch = false
  tags                    = merge({ Name = "${local.name}-${each.key}" }, each.value.tier == "public" ? { "kubernetes.io/role/elb" = "1" } : each.value.tier == "worker" ? { "kubernetes.io/role/internal-elb" = "1" } : {})
}
resource "aws_route_table" "tier" {
  for_each = local.tiers
  vpc_id   = aws_vpc.prod.id
}
resource "aws_route_table_association" "tier" {
  for_each       = local.tiers
  route_table_id = aws_route_table.tier[each.key].id
  subnet_id      = aws_subnet.tier[each.key].id
}
resource "aws_route" "public" {
  for_each               = toset(local.zones)
  route_table_id         = aws_route_table.tier["public-${each.key}"].id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.prod.id
}
resource "aws_vpc_endpoint" "s3" {
  vpc_id            = aws_vpc.prod.id
  service_name      = "com.amazonaws.ap-northeast-2.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = [for zone in local.zones : aws_route_table.tier["worker-${zone}"].id]
}
resource "aws_security_group" "db" {
  count  = local.trial ? 1 : 0
  name   = "${local.name}-postgres"
  vpc_id = aws_vpc.prod.id
}
resource "aws_db_subnet_group" "db" {
  count      = local.trial ? 1 : 0
  name       = local.name
  subnet_ids = [for zone in local.zones : aws_subnet.tier["data-${zone}"].id]
}
resource "aws_db_instance" "prod" {
  count                       = local.trial ? 1 : 0
  identifier                  = local.name
  engine                      = "postgres"
  engine_version              = var.postgres_version
  instance_class              = "db.t4g.micro"
  username                    = "sphinx_owner"
  manage_master_user_password = true
  storage_type                = "gp3"
  allocated_storage           = 20
  storage_encrypted           = true
  multi_az                    = false
  deletion_protection         = false
  publicly_accessible         = false
  copy_tags_to_snapshot       = true
  backup_retention_period     = 0
  skip_final_snapshot         = true
  db_subnet_group_name        = aws_db_subnet_group.db[0].name
  vpc_security_group_ids      = [aws_security_group.db[0].id]
  lifecycle { ignore_changes = [allocated_storage, engine_version] }
}
resource "aws_s3_bucket" "artifacts" {
  bucket        = "${local.name}-attempts-${var.account_id}-apne2"
  force_destroy = false
}
resource "aws_s3_bucket_versioning" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_public_access_block" "artifacts" {
  bucket                  = aws_s3_bucket.artifacts.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_policy" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Deny", Principal = "*", Action = "s3:*",
      Resource  = [aws_s3_bucket.artifacts.arn, "${aws_s3_bucket.artifacts.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
  depends_on = [aws_s3_bucket_public_access_block.artifacts]
}
resource "aws_ecr_repository" "prod" {
  count                = local.trial ? 0 : 1
  name                 = "sphinx/prod-eks"
  image_tag_mutability = "IMMUTABLE"
  force_delete         = false
  image_scanning_configuration { scan_on_push = true }
}

output "base" {
  value = {
    name             = local.name
    state            = local.state
    bucket           = aws_s3_bucket.artifacts.id
    rds              = local.trial ? aws_db_instance.prod[0].identifier : try(var.shared_db.identifier, null)
    db_host          = local.trial ? aws_db_instance.prod[0].address : try(var.shared_db.host, null)
    master_arn       = local.trial ? aws_db_instance.prod[0].master_user_secret[0].secret_arn : null
    shared_db        = var.shared_db
    worker_cidrs     = { for z in local.zones : z => aws_subnet.tier["worker-${z}"].cidr_block }
    db_cidrs         = local.trial ? [for z in local.zones : aws_subnet.tier["data-${z}"].cidr_block] : try(keys(var.shared_db.subnets), [])
    roles            = { for k, v in aws_iam_role.platform : k => v.arn }
    operator_cidr    = "${local.operator_ip}/32"
    operator_profile = aws_iam_instance_profile.operator.name
    attempts_profile = aws_iam_instance_profile.attempts.name
    delivery_role    = one(aws_iam_role.release[*].arn)
    network = {
      vpc_id            = aws_vpc.prod.id
      s3_endpoint       = aws_vpc_endpoint.s3.id
      db_security_group = local.trial ? aws_security_group.db[0].id : try(var.shared_db.security_group, null)
      zones = { for z in local.zones : z => {
        public        = aws_subnet.tier["public-${z}"].id
        worker        = aws_subnet.tier["worker-${z}"].id
        worker_routes = aws_route_table.tier["worker-${z}"].id
        data          = aws_subnet.tier["data-${z}"].id
      } }
    }
  }
}
