variable "management" {
  description = "A private SSM host for the operator. Only a live production installation has an image delivery role."
  type        = object({ ami = string, profile = string, delivery_role = optional(string) })
  default     = null
  validation {
    condition = var.management == null ? true : (
      var.environment == "prod" && endswith(var.operator_cidr, "/32") &&
      can(regex("^ami-[0-9a-f]{17}$", var.management.ami)) &&
      can(regex("^SphinxProd(Trial[0-9a-f]{10})?EksOperator$", var.management.profile)) &&
      (var.private_trial ? var.management.delivery_role == null : var.management.delivery_role == "arn:aws:iam::${var.account_id}:role/SphinxProdEksRelease")
    )
    error_message = "Use a private production-only management host and the appropriate release role."
  }
}
locals {
  manager  = var.management != null
  delivery = local.manager && !var.private_trial
}
resource "aws_security_group" "management" {
  count       = local.manager ? 1 : 0
  vpc_id      = var.network.vpc_id
  name_prefix = "sphinx-prod-control-"
  description = "No SSH or inbound network access"
}
resource "aws_vpc_security_group_egress_rule" "management_https" {
  count             = local.manager ? 1 : 0
  security_group_id = aws_security_group.management[0].id
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  cidr_ipv4         = "0.0.0.0/0"
}
resource "aws_vpc_security_group_egress_rule" "management_db" {
  depends_on                   = [aws_vpc_peering_connection.database]
  count                        = local.manager ? 1 : 0
  security_group_id            = aws_security_group.management[0].id
  referenced_security_group_id = var.network.db_security_group
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}
resource "aws_vpc_security_group_ingress_rule" "management_db" {
  depends_on                   = [aws_vpc_peering_connection.database]
  count                        = local.manager ? 1 : 0
  security_group_id            = var.network.db_security_group
  referenced_security_group_id = aws_security_group.management[0].id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}
resource "aws_instance" "management" {
  count                       = local.manager ? 1 : 0
  ami                         = var.management.ami
  instance_type               = "t3.small"
  subnet_id                   = var.network.zones["ap-northeast-2a"].worker
  private_ip                  = split("/", var.operator_cidr)[0]
  iam_instance_profile        = var.management.profile
  vpc_security_group_ids      = [aws_security_group.management[0].id]
  associate_public_ip_address = false
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }
  root_block_device {
    volume_type           = "gp3"
    encrypted             = true
    delete_on_termination = true
    volume_size           = 16
  }
  tags        = merge({ Name = "sphinx-prod-control" }, local.delivery ? { SphinxDelivery = "sphinx-prod" } : {})
  volume_tags = { Environment = "prod", SphinxRuntime = var.runtime_id }
  depends_on  = [aws_route.internet, aws_vpc_security_group_egress_rule.management_https]
}
resource "aws_ssm_document" "tunnel" {
  count           = local.delivery ? 1 : 0
  name            = "SphinxProdEksTunnel"
  document_type   = "Session"
  document_format = "JSON"
  content = jsonencode({
    schemaVersion = "1.0", sessionType = "Port", description = "Fixed private Kubernetes endpoint only"
    properties    = { type = "LocalPortForwarding", host = trimprefix(aws_eks_cluster.main.endpoint, "https://"), portNumber = "443", localPortNumber = "16444" }
  })
}
resource "aws_eks_access_entry" "release" {
  count             = local.delivery ? 1 : 0
  cluster_name      = aws_eks_cluster.main.name
  principal_arn     = var.management.delivery_role
  kubernetes_groups = ["sphinx:prod-release"]
  type              = "STANDARD"
}
output "operator_instance" {
  value = one(aws_instance.management[*].id)
}
