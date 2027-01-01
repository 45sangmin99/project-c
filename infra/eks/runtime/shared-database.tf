# The live runtime owns only its peering, narrow routes and two SG grants.
# The RDS instance, its subnets, route tables and security group stay external.
variable "shared_db" {
  type = object({
    vpc_id         = string
    security_group = string
    subnets        = map(string)
    worker_cidrs   = map(string)
  })
  default = null
  validation {
    condition = var.management != null && !var.private_trial ? try(
      var.environment == "prod" && var.shared_db.vpc_id != var.network.vpc_id &&
      var.shared_db.security_group == var.network.db_security_group &&
      keys(var.shared_db.subnets) == tolist(["10.88.0.0/20", "10.88.16.0/20"]) &&
      length(distinct(values(var.shared_db.subnets))) == 2 &&
      var.shared_db.worker_cidrs == tomap({ ap-northeast-2a = "10.92.32.0/20", ap-northeast-2c = "10.92.48.0/20" }) &&
      alltrue([for z in values(var.network.zones) : !contains(values(var.shared_db.subnets), z.worker_routes)]),
    false) : var.shared_db == null
    error_message = "Only managed, live production can peer with the dedicated shared RDS subnets."
  }
}
locals {
  database_routes = var.shared_db == null ? {} : {
    for pair in setproduct(keys(var.network.zones), keys(var.shared_db.subnets)) :
    "${pair[0]}:${pair[1]}" => {
      worker_table = var.network.zones[pair[0]].worker_routes
      worker_cidr  = var.shared_db.worker_cidrs[pair[0]]
      db_table     = var.shared_db.subnets[pair[1]]
      db_cidr      = pair[1]
    }
  }
}
resource "aws_vpc_peering_connection" "database" {
  count       = var.shared_db == null ? 0 : 1
  vpc_id      = var.network.vpc_id
  peer_vpc_id = var.shared_db.vpc_id
  auto_accept = true
  tags        = { Name = "${var.runtime_id}-database" }
}
resource "aws_route" "worker_to_db" {
  for_each                  = local.database_routes
  route_table_id            = each.value.worker_table
  destination_cidr_block    = each.value.db_cidr
  vpc_peering_connection_id = aws_vpc_peering_connection.database[0].id
}
resource "aws_route" "db_to_worker" {
  for_each                  = local.database_routes
  route_table_id            = each.value.db_table
  destination_cidr_block    = each.value.worker_cidr
  vpc_peering_connection_id = aws_vpc_peering_connection.database[0].id
}
