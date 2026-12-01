# Observability & Alerting

Observability is split into **Grafana Cloud** (metrics, logs, traces, frontend RUM, and application/ingress alerts) and **AWS CloudWatch** (managed RDS, Amazon MQ, and NAT Gateway saturation alarms).

---

## 1. Telemetry Architecture

```text
  +--------------------+       OTLP gRPC (:4317)        +--------------------+      OTLP HTTP       +------------------+
  | 40 Java Services   | -----------------------------> |                    | -------------------> | Grafana Tempo    |
  | (OTel Java Agent)  |                                |  alloy-collector   |                      +------------------+
  +--------------------+                                |  (Deployment)      |
  | ts-ticket-office   | -----------------------------> |                    |   spanmetrics +      +------------------+
  | (OTel Node Agent)  |                                |  Scrapes cluster   |   regex keep filter  | Grafana Mimir    |
  +--------------------+                                |  & exporters       | -------------------> | (Prometheus RW)  |
  | Traefik Gateway    | -----------------------------> |                    |                      +------------------+
  +--------------------+                                +--------------------+
                                                                  ^
     Scrapes: node-exporter (:9100), kube-state-metrics (:8080),  |
              mysqld-exporter (:9104), sql-exporter (:9399),      |
              rabbitmq-exporter (:9419), traefik (:9100),         |
              cAdvisor (kubelet proxy), kyverno (:8000)           |

  +--------------------+       /var/log/pods/*.log      +--------------------+      Loki Push       +------------------+
  | Node CRI Logs      | -----------------------------> |  alloy-logs (DS)   | -------------------> | Grafana Loki     |
  +--------------------+  (drops kube-probe /actuator)  +--------------------+                      +------------------+

  +--------------------+       Faro Web SDK + Tracing   +-------------------------------------------+
  | Cloudflare Pages   | -----------------------------> | Grafana Cloud Frontend Observability      |
  +--------------------+                                +-------------------------------------------+
```

---

## 2. Exporters & Central Cardinality Filter

Because Grafana Cloud free-tier Prometheus has a 10k active series budget, `alloy-collector` funnels **all** scraped metrics and OTLP `spanmetrics` through a single `prometheus.relabel "grafana_cloud_filter"` allow-list before `remote_write`.

| Component | Port | What It Collects |
| --- | --- | --- |
| `node-exporter` | `9100` | Node CPU, memory, disk, network bytes |
| `kube-state-metrics` | `8080` | Pod phases, restarts, waiting reasons, HPA, Deployments, Node conditions |
| `mysqld-exporter` | `9104` | RDS MySQL `mysql_up`, connections, queries, slow queries, InnoDB/table stats (via `tsmonitor` RO user) |
| `sql-exporter` | `9399` | **10 Train Ticket business metrics** queried from `ts` schema (`train_ticket_*`) |
| `rabbitmq-exporter` | `9419` | `rabbitmq_up`, queue messages (ready/unacked), consumers, connections (over HTTPS `:443`) |
| `alloy-collector` | `4317` / `4318` | OTLP trace receiver, batching to Tempo, and `spanmetrics` histogram/call generation |
| `alloy-logs` | DaemonSet | Node pod log tailing with `cri` parsing and health-probe noise drop |

### Custom Business Metrics (`sql-exporter`)

| Metric | Source Query Target |
| --- | --- |
| `train_ticket_users_total` | `user` table count |
| `train_ticket_auth_users_total` | `auth_user` table count |
| `train_ticket_orders_total{status}` | `orders` count grouped by status |
| `train_ticket_orders_other_total{status}` | `orders_other` count grouped by status |
| `train_ticket_vouchers_total` | `voucher` table count |
| `train_ticket_wait_orders_total{status}` | `wait_list_order` count grouped by status |
| `train_ticket_routes_total` | `route` table count |
| `train_ticket_stations_total` | `station` table count |
| `train_ticket_trips_total` | `trip` + `trip2` count |
| `train_ticket_payments_total` | `inside_payment` + `payment` count |

---

## 3. Dashboards & Alert Rules (Terraform-Managed)

### Grafana Cloud (`module.grafana`)

- **Folder:** `Train Ticket (<env>)`
- **Dashboard:** `Train Ticket Overview (<env>)` (Traefik RPS, Traefik 5xx rate, Cloudflared HA connections, Business Totals, RabbitMQ Queue Depth)
- **7 Grafana Alert Rules** (evaluated every `60s`, routed via email contact point):

| Alert Rule | Condition | Severity |
| --- | --- | --- |
| `CloudflaredTunnelDisconnected` | `sum(cloudflared_tunnel_ha_connections) < 1` for `1m` | `critical` |
| `Ingress5xxErrorRateHigh` | Traefik 5xx ratio `> 5%` for `2m` | `critical` |
| `IngressLatencyP95High` | Traefik p95 latency `> 2s` for `3m` | `warning` |
| `ServiceCrashLooping` | Any pod in `tt-*` / `traefik` / `cloudflared` in `CrashLoopBackOff` for `2m` | `critical` |
| `MySQLUnreachable` | `min(mysql_up) < 1` for `1m` | `critical` |
| `RabbitMQUnreachable` | `min(rabbitmq_up) < 1` for `1m` | `critical` |
| `RabbitMQStalledQueue` | Queue ready messages `> 50` with `0` consumers for `2m` | `critical` |

### AWS CloudWatch (`module.cloudwatch` -> SNS Email)

| Alarm | Threshold | Purpose |
| --- | --- | --- |
| `rds-free-storage-low` | `FreeStorageSpace < 5 GiB` | Prevent RDS write freeze |
| `rds-freeable-memory-low` | `FreeableMemory < 256 MiB` (`2` periods) | Catch MySQL OOM / swap thrashing |
| `rds-read-latency-high` | `ReadLatency > 200ms` (`2` periods) | Storage / query saturation |
| `rds-write-latency-high` | `WriteLatency > 200ms` (`2` periods) | Write bottleneck |
| `mq-disk-free-low` | `RabbitMQDiskFree < 2 GiB` | Prevent broker publisher block |
| `mq-message-backlog-high` | `MessageReadyCount > 500` (`2` periods) | Consumer stall detection |
| `nat-port-allocation-error` | `ErrorPortAllocation > 0` | NAT SNAT port exhaustion |
| `nat-packets-dropped` | `PacketsDropCount > 0` | Active NAT packet drops |
