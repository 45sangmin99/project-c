mock_provider "aws" {}
variables {
  account_id   = "000000000000"
  vpc_cidr     = "10.88.0.0/16"
  buckets      = ["private-examples-only"]
  repositories = ["sphinx/workspace"]
  rds = {
    identifier             = "example-private"
    instance_class         = "db.t4g.micro"
    engine_version         = "17.12"
    allocated_storage      = 20
    storage_type           = "gp3"
    username               = "example"
    subnet_group           = "data"
    security_group_id      = "sg-00456789"
    encrypted              = true
    manage_master_password = true
  }
}
run "protected" {
  command = plan
  assert {
    condition     = length(aws_subnet.network) == 6 && length(aws_route.outbound) == 2 && alltrue([for s in aws_subnet.network : !s.map_public_ip_on_launch])
    error_message = "Require a separate subnet per tier and AZ with no automatic public IP."
  }
  assert {
    condition     = aws_db_instance.db.deletion_protection && !aws_db_instance.db.multi_az && !aws_db_instance.db.publicly_accessible && aws_s3_bucket_versioning.protected["private-examples-only"].versioning_configuration[0].status == "Enabled" && !aws_ecr_repository.images["sphinx/workspace"].force_delete
    error_message = "Persistent assets must be private and protected."
  }
}
run "separate_environments" {
  command = plan
  variables { environments = ["dev", "prod"] }
  assert {
    condition     = length(aws_subnet.network) == 10 && length(aws_route.outbound) == 4 && length(distinct([for s in aws_subnet.network : s.cidr_block])) == 10
    error_message = "Public and private worker networks must not overlap across environments."
  }
}
run "optional_monthly_notice" {
  command = plan
  variables { monthly_budget = { usd = 1, email = "example@example.test" } }
  assert {
    condition     = length(aws_budgets_budget.monthly) == 1 && aws_budgets_budget.monthly[0].budget_type == "COST"
    error_message = "Keep budget actions independent of workload admission."
  }
}
