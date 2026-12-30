variable "rds" {
  type = object({
    identifier             = string
    instance_class         = string
    engine_version         = string
    allocated_storage      = number
    storage_type           = string
    username               = string
    subnet_group           = string
    security_group_id      = string
    other_security_groups  = optional(set(string), [])
    encrypted              = bool
    manage_master_password = bool
  })
}
resource "aws_db_subnet_group" "db" {
  name       = var.rds.subnet_group
  subnet_ids = [for az in local.zones : aws_subnet.network["data-${az}"].id]
  lifecycle { prevent_destroy = true }
}
resource "aws_db_instance" "db" {
  identifier                  = var.rds.identifier
  instance_class              = var.rds.instance_class
  engine                      = "postgres"
  engine_version              = var.rds.engine_version
  username                    = var.rds.username
  manage_master_user_password = var.rds.manage_master_password
  allocated_storage           = var.rds.allocated_storage
  storage_type                = var.rds.storage_type
  storage_encrypted           = var.rds.encrypted
  deletion_protection         = true
  publicly_accessible         = false
  multi_az                    = false
  db_subnet_group_name        = aws_db_subnet_group.db.name
  vpc_security_group_ids      = setunion([var.rds.security_group_id], var.rds.other_security_groups)
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [allocated_storage]
  }
}

variable "buckets" {
  type = set(string)
  validation {
    condition     = length(var.buckets) > 0
    error_message = "Provide approved private bucket names."
  }
}
resource "aws_s3_bucket" "private" {
  for_each      = var.buckets
  bucket        = each.value
  force_destroy = false
  lifecycle { prevent_destroy = true }
}
resource "aws_s3_bucket_versioning" "protected" {
  for_each = aws_s3_bucket.private
  bucket   = each.value.id
  versioning_configuration { status = "Enabled" }
  lifecycle { prevent_destroy = true }
}
resource "aws_s3_bucket_public_access_block" "private" {
  for_each                = aws_s3_bucket.private
  bucket                  = each.value.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
  lifecycle { prevent_destroy = true }
}
variable "repositories" {
  type = set(string)
  validation {
    condition     = length(var.repositories) > 0
    error_message = "Provide the approved ECR repository names."
  }
}
resource "aws_ecr_repository" "images" {
  for_each             = var.repositories
  name                 = each.value
  force_delete         = false
  image_tag_mutability = "IMMUTABLE"
  lifecycle { prevent_destroy = true }
}
output "database_host" { value = aws_db_instance.db.address }
