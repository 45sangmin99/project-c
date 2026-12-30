# Existing data subnets, routes, endpoints and DB must be imported first.
# Deliberately no inline route list: importing must preserve peering and VPN routes.
variable "vpc_cidr" {
  type = string
  validation {
    condition     = can(regex("^10\\.[0-9]{1,3}\\.0\\.0/16$", var.vpc_cidr)) && can(cidrnetmask(var.vpc_cidr))
    error_message = "Use the approved 10.x.0.0/16 network."
  }
}
variable "environments" {
  type    = set(string)
  default = ["dev"]
  validation {
    condition     = contains(var.environments, "dev") && length(setsubtract(var.environments, ["dev", "prod"])) == 0
    error_message = "Only dev and prod are supported."
  }
}
locals {
  zones = ["ap-northeast-2a", "ap-northeast-2c"]
  tiers = merge({ data = 0 }, { for env in var.environments : "${env}-worker" => env == "dev" ? 2 : 6 }, { for env in var.environments : "${env}-public" => env == "dev" ? 4 : 8 })
  networks = merge([for tier, first in local.tiers : { for i, az in local.zones :
    "${tier}-${az}" => { az = az, tier = tier, index = first + i, public = endswith(tier, "-public") }
  }]...)
}
resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_hostnames = true
  enable_dns_support   = true
  lifecycle { prevent_destroy = true }
}
resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
  lifecycle { prevent_destroy = true }
}
resource "aws_subnet" "network" {
  for_each                = local.networks
  vpc_id                  = aws_vpc.main.id
  cidr_block              = cidrsubnet(var.vpc_cidr, 4, each.value.index)
  availability_zone       = each.value.az
  map_public_ip_on_launch = false
  tags                    = each.value.public ? { "kubernetes.io/role/elb" = "1" } : endswith(each.value.tier, "-worker") ? { "kubernetes.io/role/internal-elb" = "1" } : {}
  lifecycle { prevent_destroy = true }
}
# Data subnets retain their own route tables, even if both share one in AWS.
variable "data_route_table_ids" {
  type    = set(string)
  default = []
}
resource "aws_route_table" "tier" {
  for_each = { for k, v in local.networks : k => v if v.tier != "data" || length(var.data_route_table_ids) == 0 }
  vpc_id   = aws_vpc.main.id
  lifecycle { prevent_destroy = true }
}
resource "aws_route_table_association" "subnet" {
  for_each       = aws_route_table.tier
  subnet_id      = aws_subnet.network[each.key].id
  route_table_id = each.value.id
  lifecycle { prevent_destroy = true }
}
resource "aws_route" "outbound" {
  for_each               = { for k, v in local.networks : k => v if v.public }
  route_table_id         = aws_route_table.tier[each.key].id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.main.id
  lifecycle { prevent_destroy = true }
}
resource "aws_vpc_endpoint" "s3" {
  vpc_id            = aws_vpc.main.id
  service_name      = "com.amazonaws.ap-northeast-2.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = concat(tolist(var.data_route_table_ids), [for k, t in aws_route_table.tier : t.id if !local.networks[k].public])
  lifecycle { prevent_destroy = true }
}
output "runtime_networks" {
  value = { for env in var.environments : env => {
    vpc_id            = aws_vpc.main.id
    db_security_group = var.rds.security_group_id
    s3_endpoint       = aws_vpc_endpoint.s3.id
    zones = { for az in local.zones : az => {
      public        = aws_subnet.network["${env}-public-${az}"].id
      worker        = aws_subnet.network["${env}-worker-${az}"].id
      worker_routes = aws_route_table.tier["${env}-worker-${az}"].id
      data          = aws_subnet.network["data-${az}"].id
    } }
  } }
}
