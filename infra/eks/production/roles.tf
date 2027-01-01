locals {
  aws       = "arn:aws"
  region    = "ap-northeast-2"
  cluster   = "arn:aws:eks:${local.region}:${var.account_id}:cluster/sphinx-prod"
  registry  = "arn:aws:ecr:${local.region}:${var.account_id}:repository/sphinx"
  ec2       = "arn:aws:ec2:${local.region}:${var.account_id}"
  data      = aws_s3_bucket.artifacts.arn
  instances = toset(["node", "attempts", "operator"])
  pods = {
    cni        = ["kube-system", "aws-node"]
    alb        = ["kube-system", "aws-load-balancer-controller"]
    autoscaler = ["kube-system", "cluster-autoscaler"]
    karpenter  = ["kube-system", "karpenter"]
    web        = ["prod", "web"]
    api        = ["prod", "api"]
    worker     = ["prod", "worker"]
  }
}

resource "aws_iam_role" "platform" {
  for_each = setunion(local.instances, toset(["cluster"]), toset(keys(local.pods)))
  name     = "${local.prefix}Eks${title(each.key)}"
  assume_role_policy = contains(keys(local.pods), each.key) ? jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow", Principal = { Service = "pods.eks.amazonaws.com" }, Action = ["sts:AssumeRole", "sts:TagSession"]
      Condition = { StringEquals = {
        "aws:SourceAccount"                         = var.account_id
        "aws:RequestTag/eks-cluster-name"           = "sphinx-prod"
        "aws:RequestTag/kubernetes-namespace"       = local.pods[each.key][0]
        "aws:RequestTag/kubernetes-service-account" = local.pods[each.key][1]
      } }
    }]
    }) : jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow", Principal = { Service = each.key == "cluster" ? "eks.amazonaws.com" : "ec2.amazonaws.com" }
      Action = "sts:AssumeRole"
    }]
  })
}
resource "aws_iam_role_policy_attachment" "aws" {
  for_each = {
    cluster  = "AmazonEKSClusterPolicy"
    node     = "AmazonEKSWorkerNodePolicy"
    attempts = "AmazonEKSWorkerNodePolicy"
    cni      = "AmazonEKS_CNI_Policy"
    operator = "AmazonSSMManagedInstanceCore"
  }
  role       = aws_iam_role.platform[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/${each.value}"
}
resource "aws_iam_instance_profile" "operator" {
  name = aws_iam_role.platform["operator"].name
  role = aws_iam_role.platform["operator"].name
}
resource "aws_iam_instance_profile" "attempts" {
  name = aws_iam_role.platform["attempts"].name
  role = aws_iam_role.platform["attempts"].name
}

resource "aws_iam_role_policy" "pull" {
  for_each = toset(["node", "attempts"])
  role     = aws_iam_role.platform[each.key].name
  name     = "PullApprovedImages"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["ecr:GetAuthorizationToken"], Resource = "*" },
      { Effect = "Allow", Action = ["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"], Resource = [
        local.trial ? "${local.registry}/dev-eks" : "${local.registry}/prod-eks",
        "arn:aws:ecr:ap-northeast-2:602401143452:repository/*",
        "arn:aws:ecr:ap-northeast-2:709825985650:repository/*"
      ] }
    ]
  })
}

resource "aws_iam_role_policy" "operator" {
  name = "PrivateBootstrap"
  role = aws_iam_role.platform["operator"].name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "eks:DescribeCluster", Resource = local.cluster },
      { Effect = "Allow", Action = "s3:GetObject", Resource = ["arn:aws:s3:::${local.state}/bootstrap/*", "${local.data}/workspaces/*"] },
      { Effect = "Allow", Action = "secretsmanager:GetSecretValue", Resource = local.trial ? aws_db_instance.prod[0].master_user_secret[0].secret_arn : "arn:aws:secretsmanager:${local.region}:${var.account_id}:secret:/sphinx/prod/eks/*" }
    ]
  })
}

resource "aws_iam_role_policy" "artifacts" {
  for_each = toset(["api", "worker"])
  role     = aws_iam_role.platform[each.key].name
  name     = "ProductionDataOnly"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([
      { Effect = "Allow", Action = ["s3:GetBucketVersioning", "s3:GetBucketLocation"], Resource = local.data },
      { Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject"], Resource = ["${local.data}/workspaces/*"] },
      { Effect = "Allow", Action = ["s3:GetObject"], Resource = "${local.data}/practice-materials/*" }
      ], each.key == "api" ? [
      { Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], Resource = ["${local.data}/proctoring/*", "${local.data}/training/*", "${local.data}/practice-materials/*", "${local.data}/problem-grading/*"] }
      ] : [], each.key == "worker" ? [
      { Effect = "Allow", Action = ["s3:DeleteObject", "s3:DeleteObjectVersion"], Resource = ["${local.data}/workspaces/*", "${local.data}/training/*"] }] : [], each.key == "worker" ? [
      { Effect = "Allow", Action = ["s3:ListBucket", "s3:ListBucketVersions"], Resource = local.data, Condition = { StringLike = { "s3:prefix" = ["workspaces/*", "training/*"] } } }
    ] : [])
  })
}
resource "aws_iam_role_policy" "alb" {
  name = "RegisterProductionTargets"
  role = aws_iam_role.platform["alb"].name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["ec2:DescribeAccountAttributes", "ec2:DescribeAddresses", "ec2:DescribeAvailabilityZones", "ec2:DescribeCoipPools", "ec2:DescribeInstances", "ec2:DescribeInternetGateways", "ec2:DescribeIpamPools", "ec2:DescribeNetworkInterfaces", "ec2:DescribeRouteTables", "ec2:DescribeSecurityGroups", "ec2:DescribeSubnets", "ec2:DescribeTags", "ec2:DescribeVpcPeeringConnections", "ec2:DescribeVpcs", "ec2:GetSecurityGroupsForVpc", "elasticloadbalancing:Describe*"], Resource = "*" },
      { Effect = "Allow", Action = ["elasticloadbalancing:RegisterTargets", "elasticloadbalancing:DeregisterTargets"], Resource = [for role in ["api", "web", "relay"] : "arn:aws:elasticloadbalancing:${local.region}:${var.account_id}:targetgroup/sphinx-prod-${role}/*"] }
    ]
  })
}
resource "aws_iam_role_policy" "autoscaler" {
  name = "ScaleProductionNodes"
  role = aws_iam_role.platform["autoscaler"].name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["autoscaling:DescribeAutoScalingGroups", "autoscaling:DescribeAutoScalingInstances", "autoscaling:DescribeLaunchConfigurations", "autoscaling:DescribeScalingActivities", "autoscaling:DescribeTags", "ec2:DescribeImages", "ec2:DescribeInstanceTypes", "ec2:DescribeLaunchTemplateVersions", "ec2:GetInstanceTypesFromInstanceRequirements", "ec2:DescribeInstanceTypeOfferings", "ec2:DescribeAvailabilityZones", "ec2:DescribeInstances", "ec2:DescribeSubnets"], Resource = "*" },
      { Effect = "Allow", Action = "eks:DescribeNodegroup", Resource = "arn:aws:eks:${local.region}:${var.account_id}:nodegroup/sphinx-prod/services-*/*" },
      { Effect = "Allow", Action = ["autoscaling:SetDesiredCapacity", "autoscaling:TerminateInstanceInAutoScalingGroup"], Resource = "arn:aws:autoscaling:${local.region}:${var.account_id}:autoScalingGroup:*:autoScalingGroupName/eks-services-*", Condition = { StringEquals = { "aws:ResourceTag/k8s.io/cluster-autoscaler/sphinx-prod" = "owned" } } }
    ]
  })
}
