variable "name" { type = string }
variable "env" { type = string }
variable "stack_slug" { type = string }
variable "frontend_origin" { type = string }
variable "alert_email" {
  description = "Optional email for a custom Grafana contact point (must be a Grafana Cloud org member). Empty uses grafana-default-email."
  type        = string
  default     = ""
}
variable "prometheus_datasource_uid" {
  type    = string
  default = "grafanacloud-prom"
}
