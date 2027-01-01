resource "aws_eip" "outbound" {
  for_each = local.nat_zones
  domain   = "vpc"
}
resource "aws_nat_gateway" "outbound" {
  for_each          = local.nat_zones
  connectivity_type = "public"
  allocation_id     = aws_eip.outbound[each.key].id
  subnet_id         = var.network.zones[each.key].public
}
resource "aws_route" "internet" {
  for_each               = var.network.zones
  route_table_id         = each.value.worker_routes
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.outbound[local.single_nat ? "ap-northeast-2a" : each.key].id
}

# Additional service-only SG. The primary EKS group handles Kubernetes traffic.
resource "aws_security_group" "service" {
  name_prefix = "${local.cluster}-service-"
  description = "Sphinx service node access marker"
  vpc_id      = var.network.vpc_id
}
resource "aws_vpc_security_group_ingress_rule" "database" {
  depends_on                   = [aws_vpc_peering_connection.database]
  security_group_id            = var.network.db_security_group
  referenced_security_group_id = aws_security_group.service.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
  description                  = "PostgreSQL from Sphinx service nodes only"
}
resource "aws_vpc_security_group_ingress_rule" "operator" {
  security_group_id = local.cluster_sg
  cidr_ipv4         = var.operator_cidr
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  description       = "Private control-plane access"
}
resource "aws_security_group" "cache" {
  name_prefix = "${local.cluster}-cache-"
  vpc_id      = var.network.vpc_id
}
resource "aws_vpc_security_group_ingress_rule" "cache" {
  security_group_id            = aws_security_group.cache.id
  referenced_security_group_id = aws_security_group.service.id
  ip_protocol                  = "tcp"
  from_port                    = 6379
  to_port                      = 6379
}
resource "aws_elasticache_subnet_group" "cache" {
  name       = local.cluster
  subnet_ids = [for z in var.network.zones : z.data]
}
resource "aws_elasticache_replication_group" "cache" {
  replication_group_id       = "${local.cluster}-routes"
  description                = "Disposable, non-authoritative Sphinx routing cache"
  node_type                  = var.capacity.redis_node
  num_cache_clusters         = local.single_nat ? 1 : 2
  automatic_failover_enabled = !local.single_nat
  multi_az_enabled           = !local.single_nat
  engine                     = "redis"
  engine_version             = var.versions.redis
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  transit_encryption_mode    = "required"
  port                       = 6379
  security_group_ids         = [aws_security_group.cache.id]
  subnet_group_name          = aws_elasticache_subnet_group.cache.name
  snapshot_retention_limit   = 0
  apply_immediately          = true
}
