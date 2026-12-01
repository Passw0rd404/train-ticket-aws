<!-- TODO: Add cover image once ready -->
<!-- ![Train Ticket AWS Architecture](docs/cover.png) -->

# train-ticket-aws

**Cloud-Native Train Ticket on AWS EKS**

A GitOps-first, security-hardened Kubernetes platform running the 44-service Train Ticket microservice benchmark on AWS EKS, built with Managed EKS Argo CD, External Secrets Operator (EKS Pod Identity), Traefik Gateway API + Argo Rollouts, Karpenter, Kyverno CEL policies, Cloudflare Tunnel & Pages, and Grafana Cloud (Mimir / Loki / Tempo / Faro / Alloy).

<!-- TODO: Replace with your blog post URL once published -->
> *Blog post coming soon — full architecture deep-dive, GitOps sync waves, and lessons learned.*

---

## Getting Started (`main` vs `template` Branch)

This repository has two branches:

| Branch | Purpose |
| --- | --- |
| `main` | My live environment branch (contains my domain, email, AWS account ID, Grafana stack slug, and `Passw0rd404/train-ticket-aws` references) |
| `template` | Clean forkable starter branch — all personal domains, emails, account IDs, stack slugs, and owner/repo references replaced with `REPLACE_ME` |

If you want to deploy this stack yourself:

1. Fork or clone the `template` branch (set `template` as your default branch on GitHub, or run `git clone -b template --single-branch https://github.com/Passw0rd404/train-ticket-aws.git`).
2. Follow **[SETUP.md](./SETUP.md)** step by step to replace every `REPLACE_ME` placeholder, configure GitHub Secrets & Variables, and run the one-time `bootstrap` stack.
3. Trigger **Actions -> Terraform apply**, **Build & Push Images**, and **Frontend - Release (Cloudflare Pages)**.

---

## Documentation Map

| Document | What You Will Find Inside |
| --- | --- |
| **[SETUP.md](./SETUP.md)** | Step-by-step guide to fork `template`, replace `REPLACE_ME` values, populate `terraform.tfvars`, set GitHub Secrets/Variables, bootstrap AWS, and deploy |
| **[docs/architecture.md](./docs/architecture.md)** | End-to-end ASCII request flow (`Cloudflare Pages -> Tunnel -> Traefik -> 44 Microservices -> RDS / MQ`), VPC/EKS layout, and namespace map |
| **[docs/gitops-and-secrets.md](./docs/gitops-and-secrets.md)** | Managed EKS Argo CD App-of-Apps sync waves (`-1` to `4`), `platform` vs `train-ticket` isolation, ESO Pod Identity stores, and Argo Rollouts canaries |
| **[docs/observability-and-alerting.md](./docs/observability-and-alerting.md)** | Alloy OTLP/logs/metrics pipeline, Grafana Cloud (Mimir/Loki/Tempo/Faro), 10 `sql_exporter` business metrics, 7 Grafana alerts, and 8 CloudWatch alarms |
| **[docs/security-and-ci.md](./docs/security-and-ci.md)** | Cosign keyless signing + Kyverno CEL policies, NetworkPolicies, and the 8 GitHub Actions CI/CD & security workflows |
| **[docs/infrastructure-and-operations.md](./docs/infrastructure-and-operations.md)** | Terraform `bootstrap` + `dev` modules, Karpenter autoscaling, day-2 releases/rollbacks, and clean teardown (including VPC CNI ENI cleanup) |

---

## Repository Structure

```text
.
├── .github/workflows/          # 8 CI/CD, security, Terraform, and Cloudflare Pages workflows
├── deployment/
│   ├── argocd/                 # Root App-of-Apps (root.yaml), projects.yaml, services.yaml, 18 platform apps
│   ├── charts/
│   │   ├── argo-rollouts/      # Argo Rollouts + Gateway API plugin & ClusterAnalysisTemplate
│   │   ├── cloudflared/        # Cloudflare Tunnel deployment, PDB, NetworkPolicy & ExternalSecret
│   │   ├── db-init/            # One-shot RDS MySQL schema/user provisioning Job
│   │   ├── external-secrets/   # ESO config & config/ chart (8 ClusterSecretStores + 8 Namespaces)
│   │   ├── karpenter/          # Karpenter controller values & EC2NodeClass / NodePool v1
│   │   ├── kyverno/            # Kyverno v1.20+ values & CEL policies (Cosign, PSS, mutation, cleanup)
│   │   ├── monitoring/         # Alloy Collector, Alloy Logs, kube-state-metrics, node-exporter & DB/MQ exporters
│   │   ├── traefik/            # ClusterIP Traefik Gateway API controller, Gateway & middlewares
│   │   ├── tt-app/             # Consumer chart wrapping tt-common for each microservice
│   │   └── tt-common/          # Shared library chart (Rollout, Service, HTTPRoute, ExternalSecret, NetworkPolicy, HPA, PDB)
│   └── infra/
│       ├── bootstrap/          # One-time local Terraform: GitHub OIDC, gha-terraform role & versioned S3 state bucket
│       ├── dev/                # Main Terraform stack (terraform.tfvars + 10 modules)
│       └── modules/            # app-secrets, argocd, cloudflare, cloudwatch, eks, eso, grafana, mq, rds, vpc
├── docker/java-runtime/        # Shared non-root Java 8 + OpenTelemetry Java agent base image
├── functions/                  # Cloudflare Pages Functions proxying /api/v1/*, /office/* & /getVoucher
├── ts-*/                       # 44 backend microservices (40 Java, 2 Python, 1 Node.js, 1 Go) + ts-common + ts-ui-dashboard
├── README.md
└── SETUP.md
```

---

## Quick Start (Workflows & Commands)

| Step / Workflow | Purpose |
| --- | --- |
| `cd deployment/infra/bootstrap && terraform apply -var="github_repo=<OWNER>/<REPO>"` | Create GitHub OIDC provider, `gha-terraform` IAM role, and S3 Terraform state bucket |
| **Actions -> Terraform apply** | Provision VPC, EKS, RDS MySQL, Amazon MQ, Cloudflare Tunnel/Pages, Grafana Cloud, Secrets Manager, and bootstrap Argo CD |
| **Actions -> Build & Push Images** | Build, Trivy-scan, push to GHCR, generate SPDX SBOM + SLSA provenance, Cosign-sign, and bump `ts-*/values.yaml` tags |
| **Actions -> Frontend - Release (Cloudflare Pages)** | Inject `FARO_COLLECTOR_URL`, stamp `version.txt`, deploy `ts-ui-dashboard/static` + `functions/` to Cloudflare Pages |
| **Actions -> Frontend - Rollback (Cloudflare Pages)** | Re-deploy any historical Git commit SHA to Cloudflare Pages and verify `/version.txt` |
| **Actions -> Terraform destroy** | Terminate Karpenter EC2 instances, clean dangling VPC CNI ENIs, and destroy the `dev` Terraform stack |
