mock_provider "aws" {}
variables {
  account_id = "000000000000"
  shared_db = {
    identifier     = "sphinx-judge-dev"
    resource_id    = "db-ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    host           = "sphinx-judge-dev.fixture.ap-northeast-2.rds.amazonaws.com"
    vpc_id         = "vpc-00000000000000001"
    security_group = "sg-00000000000000001"
    subnets        = { "10.88.0.0/20" = "rtb-00000000000000001", "10.88.16.0/20" = "rtb-00000000000000002" }
  }
}

run "production_storage" {
  command = plan
  assert {
    condition     = length(aws_db_instance.prod) == 0 && length(aws_security_group.db) == 0 && length(aws_db_subnet_group.db) == 0 && output.base.master_arn == null && output.base.rds == var.shared_db.identifier && output.base.db_host == var.shared_db.host && output.base.network.db_security_group == var.shared_db.security_group && output.base.worker_cidrs["ap-northeast-2a"] == "10.92.32.0/20" && output.base.worker_cidrs["ap-northeast-2c"] == "10.92.48.0/20"
    error_message = "Live must only reference the existing RDS and must never own its credentials or lifecycle."
  }
  assert {
    condition     = !aws_s3_bucket.artifacts.force_destroy && aws_s3_bucket_versioning.artifacts.versioning_configuration[0].status == "Enabled" && aws_s3_bucket_public_access_block.artifacts.restrict_public_buckets && aws_ecr_repository.prod[0].image_tag_mutability == "IMMUTABLE" && !aws_ecr_repository.prod[0].force_delete
    error_message = "Keep production images and object versions separate and protected."
  }
  assert {
    condition     = length(aws_subnet.tier) == 6 && length(aws_iam_role.release) == 1 && endswith(jsondecode(aws_iam_role.release[0].assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"], ":ref:refs/heads/main")
    error_message = "Only a trusted main branch can publish."
  }
}

run "private_trial" {
  command = plan
  variables {
    trial_id  = "a1b2c3d4e5"
    shared_db = null
  }
  assert {
    condition     = aws_db_instance.prod[0].identifier == "sphinx-prod-trial-a1b2c3d4e5" && !aws_db_instance.prod[0].publicly_accessible && !aws_db_instance.prod[0].multi_az && aws_db_instance.prod[0].skip_final_snapshot && aws_db_instance.prod[0].storage_encrypted && length(aws_ecr_repository.prod) == 0 && length(aws_iam_role.release) == 0 && startswith(aws_iam_role.platform["operator"].name, "SphinxProdTriala1b2c3d4e5")
    error_message = "Trials use disposable, separately named data and cannot accept a public release."
  }
}
run "no_ambiguous_name" {
  command = plan
  variables {
    trial_id  = "live"
    shared_db = null
  }
  expect_failures = [var.trial_id]
}

run "live_requires_existing_database" {
  command = plan
  variables { shared_db = null }
  expect_failures = [var.shared_db]
}
run "trial_rejects_shared_database" {
  command = plan
  variables { trial_id = "a1b2c3d4e5" }
  expect_failures = [var.shared_db]
}
