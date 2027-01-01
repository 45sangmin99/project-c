# Separate dev-only state. Destroy this access path before reclaiming the dev cluster.
terraform {
  required_version = ">= 1.11, < 2"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
  backend "s3" {
    region       = "ap-northeast-2"
    encrypt      = true
    use_lockfile = true
    key          = "sphinx/dev/delivery/terraform.tfstate"
  }
}

variable "account_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "Provide the reviewed dev account."
  }
}
variable "runtime_id" {
  type = string
  validation {
    condition     = can(regex("^sphinx-dev-[a-z0-9-]+$", var.runtime_id))
    error_message = "Require the current dev runtime."
  }
}
variable "edge_id" {
  type = string
  validation {
    condition     = can(regex("^i-[a-f0-9]{17}$", var.edge_id))
    error_message = "Require the existing dev HTTPS ingress instance."
  }
}
variable "peering_id" {
  type = string
}
variable "worker_subnets" {
  type = set(string)
  validation {
    condition     = length(var.worker_subnets) == 2
    error_message = "Provide the two private dev subnets."
  }
}

provider "aws" {
  region              = "ap-northeast-2"
  allowed_account_ids = [var.account_id]
  default_tags {
    tags = {
      Environment   = "dev"
      SphinxRuntime = var.runtime_id
      ManagedBy     = "sphinx-dev-delivery"
    }
  }
}

data "aws_eks_cluster" "dev" {
  name = "sphinx-dev"
  lifecycle {
    postcondition {
      condition = (
        self.tags["SphinxRuntime"] == var.runtime_id && self.tags["Environment"] == "dev" &&
        self.status == "ACTIVE" && !self.vpc_config[0].endpoint_public_access &&
        self.vpc_config[0].endpoint_private_access && toset(self.vpc_config[0].subnet_ids) == var.worker_subnets
      )
      error_message = "Expected the pinned, private dev cluster."
    }
  }
}
data "aws_instance" "edge" {
  instance_id = var.edge_id
}
data "aws_vpc_peering_connection" "dev" {
  id     = var.peering_id
  status = "active"
  lifecycle {
    postcondition {
      condition = (
        toset([self.vpc_id, self.peer_vpc_id]) == toset([data.aws_route_table.edge.vpc_id, data.aws_eks_cluster.dev.vpc_config[0].vpc_id]) &&
        self.owner_id == var.account_id && self.peer_owner_id == var.account_id
      )
      error_message = "Use only the existing same-account development peering."
    }
  }
}
data "aws_route_table" "edge" {
  subnet_id = data.aws_instance.edge.subnet_id
}
data "aws_subnet" "worker" {
  for_each = var.worker_subnets
  id       = each.key
}
data "aws_route_table" "worker" {
  for_each  = var.worker_subnets
  subnet_id = each.key
}

resource "aws_route" "to_dev" {
  for_each                  = var.worker_subnets
  route_table_id            = data.aws_route_table.edge.id
  destination_cidr_block    = data.aws_subnet.worker[each.key].cidr_block
  vpc_peering_connection_id = data.aws_vpc_peering_connection.dev.id
}
resource "aws_route" "return_edge" {
  for_each                  = var.worker_subnets
  route_table_id            = data.aws_route_table.worker[each.key].id
  destination_cidr_block    = "${data.aws_instance.edge.private_ip}/32"
  vpc_peering_connection_id = data.aws_vpc_peering_connection.dev.id
}
resource "aws_vpc_security_group_ingress_rule" "control" {
  security_group_id = data.aws_eks_cluster.dev.vpc_config[0].cluster_security_group_id
  cidr_ipv4         = "${data.aws_instance.edge.private_ip}/32"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  description       = "Private dev EKS API via the existing dev HTTPS edge"
}

# There are no user-supplied host, port or command parameters.
resource "aws_ssm_document" "tunnel" {
  name            = "SphinxDevEksTunnel"
  document_type   = "Session"
  document_format = "JSON"
  content = jsonencode({
    schemaVersion = "1.0"
    description   = "Connect a dev release to the private sphinx-dev Kubernetes API only"
    sessionType   = "Port"
    properties = {
      type            = "LocalPortForwarding"
      host            = trimprefix(data.aws_eks_cluster.dev.endpoint, "https://")
      portNumber      = "443"
      localPortNumber = "16443"
    }
  })
}
