# CI can publish build outputs while the cluster is off. It cannot turn it on.
resource "aws_iam_role" "release" {
  count = local.trial ? 0 : 1
  name  = "SphinxProdEksRelease"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = "arn:aws:iam::${var.account_id}:oidc-provider/token.actions.githubusercontent.com" }
      Condition = { StringEquals = {
        "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
        "token.actions.githubusercontent.com:sub" = "repo:45sangmin99@87122613/project-c@1502944403:ref:refs/heads/main"
      } }
    }]
  })
}
resource "aws_iam_role_policy" "release" {
  count = local.trial ? 0 : 1
  role  = aws_iam_role.release[0].id
  name  = "MainServiceImages"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
      { Effect = "Allow", Action = ["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:DescribeImages", "ecr:CompleteLayerUpload", "ecr:InitiateLayerUpload", "ecr:PutImage", "ecr:UploadLayerPart"], Resource = aws_ecr_repository.prod[0].arn },
      { Effect = "Allow", Action = "eks:DescribeCluster", Resource = local.cluster },
      # The deploy and on/off commands share a conditional lock, never the state files.
      { Effect = "Allow", Action = ["s3:PutObject", "s3:DeleteObject"], Resource = "arn:aws:s3:::${local.state}/operations/locked" },
      { Effect = "Allow", Action = "ssm:GetParameter", Resource = "arn:aws:ssm:${local.region}:${var.account_id}:parameter/sphinx/prod/delivery" },
      { Effect = "Allow", Action = "ssm:StartSession", Resource = "arn:aws:ssm:${local.region}:${var.account_id}:document/SphinxProdEksTunnel" },
      { Effect = "Allow", Action = "ssm:StartSession", Resource = "${local.ec2}:instance/*", Condition = {
        StringEquals = { "ssm:resourceTag/SphinxDelivery" = "sphinx-prod" }
        BoolIfExists = { "ssm:SessionDocumentAccessCheck" = "true" }
      } },
      { Effect = "Allow", Action = ["ssmmessages:OpenDataChannel", "ssm:TerminateSession"], Resource = "arn:aws:ssm:${local.region}:${var.account_id}:session/*", Condition = { StringEquals = { "ssm:resourceTag/aws:ssmmessages:session-id" = "$${aws:userid}" } } }
    ]
  })
}
