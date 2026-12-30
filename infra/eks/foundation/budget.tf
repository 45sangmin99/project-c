# Optional account-wide notice. No automatic remediation or admissions policy.
variable "monthly_budget" {
  description = "Reviewed USD limit, with an existing team notification email. Independently observed by PlayGround."
  type        = object({ usd = number, email = string })
  default     = null
  validation {
    condition     = var.monthly_budget == null ? true : (var.monthly_budget.usd > 0 && can(regex("^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$", var.monthly_budget.email)))
    error_message = "Specify a positive monthly cost limit and an approved recipient."
  }
}

resource "aws_budgets_budget" "monthly" {
  count        = var.monthly_budget == null ? 0 : 1
  account_id   = var.account_id
  name         = "sphinx-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget.usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.monthly_budget.email]
  }
  lifecycle { prevent_destroy = true }
}
