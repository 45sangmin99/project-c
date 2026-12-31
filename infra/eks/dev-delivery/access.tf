data "aws_ecr_repository" "dev" {
  name = "sphinx/dev-eks"
  lifecycle {
    postcondition {
      condition     = self.image_tag_mutability == "IMMUTABLE"
      error_message = "Require the immutable development repository."
    }
  }
}

resource "aws_iam_role" "release" {
  name = "SphinxDevEksRelease"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = "arn:aws:iam::${var.account_id}:oidc-provider/token.actions.githubusercontent.com" }
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "repo:45sangmin99@87122613/project-c@1502944403:ref:refs/heads/dev"
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "release" {
  role = aws_iam_role.release.id
  name = "SphinxDevTestedImages"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "ecr:GetAuthorizationToken"
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:DescribeImages",
          "ecr:CompleteLayerUpload", "ecr:InitiateLayerUpload", "ecr:PutImage", "ecr:UploadLayerPart"
        ]
        Resource = data.aws_ecr_repository.dev.arn
      },
      {
        Effect   = "Allow"
        Action   = "eks:DescribeCluster"
        Resource = data.aws_eks_cluster.dev.arn
      },
      {
        Effect   = "Allow"
        Action   = "ssm:StartSession"
        Resource = aws_ssm_document.tunnel.arn
      },
      {
        # AWS checks the instance and document separately. The instance check
        # can omit this key. The only permitted document has a fixed destination.
        Effect    = "Allow"
        Action    = "ssm:StartSession"
        Resource  = data.aws_instance.edge.arn
        Condition = { BoolIfExists = { "ssm:SessionDocumentAccessCheck" = "true" } }
      },
      {
        Effect   = "Allow"
        Action   = ["ssmmessages:OpenDataChannel", "ssm:TerminateSession"]
        Resource = "arn:aws:ssm:ap-northeast-2:${var.account_id}:session/*"
        Condition = {
          StringEquals = { "ssm:resourceTag/aws:ssmmessages:session-id" = "$${aws:userid}" }
        }
      }
    ]
  })
}

resource "aws_eks_access_entry" "release" {
  cluster_name      = data.aws_eks_cluster.dev.name
  principal_arn     = aws_iam_role.release.arn
  type              = "STANDARD"
  kubernetes_groups = ["sphinx:dev-release"]
}
