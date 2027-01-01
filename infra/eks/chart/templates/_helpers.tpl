{{- define "sphinx.attempts" -}}
{{- printf "sphinx-attempts-%s" .Release.Namespace -}}
{{- end -}}
{{- define "sphinx.validate" -}}
{{- if not (has .Values.environment (list "dev" "prod")) }}{{ fail "invalid environment" }}{{ end -}}
{{- if ne .Release.Namespace .Values.environment }}{{ fail "namespace must match environment" }}{{ end -}}
{{- if eq .Values.environment "prod" }}
  {{- if or (ne .Values.cluster "sphinx-prod") (not (regexMatch "^sphinx-prod-[a-z0-9-]{1,40}$" .Values.runtimeId)) .Values.sharedMaterialsBucket .Values.pilot }}
    {{- fail "require an isolated production runtime" }}
  {{- end }}
  {{- if or (not .Values.autoscaling) (not (deepEqual .Values.pool.capacityTypes (list "on-demand"))) }}
    {{- fail "production requires autoscaling and on-demand nodes" }}
  {{- end }}
  {{- range $role := list "web" "api" "worker" "relay" }}
    {{- $min := int (index $.Values.replicas $role) }}
    {{- $max := int (index $.Values.autoscaling.max $role) }}
    {{- if or (lt $min 2) (lt $max $min) (gt $max 32) }}
      {{- fail "production requires at least two replicas and a bounded maximum for every service" }}
    {{- end }}
  {{- end }}
{{- end }}
{{- if not (regexMatch "^[a-z0-9][a-z0-9-]{0,62}$" .Values.runtimeId) }}{{ fail "invalid runtimeId" }}{{ end -}}
{{- if not (regexMatch "^https://[a-zA-Z0-9.-]+$" .Values.origin) }}{{ fail "origin must be HTTPS" }}{{ end -}}
{{- if not .Values.pool.compatibilityVerified }}{{ fail "verify gVisor compatibility before rollout" }}{{ end -}}
{{- if or (not (regexMatch "^release-[0-9]{8}\\.[0-9]+$" .Values.pool.gvisorRelease)) (not (regexMatch "^[A-Fa-f0-9]{128}$" .Values.pool.gvisorSha512)) }}{{ fail "pin a verified gVisor release and sha512" }}{{ end -}}
{{- if not (has .Values.attempt.provider (list "raon" "antigravity" "codex" "claude" "pi" "choice")) }}{{ fail "invalid provider" }}{{ end -}}
{{- if .Values.pilot }}
{{- if not (and .Values.pilot.users .Values.pilot.runner) }}{{ fail "pilot needs users and a runner" }}{{ end -}}
{{- if not (regexMatch "^[a-z0-9./:_-]+@sha256:[0-9a-f]{64}$" (.Values.pilot.runner.image | default "")) }}{{ fail "pin the pilot image by digest" }}{{ end -}}
{{- end -}}
{{- range $role := list "gateway" "sidecar" "runner" -}}
  {{- $settings := index $.Values.attempt $role -}}
  {{- if not (and $settings.requests.cpu $settings.requests.memory $settings.limits.cpu $settings.limits.memory) }}{{ fail "explicit container requests and limits required" }}{{ end -}}
  {{- if not (regexMatch "^[a-z0-9./:_-]+@sha256:[0-9a-f]{64}$" $settings.image) }}{{ fail "pin workspace images by digest" }}{{ end -}}
{{- end -}}
{{- range $role := list "web" "api" "worker" "relay" -}}
  {{- $service := index $.Values.services $role -}}
  {{- if not (and $service.requests.cpu $service.requests.memory $service.limits.cpu $service.limits.memory) }}{{ fail "explicit service requests and limits required" }}{{ end -}}
  {{- if not (regexMatch "^[a-z0-9./:_-]+@sha256:[0-9a-f]{64}$" (index $.Values.images $role)) }}{{ fail "pin service images by digest" }}{{ end -}}
  {{- if lt (int (index $.Values.replicas $role)) 1 }}{{ fail "positive replica counts required" }}{{ end -}}
{{- end -}}
{{- if not .Values.vpc }}{{ fail "VPC required" }}{{ end -}}
{{- range $role := list "web" "api" "relay" -}}
{{- if not (regexMatch "^arn:aws:elasticloadbalancing:ap-northeast-2:[0-9]{12}:targetgroup/[a-zA-Z0-9-]+/[0-9a-f]+$" (index $.Values.targetGroups $role | default "")) }}{{ fail "approved ALB target group required" }}{{ end -}}
{{- end -}}
{{- if or (ne (len .Values.pool.subnets) 2) (not .Values.pool.instanceTypes) (not .Values.pool.capacityTypes) (not .Values.pool.limits.cpu) (not .Values.pool.limits.memory) }}{{ fail "explicit worker subnets, types and pool limits required" }}{{ end -}}
{{- end -}}
