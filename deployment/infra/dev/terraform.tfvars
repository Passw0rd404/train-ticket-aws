# Loaded automatically by terraform, so the workflows need no -var-file flag.

env = "dev"

vpc_cidr = "10.0.0.0/16"
az_count = 3

# EKS core group: 3 x m6i.large = 6 vCPU and 24 GiB RAM total (intentionally tight so Karpenter scales out).
kubernetes_version  = "1.35"
node_instance_types = ["m6i.large"]
node_count          = 3
node_disk_size      = 50
# Public EKS endpoint stays IAM-authenticated (only gha-terraform and admin_principal_arns have access).
endpoint_public_access       = true
endpoint_public_access_cidrs = ["0.0.0.0/0"]
admin_principal_arns         = []

# RDS MySQL (configured for clean one-command terraform destroy in dev)
db_instance_class        = "db.m7g.large"
db_multi_az              = true
db_backup_retention_days = 1
db_deletion_protection   = false
db_skip_final_snapshot   = true

# Amazon MQ for RabbitMQ 4.2: mq.m7g.large single-instance broker
mq_engine_version  = "4.2"
mq_instance_type   = "mq.m7g.large"
mq_deployment_mode = "SINGLE_INSTANCE"

# Immediate secret deletion in dev so destroy + re-apply never conflicts
secret_recovery_window_days = 0
apply_immediately           = true

# Cloudflare (existing abdullahsameh.tech apex stays untouched)
cloudflare_zone_name = "abdullahsameh.tech"
api_hostname         = "api.abdullahsameh.tech"
pages_project_name   = "train-ticket-ui"
pages_domain         = "aws.abdullahsameh.tech"
traefik_service_url  = "http://traefik.traefik.svc.cluster.local:80"

# Argo CD (managed EKS capability; creates one IAM Identity Center admin user)
enable_argocd            = true
argocd_create_admin_user = true
argocd_admin_username    = "argocd-admin"
argocd_admin_email       = "mern01555206319@gmail.com"

# Grafana Cloud (fill in your Grafana Cloud stack slug)
grafana_stack_slug = "microalligator1624"

alert_email = "mern01555206319@gmail.com"
