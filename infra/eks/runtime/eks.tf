# The control plane has no public endpoint. Bootstrap takes place on a
# management runner outside the cluster, with restricted VPC connectivity.
resource "aws_eks_cluster" "main" {
  name                          = local.cluster
  role_arn                      = var.roles.cluster
  version                       = var.versions.kubernetes
  bootstrap_self_managed_addons = false
  deletion_protection           = !local.dev
  access_config {
    authentication_mode                         = "API"
    bootstrap_cluster_creator_admin_permissions = false
  }
  vpc_config {
    endpoint_public_access  = false
    endpoint_private_access = true
    subnet_ids              = local.workers
  }
  depends_on = [aws_route.internet]
}
locals {
  cluster_sg = aws_eks_cluster.main.vpc_config[0].cluster_security_group_id
  identity = {
    web        = [var.environment, "web", var.roles.web]
    api        = [var.environment, "api", var.roles.api]
    worker     = [var.environment, "worker", var.roles.worker]
    karpenter  = ["kube-system", "karpenter", var.roles.karpenter]
    autoscaler = ["kube-system", "cluster-autoscaler", var.roles.autoscaler]
    alb        = ["kube-system", "aws-load-balancer-controller", var.roles.alb]
    cni        = ["kube-system", "aws-node", var.roles.cni]
  }
}

resource "aws_eks_access_entry" "operator" {
  cluster_name  = aws_eks_cluster.main.name
  principal_arn = var.roles.operator
  type          = "STANDARD"
}
resource "aws_eks_access_policy_association" "operator" {
  cluster_name  = aws_eks_cluster.main.name
  principal_arn = aws_eks_access_entry.operator.principal_arn
  policy_arn    = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"
  access_scope { type = "cluster" }
}
variable "cleanup_role" {
  type    = string
  default = null
  validation {
    condition     = var.cleanup_role == null ? var.environment == "prod" : (var.environment == "dev" && can(regex("^arn:aws:iam::${var.account_id}:role/[a-zA-Z0-9_+=,.@/-]+$", var.cleanup_role)) && !contains(values(var.roles), var.cleanup_role))
    error_message = "Require a separate test-cleanup role only in dev."
  }
}
resource "aws_eks_access_entry" "checks" {
  count             = local.dev ? 1 : 0
  cluster_name      = aws_eks_cluster.main.name
  principal_arn     = var.cleanup_role
  kubernetes_groups = ["sphinx:checks"]
  type              = "STANDARD"
}
resource "aws_eks_access_entry" "attempts" {
  cluster_name  = aws_eks_cluster.main.name
  principal_arn = var.roles.attempts
  type          = "EC2_LINUX"
}
resource "aws_eks_pod_identity_association" "identity" {
  for_each        = local.identity
  cluster_name    = aws_eks_cluster.main.name
  namespace       = each.value[0]
  service_account = each.value[1]
  role_arn        = each.value[2]
}
resource "aws_eks_addon" "system" {
  for_each = {
    eks-pod-identity-agent = var.versions.identity
    vpc-cni                = var.versions.cni
    kube-proxy             = var.versions.proxy
  }
  cluster_name  = aws_eks_cluster.main.name
  addon_name    = each.key
  addon_version = each.value
  configuration_values = each.key == "vpc-cni" ? jsonencode({
    enableNetworkPolicy = "true"
    env                 = { NETWORK_POLICY_ENFORCING_MODE = "strict" }
  }) : null
  depends_on = [aws_eks_pod_identity_association.identity]
}

resource "aws_launch_template" "service" {
  name_prefix            = "${local.cluster}-service-"
  vpc_security_group_ids = [local.cluster_sg, aws_security_group.service.id]
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
    http_protocol_ipv6          = "disabled"
  }
  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size           = var.capacity.service_disk_gib
      volume_type           = "gp3"
      encrypted             = true
      delete_on_termination = true
    }
  }
  dynamic "tag_specifications" {
    for_each = ["instance", "volume"]
    content {
      resource_type = tag_specifications.value
      tags          = { Environment = var.environment, SphinxRuntime = var.runtime_id }
    }
  }
}
# Preserve the existing dev address. Prod has a minimum in each AZ, even
# when the autoscaler rebalances or replaces one of the groups.
moved {
  from = aws_eks_node_group.services
  to   = aws_eks_node_group.services["services"]
}
resource "aws_eks_node_group" "services" {
  for_each = local.dev ? {
    services = { subnets = local.workers, maximum = var.capacity.service_max }
    } : {
    for i, zone in keys(var.network.zones) : "services-${substr(zone, -1, 1)}" => {
      subnets = [var.network.zones[zone].worker]
      maximum = floor((var.capacity.service_max + 1 - i) / 2)
    }
  }
  cluster_name    = aws_eks_cluster.main.name
  node_group_name = each.key
  node_role_arn   = var.roles.node
  subnet_ids      = each.value.subnets
  ami_type        = "AL2023_x86_64_STANDARD"
  version         = var.versions.kubernetes
  release_version = var.versions.node_release
  instance_types  = var.capacity.service_types
  capacity_type   = "ON_DEMAND"
  labels          = { "sphinx.run/pool" = "services" }
  launch_template {
    id      = aws_launch_template.service.id
    version = aws_launch_template.service.latest_version
  }
  scaling_config {
    min_size     = 1
    desired_size = 1
    max_size     = each.value.maximum
  }
  lifecycle { ignore_changes = [scaling_config[0].desired_size] }
  depends_on = [aws_eks_addon.system]
}
# Policy for system components must be present before CoreDNS starts (strict VPC CNI).
# Phase one provisions the private endpoint and node group. Phase two adds CoreDNS.
variable "system_policy_ready" {
  type    = bool
  default = false
}
resource "aws_eks_addon" "dns" {
  count         = var.system_policy_ready ? 1 : 0
  cluster_name  = aws_eks_cluster.main.name
  addon_name    = "coredns"
  addon_version = var.versions.dns
  depends_on    = [aws_eks_node_group.services]
}

output "release" {
  value = {
    runtimeId   = var.runtime_id
    cluster     = aws_eks_cluster.main.name
    environment = var.environment
    monitoring  = { enabled = var.monitor != null }
    vpc         = var.network.vpc_id
    endpoint    = aws_eks_cluster.main.endpoint
    redis       = "rediss://${aws_elasticache_replication_group.cache.primary_endpoint_address}:6379"
    pool = {
      subnets       = local.workers
      nodeRole      = element(reverse(split("/", var.roles.attempts)), 0)
      securityGroup = local.cluster_sg
    }
    origin       = "https://${var.ingress.host}"
    alb          = aws_lb.shared.dns_name
    targetGroups = { for name, group in aws_lb_target_group.services : name => group.arn }
  }
}
output "inventory" {
  value = {
    cluster       = aws_eks_cluster.main.name
    cache         = aws_elasticache_replication_group.cache.id
    nat           = [for nat in aws_nat_gateway.outbound : nat.id]
    addresses     = [for ip in aws_eip.outbound : ip.id]
    alb           = aws_lb.shared.arn
    groups        = [aws_security_group.front.id, aws_security_group.service.id, aws_security_group.cache.id, local.cluster_sg]
    database_rule = aws_vpc_security_group_ingress_rule.database.security_group_rule_id
    template      = aws_launch_template.service.id
    routes        = [for z in var.network.zones : z.worker_routes]
  }
}
