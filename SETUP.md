# Prerequisites & Setup Guide

Everything needed to fork this repository and deploy the full stack from scratch.

---

## 1. Prerequisites

### Accounts

- **AWS Account**
  - Enable **AWS IAM Identity Center (SSO)** in your target region (`eu-central-1` by default) before running Terraform (required by Managed EKS Argo CD).
  - Admin AWS credentials configured locally for the one-time `bootstrap` step.

- **Cloudflare Account** (Free plan works)
  - A domain managed by Cloudflare DNS.
  - Open **Cloudflare Zero Trust** once in the Cloudflare dashboard to initialize your Free Zero Trust organization before running Terraform.

- **Grafana Cloud Account** (Free plan works)
  - Create/have a stack and note its **stack slug**.
  - Create a **Grafana Cloud Access Policy Token** with permissions to read stacks, manage access policies/tokens, manage stack service accounts, and manage Frontend Observability.

- **GitHub Fork**
  - In **Settings → Actions → General → Workflow permissions**, select **Read and write permissions** (required so `build-push.yml` can commit image tags back to `ts-*/values.yaml`).

### Local Tools (only needed for one-time bootstrap & Argo CD root apply)

- `aws` CLI v2
- `terraform` `>= 1.11`
- `kubectl`
- `git`

---

## 2. One-Time AWS Bootstrap (Run Locally)

Creates the GitHub OIDC provider, the `gha-terraform` IAM role, and the S3 Terraform state bucket (`tfstate-mern-dev-<AWS_ACCOUNT_ID>`):

```bash
cd deployment/infra/bootstrap
terraform init
terraform apply -var="github_repo=<GITHUB_OWNER>/<REPO_NAME>"
```

Replace `<GITHUB_OWNER>/<REPO_NAME>` with your actual GitHub owner and repository.

---

## 3. Configure Repository Placeholders, Secrets, and Variables

### Files to update in your fork before deploying

1. **`deployment/infra/dev/terraform.tfvars`** (non-secret configuration; committed so CI can plan/apply):
   - Set `grafana_stack_slug` (replace `REPLACE_WITH_STACK_SLUG`).
   - Update `cloudflare_zone_name`, `api_hostname`, `pages_domain`, `argocd_admin_email`, and `alert_email` for your domain/email.
   - Optionally narrow `endpoint_public_access_cidrs` if you run Terraform from a fixed CIDR rather than GitHub-hosted runners.
2. **`deployment/charts/external-secrets/config/values.yaml`**:
   - Set `global.accountId` to your quoted 12-digit AWS account ID (replace `"REPLACE_ME"`).
3. **`deployment/charts/kyverno/config/values.yaml`**, **`deployment/argocd/`**, and **`ts-*/values.yaml`**:
   - If you forked to a different GitHub owner/repo, update `ghcr.io/passw0rd404` and `Passw0rd404/train-ticket-aws` references to your owner/repo.

### GitHub Actions Secrets (**Settings -> Secrets and variables -> Actions -> Secrets**)

- `CLOUDFLARE_API_TOKEN` — Cloudflare API token with Zone DNS, Tunnel, and Pages Edit permissions.
- `GRAFANA_CLOUD_ACCESS_POLICY_TOKEN` — Grafana Cloud Access Policy token.

### GitHub Actions Variables (**Settings -> Secrets and variables -> Actions -> Variables**)

- `AWS_ACCOUNT_ID` — 12-digit AWS account ID.
- `CLOUDFLARE_ACCOUNT_ID` — Cloudflare account ID.
- `CF_PAGES_PROJECT` — `train-ticket-ui` (must match `pages_project_name` in `terraform.tfvars`).
- `SITE_URL` — `https://<your-pages-domain>` (for example `https://aws.abdullahsameh.tech`).
- `FARO_COLLECTOR_URL` — output `faro_collector_url` from Terraform apply (set before running `Frontend - Release`).
- `ADMIN_PRINCIPAL_ARNS` *(optional)* — JSON list of IAM user/role ARNs (e.g. `["arn:aws:iam::123456789012:role/Admin"]`) to grant `kubectl` access alongside `gha-terraform`.

---

## 4. Deploy Infrastructure & Argo CD

1. Run **Actions -> Terraform apply** (`workflow_dispatch`).
   - Terraform provisions VPC, EKS (IAM-authenticated public endpoint), RDS MySQL, Amazon MQ, Cloudflare Tunnel + Pages, Grafana Cloud resources, Secrets Manager secrets, EKS Pod Identity roles for ESO, and the Managed Argo CD capability.
   - Terraform automatically registers the EKS cluster (`in-cluster`) in Argo CD and applies `deployment/argocd/projects.yaml` and `deployment/argocd/root.yaml`.
2. Copy the `faro_collector_url` output into the `FARO_COLLECTOR_URL` GitHub variable.
3. Update the `production/notification-email` secret in AWS Secrets Manager (`address` and `password`) if you enable email notifications.
4. Run **Actions -> Build & Push Images** (if you haven't built images under your fork yet) and **Actions -> Frontend - Release (Cloudflare Pages)**.
