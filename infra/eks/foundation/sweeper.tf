# External recovery is optional permanent infrastructure. A test cannot enable it.
variable "sweeper" {
  type = object({
    image              = string
    service_role       = string
    scheduler_role     = string
    management_vpc     = string
    management_subnets = list(string)
    management_sg      = string
    db_secret          = string
    discord_secret     = string
    bucket             = string
    daily_utc          = string
  })
  default = null
  validation {
    condition     = var.sweeper == null ? true : can(regex("@sha256:[0-9a-f]{64}$", var.sweeper.image)) && can(regex("^([01][0-9]|2[0-3]):[0-5][0-9]$", var.sweeper.daily_utc))
    error_message = "Pin the recovery image by digest and give a UTC time HH:MM."
  }
}
locals { sweep = var.sweeper == null ? {} : { dev = var.sweeper } }
resource "aws_scheduler_schedule_group" "checks" {
  for_each = local.sweep
  name     = "sphinx-dev-checks"
  lifecycle { prevent_destroy = true }
}
resource "aws_codebuild_project" "recovery" {
  for_each               = local.sweep
  name                   = "sphinx-dev-check-cleanup"
  service_role           = each.value.service_role
  build_timeout          = 40
  concurrent_build_limit = 1
  artifacts { type = "NO_ARTIFACTS" }
  source {
    type      = "NO_SOURCE"
    buildspec = <<-BUILD
      version: 0.2
      phases:
        build:
          commands:
            - python3 /opt/sphinx/ops/runs.py
    BUILD
  }
  environment {
    type                        = "LINUX_CONTAINER"
    compute_type                = "BUILD_GENERAL1_SMALL"
    image                       = each.value.image
    image_pull_credentials_type = "SERVICE_ROLE"
    privileged_mode             = false
    dynamic "environment_variable" {
      for_each = {
        AWS_ACCOUNT_ID           = var.account_id
        PGUSER                   = "sphinx_dev_ops"
        PGDATABASE               = "sphinx_dev"
        PGSSLMODE                = "verify-full"
        PGSSLROOTCERT            = "/etc/ssl/rds.pem"
        WORKSPACE_PRIVATE_BUCKET = each.value.bucket
        SPHINX_RUN               = "daily"
        PGHOST                   = aws_db_instance.db.address
      }
      content {
        name  = environment_variable.key
        value = environment_variable.value
      }
    }
    dynamic "environment_variable" {
      for_each = { PGPASSWORD = each.value.db_secret, DISCORD_WEBHOOK = each.value.discord_secret }
      content {
        name  = environment_variable.key
        type  = "SECRETS_MANAGER"
        value = environment_variable.value
      }
    }
  }
  vpc_config {
    vpc_id             = each.value.management_vpc
    subnets            = each.value.management_subnets
    security_group_ids = [each.value.management_sg]
  }
  lifecycle { prevent_destroy = true }
}
resource "aws_scheduler_schedule" "daily" {
  for_each                     = local.sweep
  name                         = "sphinx-dev-daily"
  group_name                   = aws_scheduler_schedule_group.checks[each.key].name
  schedule_expression          = "cron(${tonumber(substr(each.value.daily_utc, 3, 2))} ${tonumber(substr(each.value.daily_utc, 0, 2))} * * ? *)"
  schedule_expression_timezone = "UTC"
  flexible_time_window { mode = "OFF" }
  target {
    arn      = "arn:aws:scheduler:::aws-sdk:codebuild:startBuild"
    role_arn = each.value.scheduler_role
    input    = jsonencode({ ProjectName = aws_codebuild_project.recovery[each.key].name })
    retry_policy {
      maximum_event_age_in_seconds = 3600
      maximum_retry_attempts       = 3
    }
  }
  lifecycle { prevent_destroy = true }
}
