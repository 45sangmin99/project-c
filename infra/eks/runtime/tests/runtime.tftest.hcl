mock_provider "aws" {}
variables {
  cleanup_role = "arn:aws:iam::000000000000:role/test-recovery"
  ingress      = { host = "lab.example.test", certificate_arn = "arn:aws:acm:ap-northeast-2:000000000000:certificate/00000000-1234-1234-1234-000000000000", trusted_cidrs = ["192.0.2.20/32"] }
  account_id   = "000000000000"
  environment  = "dev"
  runtime_id   = "sphinx-dev-123"
  network = {
    vpc_id            = "vpc-x"
    db_security_group = "sg-data"
    s3_endpoint       = "vpce-1"
    zones = {
      "ap-northeast-2a" = { public = "subnet-00", data = "subnet-10", worker = "subnet-20", worker_routes = "rtb-0" }
      "ap-northeast-2c" = { public = "subnet-01", data = "subnet-11", worker = "subnet-21", worker_routes = "rtb-1" }
    }
  }
  operator_cidr = "10.0.0.15/32"
  roles = {
    cluster    = "arn:aws:iam::000000000000:role/test-cluster"
    node       = "arn:aws:iam::000000000000:role/test-node"
    attempts   = "arn:aws:iam::000000000000:role/test-attempts"
    operator   = "arn:aws:iam::000000000000:role/test-operator"
    api        = "arn:aws:iam::000000000000:role/test-api"
    worker     = "arn:aws:iam::000000000000:role/test-worker"
    web        = "arn:aws:iam::000000000000:role/test-web"
    karpenter  = "arn:aws:iam::000000000000:role/test-karpenter"
    autoscaler = "arn:aws:iam::000000000000:role/test-autoscaler"
    alb        = "arn:aws:iam::000000000000:role/test-alb"
    cni        = "arn:aws:iam::000000000000:role/test-cni"
  }
  versions = { kubernetes = "1.35", node_release = "1.35.1-20261201", cni = "v1.23.4-eksbuild.3", proxy = "v1.35.3-eksbuild.81", dns = "v1.14.7-eksbuild.48", identity = "v1.5.0-eksbuild.3", redis = "7.1" }
  capacity = { service_types = ["m6i.large"], service_max = 3, service_disk_gib = 25, redis_node = "cache.t4g.micro" }
}
run "shared_dev" {
  command = plan
  assert {
    condition     = length(aws_vpc_peering_connection.database) == 0 && length(aws_route.db_to_worker) == 0 && length(aws_route.worker_to_db) == 0
    error_message = "A dev launch must not create or own any live database routes."
  }
  assert {
    condition     = length(aws_lb_target_group.services) == 3 && aws_lb_listener_rule.routes["/api/auth"].priority < aws_lb_listener_rule.routes["/api"].priority && aws_lb_listener_rule.routes["/ws"].priority < aws_lb_listener_rule.routes["/"].priority
    error_message = "ALB must preserve Next.js auth and route API and WebSocket separately."
  }
  assert {
    condition     = length(aws_nat_gateway.outbound) == 1 && length(aws_eip.outbound) == 1 && length(aws_route.internet) == 2 && aws_eks_node_group.services["services"].scaling_config[0].min_size == 1
    error_message = "Dev shares one public NAT and starts with a single service node."
  }
  assert {
    condition     = !aws_eks_cluster.main.vpc_config[0].endpoint_public_access && aws_eks_cluster.main.vpc_config[0].endpoint_private_access && aws_elasticache_replication_group.cache.transit_encryption_enabled
    error_message = "Require a private control plane and encrypted Redis."
  }
  assert {
    condition     = length(aws_eks_addon.dns) == 0 && !contains(keys(aws_eks_pod_identity_association.identity), "relay") && !contains(keys(aws_eks_pod_identity_association.identity), "workspace")
    error_message = "Do not grant AWS identity to relay or user code."
  }
}
run "prod" {
  command = plan
  variables {
    cleanup_role        = null
    runtime_id          = "sphinx-prod-a1"
    environment         = "prod"
    system_policy_ready = true
  }
  assert {
    condition     = aws_eks_cluster.main.deletion_protection && length(aws_nat_gateway.outbound) == 2 && length(aws_eip.outbound) == 2 && length(aws_eks_addon.dns) == 1 && length(aws_eks_node_group.services) == 2 && alltrue([for g in aws_eks_node_group.services : g.scaling_config[0].min_size == 1 && length(g.subnet_ids) == 1]) && length(distinct(flatten([for g in aws_eks_node_group.services : tolist(g.subnet_ids)]))) == 2 && sum([for g in aws_eks_node_group.services : g.scaling_config[0].max_size]) == var.capacity.service_max && aws_elasticache_replication_group.cache.multi_az_enabled && aws_lb.shared.enable_deletion_protection
    error_message = "Production requires protection, two nodes and an AZ-local NAT path."
  }
}
run "reject_mixed" {
  command = plan
  variables {
    environment  = "prod"
    cleanup_role = null
  }
  expect_failures = [var.runtime_id]
}
run "reject_public_control" {
  command = plan
  variables { operator_cidr = "0.0.0.0/0" }
  expect_failures = [var.operator_cidr]
}
run "post_migration_monitor" {
  command = plan
  variables { monitor = { role = "arn:aws:iam::000000000000:role/PlayGroundObserver", private_cidr = "10.0.0.23/32" } }
  assert {
    condition     = aws_vpc_security_group_ingress_rule.monitor[0].cidr_ipv4 == "10.0.0.23/32" && contains(aws_eks_access_entry.monitor[0].kubernetes_groups, "sphinx:monitor")
    error_message = "Only the selected source can observe through the private endpoint."
  }
}
run "observe_over_existing_dev_connection" {
  command = plan
  variables {
    monitor = { role = "arn:aws:iam::000000000000:role/PlayGroundObserver", private_cidr = "10.0.0.23/32", use_delivery_path = true }
  }
  assert {
    condition     = length(aws_vpc_security_group_ingress_rule.monitor) == 0 && contains(aws_eks_access_entry.monitor[0].kubernetes_groups, "sphinx:monitor")
    error_message = "Reuse the existing private edge route without duplicating the security group rule."
  }
}
run "reject_wide_monitor" {
  command = plan
  variables { monitor = { role = "arn:aws:iam::000000000000:role/PlayGroundObserver", private_cidr = "10.0.0.0/24" } }
  expect_failures = [var.monitor]
}

run "closed_rehearsal" {
  command = plan
  variables {
    environment   = "prod"
    runtime_id    = "sphinx-prod-trial-111"
    cleanup_role  = null
    private_trial = true
    ingress       = { host = "sphinx-prod.test", certificate_arn = "arn:aws:acm:ap-northeast-2:000000000000:certificate/00000000-1234-1234-1234-000000000000", trusted_cidrs = ["10.0.0.15/32"] }
  }
  assert {
    condition     = length(aws_vpc_peering_connection.database) == 0 && aws_lb.shared.internal && length(aws_nat_gateway.outbound) == 1 && length(aws_route53_record.service) == 0 && length(aws_eks_node_group.services) == 2
    error_message = "A rehearsal must not have public ingress or a DNS record."
  }
}
run "prod_dns" {
  command = plan
  variables {
    environment         = "prod"
    runtime_id          = "sphinx-prod-live"
    cleanup_role        = null
    system_policy_ready = true
    dns_zone_id         = "Z0123456789ABC"
    publish_dns         = true
  }
  assert {
    condition     = length(aws_route53_record.service) == 1 && !aws_route53_record.service[0].allow_overwrite
    error_message = "DNS must not overwrite an existing service."
  }
}

run "managed_shared_database" {
  command = plan
  variables {
    environment  = "prod"
    runtime_id   = "sphinx-prod-live-abcdef0123"
    cleanup_role = null
    management   = { ami = "ami-12345678901234567", profile = "SphinxProdEksOperator", delivery_role = "arn:aws:iam::000000000000:role/SphinxProdEksRelease" }
    shared_db = {
      vpc_id         = "vpc-shared"
      security_group = "sg-data"
      subnets        = { "10.88.0.0/20" = "rtb-data-a", "10.88.16.0/20" = "rtb-data-c" }
      worker_cidrs   = { ap-northeast-2a = "10.92.32.0/20", ap-northeast-2c = "10.92.48.0/20" }
    }
  }
  assert {
    condition     = length(aws_vpc_peering_connection.database) == 1 && aws_vpc_peering_connection.database[0].peer_vpc_id == "vpc-shared" && length(aws_route.worker_to_db) == 4 && length(aws_route.db_to_worker) == 4 && alltrue([for k, route in aws_route.db_to_worker : route.route_table_id == var.shared_db.subnets[aws_route.worker_to_db[k].destination_cidr_block] && route.destination_cidr_block == var.shared_db.worker_cidrs[split(":", k)[0]] && aws_route.worker_to_db[k].route_table_id == var.network.zones[split(":", k)[0]].worker_routes])
    error_message = "Only route between each pair of approved worker and RDS subnets."
  }
  assert {
    condition     = aws_vpc_security_group_ingress_rule.database.security_group_id == "sg-data" && aws_vpc_security_group_ingress_rule.management_db[0].security_group_id == "sg-data" && aws_vpc_security_group_ingress_rule.database.to_port == 5432 && aws_vpc_security_group_ingress_rule.management_db[0].to_port == 5432
    error_message = "Only grant service and management hosts access to PostgreSQL."
  }
}
run "reject_unbound_managed_prod" {
  command = plan
  variables {
    environment  = "prod"
    runtime_id   = "sphinx-prod-live-abcdef0123"
    cleanup_role = null
    management   = { ami = "ami-12345678901234567", profile = "SphinxProdEksOperator", delivery_role = "arn:aws:iam::000000000000:role/SphinxProdEksRelease" }
  }
  expect_failures = [var.shared_db]
}
