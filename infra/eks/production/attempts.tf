# Karpenter can pass only the pre-existing attempt profile. No IAM writes.
locals {
  # Karpenter creates a template for a validation NodeClaim with an empty
  # nodepool label. The EC2NodeClass and cluster tags remain mandatory.
  launch       = [for kind in ["fleet", "instance", "volume", "network-interface", "launch-template", "spot-instances-request"] : "${local.ec2}:${kind}/*"]
  attempt_tags = { "aws:RequestTag/kubernetes.io/cluster/sphinx-prod" = "owned", "aws:RequestTag/karpenter.sh/nodepool" = ["attempts", ""], "aws:RequestTag/karpenter.k8s.aws/ec2nodeclass" = "attempts", "aws:RequestTag/Environment" = "prod" }
  owned_tags   = { "aws:ResourceTag/kubernetes.io/cluster/sphinx-prod" = "owned", "aws:ResourceTag/karpenter.sh/nodepool" = ["attempts", ""], "aws:ResourceTag/karpenter.k8s.aws/ec2nodeclass" = "attempts", "aws:ResourceTag/Environment" = "prod" }
}
resource "aws_iam_role_policy" "attempts" {
  role = aws_iam_role.platform["karpenter"].name
  name = "ProductionAttempts"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "eks:DescribeCluster", Resource = local.cluster },
      { Effect = "Allow", Action = ["ec2:DescribeCapacityReservations", "ec2:DescribeImages", "ec2:DescribeInstances", "ec2:DescribeInstanceStatus", "ec2:DescribeInstanceTypeOfferings", "ec2:DescribeInstanceTypes", "ec2:DescribeLaunchTemplates", "ec2:DescribePlacementGroups", "ec2:DescribeReplaceRootVolumeTasks", "ec2:DescribeSecurityGroups", "ec2:DescribeSnapshots", "ec2:DescribeSpotPriceHistory", "ec2:DescribeSubnets", "ec2:DescribeAvailabilityZones", "pricing:GetProducts"], Resource = "*" },
      { Effect = "Allow", Action = "ssm:GetParameter", Resource = "arn:aws:ssm:ap-northeast-2::parameter/aws/service/*" },
      # Karpenter 1.16 also lists profiles in its NodeClass finalizer, even
      # with an existing profile. No IAM mutation or arbitrary PassRole.
      { Effect = "Allow", Action = "iam:ListInstanceProfiles", Resource = "*" },
      # LegacyInstanceProfileName("sphinx-prod", "ap-northeast-2") for
      # EC2NodeClass/attempts is deterministic. The finalizer checks absence.
      { Effect = "Allow", Action = "iam:GetInstanceProfile", Resource = [
        aws_iam_instance_profile.attempts.arn,
        "arn:aws:iam::${var.account_id}:instance-profile/sphinx-prod_6958735034976564552"
      ] },
      { Effect = "Allow", Action = "iam:PassRole", Resource = aws_iam_role.platform["attempts"].arn, Condition = { StringEquals = { "iam:PassedToService" = "ec2.amazonaws.com" } } },
      { Effect = "Allow", Action = ["ec2:RunInstances", "ec2:CreateFleet"], Resource = concat([
        "arn:aws:ec2:ap-northeast-2::image/*", "arn:aws:ec2:ap-northeast-2::snapshot/*",
        "${local.ec2}:security-group/*", "${local.ec2}:capacity-reservation/*", "${local.ec2}:placement-group/*"
      ], [for zone in local.zones : aws_subnet.tier["worker-${zone}"].arn]) },
      { Effect = "Allow", Action = ["ec2:RunInstances", "ec2:CreateFleet"], Resource = "${local.ec2}:launch-template/*", Condition = { StringEquals = local.owned_tags } },
      { Effect = "Allow", Action = ["ec2:RunInstances", "ec2:CreateFleet", "ec2:CreateLaunchTemplate"], Resource = local.launch, Condition = { StringEquals = local.attempt_tags } },
      { Effect = "Allow", Action = "ec2:CreateTags", Resource = local.launch, Condition = { StringEquals = merge(local.attempt_tags, { "ec2:CreateAction" = ["RunInstances", "CreateFleet", "CreateLaunchTemplate"] }) } },
      { Effect = "Allow", Action = "ec2:CreateTags", Resource = "${local.ec2}:instance/*", Condition = { StringEquals = local.owned_tags, "ForAllValues:StringEquals" = { "aws:TagKeys" = ["Name", "karpenter.sh/nodeclaim", "eks:eks-cluster-name"] } } },
      { Effect = "Allow", Action = ["ec2:TerminateInstances", "ec2:DeleteLaunchTemplate"], Resource = ["${local.ec2}:instance/*", "${local.ec2}:launch-template/*"], Condition = { StringEquals = local.owned_tags } }
    ]
  })
}
