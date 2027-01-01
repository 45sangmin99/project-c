variable "environment" {
  type = string
  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "Use a separate state and IAM role for each environment."
  }
}
variable "runtime_id" {
  type = string
  validation {
    condition     = can(regex("^sphinx-${var.environment}-[a-z0-9-]{1,40}$", var.runtime_id))
    error_message = "Use the original runtime ID for the lifetime of this cluster."
  }
}
variable "network" {
  description = "One reviewed runtime_networks output. Runtime roles cannot read foundation state."
  type = object({
    vpc_id            = string
    db_security_group = string
    s3_endpoint       = string
    zones             = map(object({ public = string, worker = string, worker_routes = string, data = string }))
  })
  validation {
    condition     = keys(var.network.zones) == tolist(["ap-northeast-2a", "ap-northeast-2c"]) && length(distinct(flatten([for zone in var.network.zones : [zone.public, zone.worker, zone.data]]))) == 6 && length(distinct([for zone in var.network.zones : zone.worker_routes])) == 2
    error_message = "Require two distinct sets of public, private worker and data subnets in Seoul."
  }
}
variable "roles" {
  description = "Pre-approved roles. No IAM write permissions on the runtime operator."
  type = object({
    cluster    = string
    node       = string
    attempts   = string
    operator   = string
    api        = string
    worker     = string
    web        = string
    karpenter  = string
    autoscaler = string
    alb        = string
    cni        = string
  })
  validation {
    condition     = alltrue([for arn in values(var.roles) : can(regex("^arn:aws:iam::${var.account_id}:role/[a-zA-Z0-9_+=,.@/-]+$", arn))]) && length(distinct(values(var.roles))) == length(var.roles)
    error_message = "Use separate roles in the selected account."
  }
}
variable "operator_cidr" {
  description = "Private management runner CIDR with a route to the private EKS API."
  type        = string
  validation {
    condition     = can(cidrnetmask(var.operator_cidr)) && can(regex("^(10\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.|192\\.168\\.)", var.operator_cidr)) && try(tonumber(split("/", var.operator_cidr)[1]) >= 24, false)
    error_message = "Use a dedicated private management range of /24 or narrower."
  }
}
variable "versions" {
  type = object({
    kubernetes   = string
    node_release = string
    cni          = string
    proxy        = string
    dns          = string
    identity     = string
    redis        = string
  })
  validation {
    condition     = can(regex("^1\\.([3-9][0-9])$", var.versions.kubernetes)) && alltrue([for version in values(var.versions) : version != "" && version != "latest"])
    error_message = "Select and pin a supported EKS release and compatible add-ons."
  }
}
variable "capacity" {
  type = object({
    service_types    = list(string)
    service_max      = number
    service_disk_gib = number
    redis_node       = string
  })
  validation {
    condition     = var.capacity.service_max >= (var.environment == "dev" ? 1 : 2) && length(var.capacity.service_types) > 0 && var.capacity.service_disk_gib > 0 && startswith(var.capacity.redis_node, "cache.")
    error_message = "Provide reviewed service and cache limits."
  }
}
locals {
  cluster    = "sphinx-${var.environment}"
  dev        = var.environment == "dev"
  single_nat = local.dev || var.private_trial
  nat_zones  = local.single_nat ? toset(["ap-northeast-2a"]) : toset(keys(var.network.zones))
  workers    = [for z in var.network.zones : z.worker]
}

variable "private_trial" {
  type        = bool
  default     = false
  description = "Private, temporary rehearsal only. Never use this path for a public release."
  validation {
    condition = !var.private_trial || (
      var.environment == "prod" && startswith(var.runtime_id, "sphinx-prod-trial-") &&
      var.ingress.host == "sphinx-prod.test" && var.dns_zone_id == null &&
      alltrue([for net in var.ingress.trusted_cidrs : startswith(net, "10.") && endswith(net, "/32")])
    )
    error_message = "Trial traffic is restricted to private test clients with no public DNS."
  }
}

variable "dns_zone_id" {
  description = "Optional existing Route 53 hosted zone. Publish only after readiness."
  type        = string
  default     = null
  validation {
    condition     = var.dns_zone_id == null ? true : var.environment == "prod" && can(regex("^Z[A-Z0-9]{5,32}$", var.dns_zone_id))
    error_message = "Provide a production hosted zone ID."
  }
}

variable "publish_dns" {
  type    = bool
  default = false
  validation {
    condition     = !var.publish_dns || (var.dns_zone_id != null && var.system_policy_ready && !var.private_trial)
    error_message = "Only a bootstrapped public prod runtime can publish a DNS alias."
  }
}
