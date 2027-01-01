mock_provider "aws" {}
variables {
  account_id = "000000000000"
}

run "production_storage" {
  command = plan
  assert {
    condition     = aws_db_instance.prod.identifier == "sphinx-prod" && !aws_db_instance.prod.publicly_accessible && aws_db_instance.prod.multi_az && aws_db_instance.prod.deletion_protection && aws_db_instance.prod.storage_encrypted && aws_db_instance.prod.manage_master_user_password && aws_db_instance.prod.backup_retention_period == 14 && !aws_db_instance.prod.skip_final_snapshot
    error_message = "Live PostgreSQL must remain private, backed up and protected."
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
  variables { trial_id = "a1b2c3d4e5" }
  assert {
    condition     = aws_db_instance.prod.identifier == "sphinx-prod-trial-a1b2c3d4e5" && !aws_db_instance.prod.publicly_accessible && !aws_db_instance.prod.multi_az && aws_db_instance.prod.skip_final_snapshot && aws_db_instance.prod.storage_encrypted && length(aws_ecr_repository.prod) == 0 && length(aws_iam_role.release) == 0 && startswith(aws_iam_role.platform["operator"].name, "SphinxProdTriala1b2c3d4e5")
    error_message = "Trials use disposable, separately named data and cannot accept a public release."
  }
}
run "no_ambiguous_name" {
  command = plan
  variables { trial_id = "live" }
  expect_failures = [var.trial_id]
}
