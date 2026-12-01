# Architecture Overview

Train Ticket AWS runs the 44-microservice Train Ticket application on Amazon EKS (`1.35`) with zero public Kubernetes LoadBalancers: all external HTTP traffic enters through **Cloudflare Pages** (frontend + edge proxy functions) and a remotely managed **Cloudflare Tunnel** (`cloudflared`) terminating at an internal `ClusterIP` **Traefik Gateway API** controller.

---

## 1. End-to-End Request & Data Flow

```text
  [ End User Browser ]
     |
     +---> (static HTML/CSS/JS + Faro RUM) ---> [ Cloudflare Pages ] (aws.<domain>)
     |                                                  |
     |                                       /api/v1/*, /office/*, /getVoucher
     |                                                  v
     +---> (direct API or Pages Function proxy) ---> [ Cloudflare Edge ] (api.<domain>)
                                                        |
                                        Outbound QUIC/HTTP2 Tunnel (zero open inbound ports)
                                                        |
                                                        v
  ==========================================================================================
  AWS VPC (10.0.0.0/16, eu-central-1, 3 AZs)
  ==========================================================================================
     |
     v
  [ cloudflared ] (ns: cloudflared, 2 replicas, PDB minAvailable: 1)
     |
     |  HTTP :80 (allowed by NetworkPolicy)
     v
  [ Traefik Gateway API ] (ns: traefik, ClusterIP, 2 replicas, PDB minAvailable: 1)
     |   Middlewares: security-headers, cors-dev
     |   HTTPRoute -> weighted backendRefs (Argo Rollouts canary splits)
     |
     +---> [ 44 Microservices across 5 tt-* namespaces ]
              |         |
              |         +--- OTLP gRPC (:4317) ----------> [ Alloy Collector ] ---> Grafana Tempo & Mimir
              |         +--- CRI stdout logs ------------> [ Alloy Logs DS ] -----> Grafana Loki
              |
              +--- MySQL (:3306, private DB subnets) ----> [ RDS MySQL 8.4 (Multi-AZ) ]
              |
              +--- AMQPS (:5671, private subnets) -------> [ Amazon MQ RabbitMQ 4.2 ]
  ==========================================================================================
```

---

## 2. AWS Network & Compute Layout

```text
  VPC: train-ticket-dev (10.0.0.0/16) across 3 AZs (eu-central-1a / 1b / 1c)
  ├── Public Subnets (/24 x 3)   ──> Internet Gateway + 1 Regional NAT Gateway
  ├── Private Subnets (/20 x 3)  ──> EKS Nodes (core MNG + Karpenter), Amazon MQ, cloudflared, Traefik
  └── Database Subnets (/24 x 3) ──> RDS MySQL 8.4 (Multi-AZ, publicly_accessible = false)
```

| Layer | Implementation | Key Sizing / Behavior |
| --- | --- | --- |
| **Core Node Group** | EKS Managed Node Group (`default`) | `3 x m6i.large` (AL2023 x86_64, 50 GiB encrypted `gp3`); labeled `karpenter.sh/controller=true` so Karpenter controller never schedules on its own nodes |
| **Workload Autoscaling** | Karpenter v1 (`EC2NodeClass` + `NodePool`) | On-demand `c`/`m`/`r` gen >5 `amd64` nodes (`20` CPU / `64Gi` memory cap); `WhenEmptyOrUnderutilized` consolidation after `1m` |
| **Ingress** | Cloudflare Tunnel -> Traefik v39 (`Gateway API`) | No AWS ALB/NLB; Traefik listens on `8000` (ClusterIP `:80`), exposes metrics on `:9100`, emits OTLP traces to Alloy |
| **Database** | RDS MySQL 8.4 (`db.m7g.large`, Multi-AZ) | Shared `ts` schema; `db-init` Job creates `tsapp` (app RW) and `tsmonitor` (monitoring RO) users |
| **Message Broker** | Amazon MQ RabbitMQ 4.2 (`mq.m7g.large`) | Private `SINGLE_INSTANCE` broker; AMQPS on `:5671` and management/Prometheus HTTPS on `:443` |

---

## 3. Kubernetes Namespace & Workload Map

Namespaces are segmented by **least-privilege secret access** (enforced by ESO `ClusterSecretStore` namespace label selectors and Kyverno-generated `default-deny-ingress` NetworkPolicies):

| Namespace | Purpose / Allowed Secrets | Workloads |
| --- | --- | --- |
| `tt-mysql` | `mysql`, `jwt`, `prom-read` | **24 services**: `ts-assurance`, `ts-auth`, `ts-config`, `ts-consign-price`, `ts-consign`, `ts-contacts`, `ts-food-delivery`, `ts-inside-payment`, `ts-order-other`, `ts-order`, `ts-payment`, `ts-price`, `ts-route`, `ts-security`, `ts-station-food`, `ts-station`, `ts-ticket-office`, `ts-train-food`, `ts-train`, `ts-travel2`, `ts-travel`, `ts-user`, `ts-voucher`, `ts-wait-order` |
| `tt-no-secrets` | `jwt`, `prom-read` | **15 services**: `ts-admin-basic-info`, `ts-admin-order`, `ts-admin-route`, `ts-admin-travel`, `ts-admin-user`, `ts-avatar`, `ts-basic`, `ts-cancel`, `ts-execute`, `ts-news`, `ts-rebook`, `ts-route-plan`, `ts-seat`, `ts-travel-plan`, `ts-verification-code` |
| `tt-mysql-rabbitmq` | `mysql`, `rabbitmq`, `jwt`, `prom-read` | **2 services**: `ts-delivery-service`, `ts-food-service` |
| `tt-rabbitmq` | `rabbitmq`, `jwt`, `prom-read` | **2 services**: `ts-preserve-service`, `ts-preserve-other-service` |
| `tt-notification` | `mysql`, `rabbitmq`, `email`, `jwt`, `prom-read` | **1 service**: `ts-notification-service` |
| `tt-db-init` | `mysql-bootstrap` | One-shot `db-init` Kubernetes Job creating `tsapp` and `tsmonitor` MySQL users |
| `cloudflared` | `cloudflare` | `cloudflared` (2 replicas) |
| `traefik` | *(none)* | Traefik Gateway API controller (2 replicas), `GatewayClass`, `Gateway`, `Middleware` CRDs |
| `monitoring` | `monitoring` | `alloy-collector`, `alloy-logs`, `kube-state-metrics`, `node-exporter`, `mysqld-exporter`, `sql-exporter`, `rabbitmq-exporter` |
| `external-secrets` | EKS Pod Identity -> `sts:AssumeRole` | External Secrets Operator + 8 `ClusterSecretStore` objects |
| `kyverno` | *(none)* | Kyverno v1.20+ controllers + 5 CEL policies |
| `karpenter` | EKS Pod Identity | Karpenter controller + `EC2NodeClass` / `NodePool` |
| `argo-rollouts` | *(none)* | Argo Rollouts controller + Gateway API plugin + `ClusterAnalysisTemplate` |
| `argocd` | AWS EKS Capability | Managed Argo CD server + `local-cluster` secret + App-of-Apps |

### Service Language Breakdown (44 Backend Services + Frontend)

| Stack | Count | Services / Notes |
| --- | --- | --- |
| **Java 8 (Spring Boot)** | 40 | Packaged on shared `docker/java-runtime` image with OpenTelemetry Java Agent `v2.31.1` |
| **Python** | 2 | `ts-avatar-service` (Flask), `ts-voucher-service` (Tornado) |
| **Node.js** | 1 | `ts-ticket-office-service` (Express, auto-instrumented via `@opentelemetry/auto-instrumentations-node`) |
| **Go** | 1 | `ts-news-service` |
| **Static Frontend** | 1 | `ts-ui-dashboard/static` + `functions/` deployed to Cloudflare Pages |
