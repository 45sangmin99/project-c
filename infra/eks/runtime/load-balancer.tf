variable "ingress" {
  type = object({ host = string, certificate_arn = string, trusted_cidrs = set(string) })
  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9.-]+[a-z0-9]$", var.ingress.host)) && can(regex("^arn:aws:acm:ap-northeast-2:${var.account_id}:certificate/[a-f0-9-]+$", var.ingress.certificate_arn)) && length(var.ingress.trusted_cidrs) > 0 && alltrue([for net in var.ingress.trusted_cidrs : can(cidrnetmask(net)) && (var.environment == "prod" || try(tonumber(split("/", net)[1]) >= 24, false))])
    error_message = "Require an ACM certificate in this account. Dev ingress accepts only approved ranges (/24 or narrower)."
  }
}
locals {
  ports = { web = 3000, api = 4000, relay = 4000 }
  # Next handles authentication and a few same-origin routes directly.
  paths = concat([for path in ["auth", "attempt", "company/hiring-agent", "company/model", "home-agent", "review-coach", "desktop", "storage/health"] :
    { component = "web", prefix = "/api/${path}" }],
  [{ component = "relay", prefix = "/ws" }, { component = "api", prefix = "/api" }, { component = "web", prefix = "/" }])
}
resource "aws_security_group" "front" {
  name_prefix = "${local.cluster}-alb-"
  description = "Sphinx HTTPS entry point"
  vpc_id      = var.network.vpc_id
}
resource "aws_vpc_security_group_ingress_rule" "https" {
  for_each          = var.ingress.trusted_cidrs
  security_group_id = aws_security_group.front.id
  cidr_ipv4         = each.value
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
}
# A restricted public launch still needs to verify the real certificate
# before publishing DNS. The management host lives in zone A.
resource "aws_vpc_security_group_ingress_rule" "operator_smoke" {
  count             = local.delivery && !contains(var.ingress.trusted_cidrs, "0.0.0.0/0") ? 1 : 0
  security_group_id = aws_security_group.front.id
  cidr_ipv4         = "${aws_eip.outbound["ap-northeast-2a"].public_ip}/32"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  description       = "Verify HTTPS through the operator NAT before publishing DNS"
}
resource "aws_vpc_security_group_egress_rule" "targets" {
  for_each                     = toset(["3000", "4000"])
  security_group_id            = aws_security_group.front.id
  referenced_security_group_id = aws_security_group.service.id
  ip_protocol                  = "tcp"
  from_port                    = tonumber(each.value)
  to_port                      = tonumber(each.value)
}
resource "aws_vpc_security_group_ingress_rule" "targets" {
  for_each                     = toset(["3000", "4000"])
  security_group_id            = aws_security_group.service.id
  referenced_security_group_id = aws_security_group.front.id
  ip_protocol                  = "tcp"
  from_port                    = tonumber(each.value)
  to_port                      = tonumber(each.value)
}
resource "aws_lb" "shared" {
  name                       = "${local.cluster}-alb"
  internal                   = var.private_trial
  load_balancer_type         = "application"
  security_groups            = [aws_security_group.front.id]
  subnets                    = var.private_trial ? local.workers : [for zone in var.network.zones : zone.public]
  idle_timeout               = 120
  enable_deletion_protection = !local.dev
  drop_invalid_header_fields = true
}
resource "aws_lb_target_group" "services" {
  for_each             = local.ports
  name                 = "${local.cluster}-${each.key}"
  port                 = each.value
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = var.network.vpc_id
  deregistration_delay = 45
  health_check {
    path                = each.key == "web" ? "/health.txt" : "/readyz"
    matcher             = "200"
    interval            = 10
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 2
  }
}
resource "aws_lb_listener" "https" {
  load_balancer_arn = aws_lb.shared.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.ingress.certificate_arn
  default_action {
    type = "fixed-response"
    fixed_response {
      content_type = "text/plain"
      status_code  = "404"
    }
  }
}
resource "aws_lb_listener_rule" "routes" {
  for_each     = { for index, item in local.paths : item.prefix => merge(item, { priority = index + 1 }) }
  listener_arn = aws_lb_listener.https.arn
  priority     = each.value.priority
  condition {
    host_header { values = [var.ingress.host] }
  }
  condition {
    path_pattern { values = each.key == "/" ? ["/*"] : [each.key, "${each.key}/*"] }
  }
  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.services[each.value.component].arn
  }
}

resource "aws_route53_record" "service" {
  count           = var.publish_dns ? 1 : 0
  zone_id         = var.dns_zone_id
  name            = var.ingress.host
  type            = "A"
  allow_overwrite = false
  alias {
    name                   = aws_lb.shared.dns_name
    zone_id                = aws_lb.shared.zone_id
    evaluate_target_health = true
  }
  depends_on = [aws_lb_listener_rule.routes]
}
