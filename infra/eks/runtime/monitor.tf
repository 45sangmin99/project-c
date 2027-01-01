# Only enable after the existing services have moved and the private route
# from PlayGround has been checked. No additional EC2 or EBS resources.
variable "monitor" {
  type = object({
    role              = string
    private_cidr      = string
    use_delivery_path = optional(bool, false)
  })
  default = null
  validation {
    condition = var.monitor == null ? true : ((!var.monitor.use_delivery_path || var.environment == "dev")
      && can(regex("^arn:aws:iam::${var.account_id}:role/[a-zA-Z0-9_+=,.@/-]+$", var.monitor.role))
      && !contains(values(var.roles), var.monitor.role) && var.monitor.role != var.cleanup_role
      && can(cidrnetmask(var.monitor.private_cidr))
    && can(regex("^(10[.]|172[.](1[6-9]|2[0-9]|3[01])[.]|192[.]168[.]).+/32$", var.monitor.private_cidr)))
    error_message = "Use one dedicated PlayGround monitoring role and private IPv4 /32. Reuse is dev-only."
  }
}

resource "aws_eks_access_entry" "monitor" {
  count             = var.monitor == null ? 0 : 1
  cluster_name      = aws_eks_cluster.main.name
  principal_arn     = var.monitor.role
  kubernetes_groups = ["sphinx:monitor"]
  type              = "STANDARD"
}
resource "aws_vpc_security_group_ingress_rule" "monitor" {
  # dev-delivery may already manage the same edge /32 on this cluster.
  count             = var.monitor == null ? 0 : (var.monitor.use_delivery_path ? 0 : 1)
  security_group_id = local.cluster_sg
  cidr_ipv4         = var.monitor.private_cidr
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  description       = "Private read-only Kubernetes monitoring"
}
