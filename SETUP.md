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

