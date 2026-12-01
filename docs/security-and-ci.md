# Supply Chain Security, Cluster Policies & CI/CD

Security is layered across **build time** (GitHub Actions scanning + Cosign OIDC signing + SBOM/SLSA), **admission time** (Kyverno v1.20+ CEL policies), and **runtime** (non-root containers, NetworkPolicies, and scoped IAM).

---

## 1. Container Supply Chain (`build-push.yml`)

```text
  git push main
       |
       +---> [ runtime job ]  docker/java-runtime (Java 8 + OTel agent, UID 10001)
       |          |  build -> Trivy -> push GHCR -> SPDX SBOM -> SLSA provenance -> Cosign sign
       |          v  (passes exact immutable @sha256 digest to Java jobs)
       |
       +---> [ java (40 services) & other (4 services) ]
       |          |  Maven/Docker build -> Trivy vuln+secret -> push GHCR -> Syft SPDX SBOM
       |          |  -> SLSA provenance -> Cosign keyless sign (GitHub OIDC + Rekor)
       |          v
       +---> [ update-values job ]
                  Commits sha-<short> image tags back to ts-*/values.yaml [skip ci]
                  Argo CD picks up new tags and triggers Argo Rollouts
```

---

## 2. Kyverno v1.20+ CEL Admission Policies (`deployment/charts/kyverno/config`)

| Policy Kind / Name | Scope | Enforcement |
| --- | --- | --- |
| `ImageValidatingPolicy` (`verify-ghcr-images`) | All Pods & ephemeral containers pulling from `ghcrPrefix` | Verifies Cosign keyless OIDC signature against `build-push.yml@refs/heads/main` via Rekor and mutates tags to `@sha256` digests (`failurePolicy: Fail`) |
| `ValidatingPolicy` (`enforce-pod-security`) | `tt-*`, `cloudflared`, `traefik` | Blocks `hostNetwork`, `hostPID`, `hostIPC`, privileged containers, and any unapproved image registry |
| `MutatingPolicy` (`mutate-pod-defaults`) | All 5 `tt-*` app namespaces | Forces `automountServiceAccountToken: false`, `runAsNonRoot: true`, `seccompProfile: RuntimeDefault`, `allowPrivilegeEscalation: false`, and `capabilities.drop: ["ALL"]` |
| `GeneratingPolicy` (`generate-tt-namespace-defaults`) | Any `tt-*` namespace | Auto-generates `default-limitrange` (`100m`/`300Mi` req, `500m`/`2000Mi` limit) and `default-deny-ingress` `NetworkPolicy` |
| `DeletingPolicy` (`cleanup-finished-pods`, `cleanup-bare-pods`) | `tt-*`, `cloudflared`, `traefik` | Cron cleanup of finished pods `> 1h` (excluding `mysql-db-init`) and unowned bare pods `> 24h` |

---

## 3. GitHub Actions Workflows (`.github/workflows/`)

| Workflow | Trigger | What It Does |
| --- | --- | --- |
| `build-push.yml` | Push `main` / `v*.*.*` / PR / manual | Builds base runtime + 44 service images, runs Trivy, uploads SARIF, attaches SBOM + SLSA + Cosign signature, updates `ts-*/values.yaml` |
| `code-quality.yml` | Push `main` / PR / manual | Path-filtered PMD (Java), Ruff (Python), Biome (Node/JS), `golangci-lint` (Go), HTMLHint/retire.js (Frontend), Hadolint (Dockerfiles), plus Semgrep, Gitleaks, OSV-Scanner & CodeQL |
| `helm-ci.yml` | PR / push to `deployment/charts/**` or `ts-*/values.yaml` | `helm lint --strict`, chart version bump check, templates all 44 services via `tt-app`, validates with `kubeconform`, runs Trivy config scan, publishes & signs `tt-common` OCI chart on `chart-v*` tags |
| `services-ci.yml` | Manual | Python `pip-audit`, Node `npm audit`, Go `govulncheck`, PR dependency review |
| `infrastructure_apply.yml` | Manual | `terraform fmt`, `validate`, `tflint`, `checkov`, `plan`, `apply`, and markdown apply checklist summary |
| `infrastructure_destroy.yml` | Manual (`destroy-dev` confirm) | Terminates Karpenter EC2 nodes, deletes detached `aws-K8S-*` VPC CNI ENIs, runs `terraform destroy` with ENI-cleanup retry |
| `frontend-release.yml` | Manual | Writes `faro-config.js`, stamps `version.txt`, deploys `ts-ui-dashboard/static` + `functions/` via Wrangler, verifies live `/version.txt` |
| `frontend-rollback.yml` | Manual (`sha` input) | Checks out an earlier Git SHA, injects `faro-config.js`, deploys to Cloudflare Pages, verifies live `/version.txt` |
