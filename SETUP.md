# Prerequisites & Setup Guide

Everything required to fork this repository from the `template` branch, configure all placeholders, and deploy the full AWS + Cloudflare + Grafana Cloud stack from scratch.

---

## 1. Prerequisites

### Accounts

1. **AWS Account**
   - Enable **AWS IAM Identity Center (SSO)** in your target region (`eu-central-1` by default) **before** running Terraform. The `argocd` module fails if no Identity Center instance exists in the region.
   - Local AWS admin credentials configured (`aws configure` / SSO) for the one-time `deployment/infra/bootstrap` step.
2. **Cloudflare Account** (Free plan works)
   - A domain/zone managed by Cloudflare DNS.
   - Open **Cloudflare Zero Trust** once in the Cloudflare dashboard to initialize your Free Zero Trust organization before running Terraform.
   - A Cloudflare API Token with **Account: Cloudflare Tunnel (Edit)**, **Account: Cloudflare Pages (Edit)**, and **Zone: DNS (Edit)** permissions.
3. **Grafana Cloud Account** (Free plan works)
   - Note your stack's **slug** and **Cloud Provider API URL** matching your stack region (for example `https://cloud-provider-api-prod-eu-west-4.grafana.net` for `prod-eu-west-4`).
   - Create a **Grafana Cloud Access Policy Token** with scopes to read stacks, manage access policies/tokens, manage stack service accounts, and manage Frontend Observability.
4. **GitHub Fork**
   - Fork/use the **`template`** branch (set `template` as your default branch, or merge `template` into `main` in your fork — CI workflows and Argo CD target `main` by default).
   - In **Settings -> Actions -> General -> Workflow permissions**, select **Read and write permissions** (required so `build-push.yml` can commit updated `sha-*` image tags back to `ts-*/values.yaml`).

### Local Tools (needed only for `bootstrap` & teardown)

- `aws` CLI v2
- `terraform` `>= 1.11` (`1.15.8` used in CI)
- `kubectl`
- `git`
- `python3` (for S3 version cleanup if tearing down `bootstrap`)

---

## 2. One-Time AWS Bootstrap (Run Locally)

`deployment/infra/bootstrap` uses local state and must be run once with your own AWS admin credentials. It creates:
- GitHub OIDC identity provider (`token.actions.githubusercontent.com`)
- IAM role `gha-terraform` (`AdministratorAccess`, assumable only from `refs/heads/main` of your repo)
- Versioned, encrypted, TLS-only S3 bucket `tfstate-mern-dev-<AWS_ACCOUNT_ID>`

```bash
cd deployment/infra/bootstrap
terraform init
terraform apply -var="github_repo=<GITHUB_OWNER>/<REPO_NAME>"
```

Replace `<GITHUB_OWNER>/<REPO_NAME>` with exact case (e.g. `myuser/train-ticket-aws`).

---

## 3. Replace `REPLACE_ME` Placeholders in Your Fork

If you start from the `template` branch, update these files before deploying:

| File(s) | Key / Pattern to Replace | What to Put |
| --- | --- | --- |
| `deployment/infra/dev/terraform.tfvars` | `REPLACE_ME` values | Your domain, emails, and Grafana stack slug (see table in Section 4) |
| `deployment/infra/dev/variables.tf` & `deployment/infra/modules/argocd/variables.tf` | `REPLACE_ME` defaults | Optional fallback defaults (overridden by `terraform.tfvars`) |
| `deployment/charts/external-secrets/config/values.yaml` | `global.accountId: "REPLACE_ME"` | Your **quoted** 12-digit AWS account ID, e.g. `"123456789012"` (the `eso-config` chart intentionally fails if left as `REPLACE_ME`) |
| `deployment/charts/traefik/config/values.yaml` | `hostname`, `allowedOrigin` | `api.<your-domain>` and `https://<your-pages-domain>` |
| `deployment/charts/tt-common/templates/_httproute.tpl` | `api.REPLACE_ME` | Default HTTPRoute hostname `api.<your-domain>` |
| `functions/api/v1/[[path]].js`, `functions/getVoucher.js`, `functions/office/[[path]].js` | `https://api.REPLACE_ME` | Fallback API origin `https://api.<your-domain>` |
| `deployment/charts/kyverno/config/values.yaml` | `ghcrPrefix`, `cosign.subjectRegExp` | `ghcr.io/<owner-lowercase>/` and escaped `^https://github\.com/<OWNER>/<REPO>/\.github/workflows/build-push\.yml@refs/heads/main$` |
| `deployment/argocd/**/*.yaml` (`projects.yaml`, `root.yaml`, `services.yaml`, `platform/*.yaml`) | `REPLACE_ME_GITHUB_OWNER/REPLACE_ME_REPO` | Your GitHub `owner/repo` |
| `docker/java-runtime/Dockerfile` & `ts-*/Dockerfile` | `REPLACE_ME_GITHUB_OWNER`, `REPLACE_ME_REPO` | Your lowercase GitHub owner (`ghcr.io/<owner>/train-ticket-java-runtime:latest`) & repo |
| `ts-*/values.yaml` & `deployment/charts/tt-common/values.example.yaml` | `registry: ghcr.io/REPLACE_ME_GITHUB_OWNER` | Your lowercase GitHub owner (`ghcr.io/<owner>`) |

---

## 4. What to Put in `deployment/infra/dev/terraform.tfvars`

Terraform loads `deployment/infra/dev/terraform.tfvars` automatically in CI (`infrastructure_apply.yml` and `infrastructure_destroy.yml`), so no `-var-file` flag is needed.

| Variable | Dev Default / Example | Required Change? | Purpose |
| --- | --- | --- | --- |
| `env` | `"dev"` | No | Environment suffix (`train-ticket-<env>`) |
| `vpc_cidr` | `"10.0.0.0/16"` | No | VPC CIDR carved into 3 private, 3 DB, and 3 public subnets |
| `az_count` | `3` | No | Availability Zones in `eu-central-1` |
| `kubernetes_version` | `"1.35"` | No | EKS control plane & managed node AMI version |
| `node_instance_types` | `["m6i.large"]` | No | Base managed node group instance type |
| `node_count` | `3` | No | Core MNG node count (hosts Karpenter + baseline pods; Karpenter scales the rest) |
| `node_disk_size` | `50` | No | Core node root EBS volume (GiB, gp3 encrypted) |
| `endpoint_public_access` | `true` | Optional | Must stay `true` for GitHub-hosted runners to run `kubectl` during bootstrap |
| `endpoint_public_access_cidrs` | `["0.0.0.0/0"]` | Optional | Narrow if applying from a fixed runner CIDR |
| `admin_principal_arns` | `[]` | Optional | Overridden if `ADMIN_PRINCIPAL_ARNS` GitHub Variable is set |
| `db_instance_class` | `"db.m7g.large"` | No | RDS MySQL 8.4 instance class |
| `db_multi_az` | `true` | Optional | Set `false` to cut RDS cost in sandbox testing |
| `db_backup_retention_days` | `1` | No | Automated RDS backup retention |
| `db_deletion_protection` | `false` | Optional | Set `false` for one-click `terraform destroy` |
| `db_skip_final_snapshot` | `true` | Optional | Set `true` for clean `terraform destroy` |
| `mq_engine_version` | `"4.2"` | No | Amazon MQ RabbitMQ version |
| `mq_instance_type` | `"mq.m7g.large"` | No | RabbitMQ broker instance type |
| `mq_deployment_mode` | `"SINGLE_INSTANCE"` | No | Single-AZ broker (`CLUSTER_MULTI_AZ` for HA) |
| `secret_recovery_window_days` | `0` | Optional | `0` enables immediate delete/recreate in Secrets Manager |
| `apply_immediately` | `true` | No | Apply RDS/MQ changes without waiting for maintenance window |
| `cloudflare_zone_name` | `"REPLACE_ME"` | **Yes** | Root DNS zone in Cloudflare (e.g. `example.com`) |
| `api_hostname` | `"api.REPLACE_ME"` | **Yes** | Public API hostname routed via Cloudflare Tunnel -> Traefik |
| `pages_project_name` | `"train-ticket-ui"` | Optional | Cloudflare Pages project name (must match `CF_PAGES_PROJECT` GitHub Variable) |
| `pages_domain` | `"aws.REPLACE_ME"` | **Yes** | Custom domain for Cloudflare Pages frontend |
| `traefik_service_url` | `"http://traefik.traefik.svc.cluster.local:80"` | No | Internal Traefik Service URL targeted by `cloudflared` |
| `enable_argocd` | `true` | No | Enables AWS Managed EKS Argo CD capability |
| `argocd_create_admin_user` | `true` | No | Creates an IAM Identity Center user for Argo CD login |
| `argocd_admin_username` | `"argocd-admin"` | No | Identity Center username for Argo CD admin |
| `argocd_admin_email` | `"REPLACE_ME@example.com"` | **Yes** | Email for the IAM Identity Center Argo CD admin user |
| `grafana_stack_slug` | `"REPLACE_ME"` | **Yes** | Your Grafana Cloud stack slug |
| `alert_email` | `"REPLACE_ME@example.com"` | **Yes** | Email subscribed to AWS CloudWatch SNS alerts |

*(If your Grafana Cloud stack is not in `prod-eu-west-4`, also set `grafana_cloud_provider_api_url` in `terraform.tfvars` or `variables.tf`.)*

---

## 5. GitHub Actions Secrets & Variables

Configure these in **GitHub -> Settings -> Secrets and variables -> Actions**:

### Repository Secrets

| Secret Name | Value / Permissions | Used By |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token with **Tunnel Edit**, **Pages Edit**, and **Zone DNS Edit** | `infrastructure_apply.yml`, `infrastructure_destroy.yml`, `frontend-release.yml`, `frontend-rollback.yml` |
| `GRAFANA_CLOUD_ACCESS_POLICY_TOKEN` | Grafana Cloud Access Policy token (stack read, access policies/tokens, service accounts, Frontend Observability) | `infrastructure_apply.yml`, `infrastructure_destroy.yml` |

### Repository Variables

| Variable Name | Value | Used By |
| --- | --- | --- |
| `AWS_ACCOUNT_ID` | 12-digit AWS account ID (unquoted) | `infrastructure_apply.yml`, `infrastructure_destroy.yml` |
| `CLOUDFLARE_ACCOUNT_ID` | 32-char Cloudflare account ID | `infrastructure_apply.yml`, `infrastructure_destroy.yml`, `frontend-release.yml`, `frontend-rollback.yml` |
| `CF_PAGES_PROJECT` | `train-ticket-ui` (must match `pages_project_name` in `terraform.tfvars`) | `frontend-release.yml`, `frontend-rollback.yml` |
| `SITE_URL` | `https://<your-pages-domain>` (e.g. `https://aws.example.com`) | `frontend-release.yml`, `frontend-rollback.yml` |
| `FARO_COLLECTOR_URL` | Value of Terraform output `faro_collector_url` (set after `Terraform apply`) | `frontend-release.yml`, `frontend-rollback.yml` |
| `ADMIN_PRINCIPAL_ARNS` | *(Optional)* JSON list of IAM ARNs for `kubectl` access, e.g. `["arn:aws:iam::123456789012:role/Admin"]` | `infrastructure_apply.yml` |

---

## 6. Deployment & Verification Order

1. **Build & sign container images first (or right after infra):**
   - Run **Actions -> Build & Push Images** on `main` (required if Kyverno `ImageValidatingPolicy` is enforcing your fork's Cosign OIDC identity on `ghcr.io/<owner>/*`).
   - Make sure your GHCR packages are readable (public, or configured with `imagePullSecrets`).
2. **Provision AWS + Cloudflare + Grafana Cloud + Argo CD:**
   - Run **Actions -> Terraform apply** (`workflow_dispatch`).
   - Terraform provisions VPC, EKS, RDS, MQ, Cloudflare Tunnel/Pages, Grafana Cloud policies/Faro/dashboard/alerts, Secrets Manager entries, ESO Pod Identity roles, Managed Argo CD, registers `in-cluster`, and applies `deployment/argocd/projects.yaml` + `deployment/argocd/root.yaml`.
3. **Post-apply wiring:**
   - Copy Terraform output `faro_collector_url` into the **`FARO_COLLECTOR_URL`** GitHub Repository Variable.
   - Confirm the **AWS SNS subscription** email sent to `alert_email`.
   - *(Optional)* Update `production/notification-email` (`address`, `password`) in AWS Secrets Manager if using SMTP email alerts in `ts-notification-service`.
4. **Deploy the frontend:**
   - Run **Actions -> Frontend - Release (Cloudflare Pages)** (`workflow_dispatch`). It writes `js/faro-config.js`, stamps `version.txt`, deploys `ts-ui-dashboard/static` + `functions/`, and polls `$SITE_URL/version.txt` until live.
5. **Verify in cluster (if `ADMIN_PRINCIPAL_ARNS` is set):**
   ```bash
   aws eks update-kubeconfig --name train-ticket-dev --region eu-central-1
   kubectl get applications -n argocd
   kubectl get rollouts -A
   ```

---

## 7. Teardown

1. Run **Actions -> Terraform destroy** and type `destroy-dev`. The workflow terminates Karpenter nodes, cleans any detached `aws-K8S-*` VPC CNI ENIs (before and on retry), and destroys all `dev` resources.
2. To remove the `bootstrap` stack as well (after verifying `dev` is empty), purge the versioned S3 state bucket and destroy `deployment/infra/bootstrap` locally with your admin AWS credentials:
   ```bash
   # Empty all object versions & delete markers in tfstate-mern-dev-<AWS_ACCOUNT_ID>, then:
   terraform -chdir=deployment/infra/bootstrap destroy -var="github_repo=<GITHUB_OWNER>/<REPO_NAME>"
   ```
