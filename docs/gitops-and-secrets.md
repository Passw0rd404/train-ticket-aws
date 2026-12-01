# GitOps, Sync Waves & Secret Management

Everything inside the EKS cluster is deployed declaratively by **AWS Managed EKS Argo CD** using an App-of-Apps pattern (`deployment/argocd/root.yaml`) and least-privilege **External Secrets Operator (ESO)** stores backed by **EKS Pod Identity**.

---

## 1. Argo CD Bootstrap & Project Isolation

During `terraform apply`, `terraform_data.argocd_bootstrap` waits for Argo CD CRDs and applies `projects.yaml` and `root.yaml`. From there, `root` recursively reconciles `deployment/argocd/` with `prune: true` and `selfHeal: true`.

```text
  deployment/argocd/
  ├── projects.yaml (Wave -1)
  │     ├── AppProject: platform      ──> cluster-wide CRDs, namespaces, operators, ClusterSecretStores
  │     └── AppProject: train-ticket  ──> namespace-scoped ONLY across the 5 tt-* service namespaces
  └── root.yaml (Application: root)
        ├── Wave 0..3: platform/*.yaml (18 platform Applications)
        └── Wave 4:    services.yaml   (ApplicationSet: ts-*/values.yaml -> 44 service Applications)
```

### Sync Wave Ordering

| Wave | Applications | Purpose |
| --- | --- | --- |
| **`-1`** | `projects.yaml` (`platform`, `train-ticket`) | Establish RBAC boundaries and allowed source repos/kinds |
| **`0`** | `gateway-api-crds`, `argo-rollouts`, ESO `Namespace` objects | Install Gateway API v1.5.0 CRDs, Rollouts CRDs, and labeled namespaces |
| **`1`** | `external-secrets`, `traefik`, `kyverno`, `karpenter`, `kube-state-metrics`, `node-exporter` | Install core cluster operators and ingress controller |
| **`2`** | `eso-config`, `traefik-config`, `kyverno-config`, `karpenter-config`, `monitoring-config` | Configure `ClusterSecretStore`s, `Gateway`, CEL policies, `NodePool`, and exporters |
| **`3`** | `cloudflared`, `db-init`, `argo-rollouts-config`, `alloy-collector`, `alloy-logs` | Start tunnel, create RDS app/readonly users, attach Rollouts analysis & telemetry |
| **`4`** | `services.yaml` (`train-ticket-services` ApplicationSet) | Deploy all 44 microservices using `deployment/charts/tt-app` -> `tt-common` |

> **Why `platform` vs `train-ticket` matters:** `train-ticket` cannot create `Namespace` or `ClusterSecretStore` resources. Only `eso-config` (in `platform`) controls the `secrets.example.com/*` labels on each namespace.

---

## 2. Two-Hop Least-Privilege Secrets Architecture (ESO + EKS Pod Identity)

ESO uses a **two-hop IAM pattern** so the ESO controller itself has zero direct `secretsmanager:GetSecretValue` permissions:

```text
  [ ESO Controller Pod ] (sa: external-secrets/external-secrets)
          |
          |  (1) EKS Pod Identity -> assumes controller role
          v
  [ IAM Role: train-ticket-dev-eso-controller ]
          |  Permission: ONLY sts:AssumeRole into tt-eso-* scoped roles
          |
          |  (2) ClusterSecretStore (checks Namespace label selector!)
          v
  [ Scoped IAM Roles: tt-eso-mysql | tt-eso-rabbitmq | tt-eso-jwt | ... ]
          |  Permission: GetSecretValue on ONLY its mapped Secrets Manager ARN(s)
          v
  [ AWS Secrets Manager (prefix: production/*) ]
```

### Secret Stores & Namespace Mapping

| `ClusterSecretStore` | IAM Role | Required Namespace Label (`secrets.example.com/...`) | AWS Secret(s) |
| --- | --- | --- | --- |
| `ts-mysql` | `tt-eso-mysql` | `mysql: "true"` | `production/mysql` |
| `ts-mysql-bootstrap` | `tt-eso-mysql-bootstrap` | `mysql-bootstrap: "true"` | `production/mysql-bootstrap` (`tt-db-init` only) |
| `ts-rabbitmq` | `tt-eso-rabbitmq` | `rabbitmq: "true"` | `production/rabbitmq` |
| `ts-email` | `tt-eso-email` | `email: "true"` | `production/notification-email` (`tt-notification` only) |
| `ts-jwt` | `tt-eso-jwt` | `jwt: "true"` | `production/jwt` |
| `cloudflare` | `tt-eso-cloudflare` | `cloudflare: "true"` | `production/cloudflare` (`cloudflared` only) |
| `monitoring` | `tt-eso-monitoring` | `monitoring: "true"` | `production/mysql-readonly`, `production/rabbitmq`, `production/grafana` |
| `grafana-prom-read` | `tt-eso-prom-read` | `prom-read: "true"` | `production/grafana-prom-read` |

---

## 3. Progressive Delivery (`tt-common` + Argo Rollouts)

Every service in `ts-*/values.yaml` is rendered by `deployment/charts/tt-app` -> `tt-common` as an **Argo Rollout** (`argoproj.io/v1alpha1/Rollout`) with two Services (`<name>` stable and `<name>-canary`) and an `HTTPRoute` on `traefik-gateway`:

```text
  Traefik HTTPRoute ──> [ <svc> (stable) ] / [ <svc>-canary ]
                                ^
                                |  Weighted traffic split via Gateway API plugin
                       [ Argo Rollouts ]
                                |
                                |  Queries ClusterAnalysisTemplate: canary-http-health
                                v
                   [ Grafana Cloud Prometheus ] (via grafana-prom-read secret)
```

`canary-http-health` checks `traefik_service_requests_total` 5xx ratio (`<= 0.05`) over 2-minute windows (`interval: 30s`, `count: 2`, `failureLimit: 1`).
