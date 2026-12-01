# Infrastructure & Day-2 Operations

---

## 1. Terraform Structure (`deployment/infra/`)

```text
  deployment/infra/
  ├── bootstrap/            # Local state, run once by admin: OIDC + gha-terraform role + S3 state bucket
  ├── dev/                  # Remote S3 backend (use_lockfile = true), run by GitHub Actions
  │     └── main.tf
  │           ├── module.vpc          (3-AZ VPC, private/DB/public subnets, 1 regional NAT GW)
  │           ├── module.eks          (EKS 1.35, addons: vpc-cni, pod-identity, coredns, ebs-csi, metrics-server, Karpenter IAM/SQS)
  │           ├── module.rds          (RDS MySQL 8.4 Multi-AZ, gp3 encrypted, Performance Insights)
  │           ├── module.mq           (Amazon MQ RabbitMQ 4.2 private broker)
  │           ├── module.cloudflare   (Zero Trust Tunnel + ingress config + DNS CNAMEs + Pages project & custom domain)
  │           ├── module.grafana      (Access policies, Faro app, service account, folder, overview dashboard, 7 alert rules)
  │           ├── module.cloudwatch   (SNS topic + 8 RDS/MQ/NAT alarms)
  │           ├── module.argocd       (Managed EKS Argo CD capability + IAM Identity Center admin user + ClusterAdmin access)
  │           ├── module.app_secrets  (9 Secrets Manager secrets: mysql, mysql-readonly, mysql-bootstrap, rabbitmq, notification-email, cloudflare, grafana, grafana-prom-read, jwt)
  │           └── module.eso          (Pod Identity controller role + 8 scoped IAM roles)
  └── modules/
```

---

## 2. Day-2 Workflows

### Deploying a Microservice Change
1. Push code to `main` -> `build-push.yml` builds, scans, signs, pushes `@sha-xxxxxxx`, and commits the new tag to `ts-*/values.yaml`.
2. Argo CD syncs the Application in `train-ticket` -> Argo Rollouts shifts canary traffic using `canary-http-health` against Grafana Cloud Prometheus.
3. Kyverno `verify-ghcr-images` checks the Cosign signature and pins the Pod image to its immutable `@sha256` digest.

### Updating or Rolling Back the Frontend
- **Release latest `main`:** Run **Actions -> Frontend - Release (Cloudflare Pages)**.
- **Rollback:** Run **Actions -> Frontend - Rollback (Cloudflare Pages)** and pass the target Git commit SHA. Both workflows write `faro-config.js` from `vars.FARO_COLLECTOR_URL`, stamp `version.txt`, and verify `$SITE_URL/version.txt` matches.

### Inspecting the Cluster
If `ADMIN_PRINCIPAL_ARNS` was configured in GitHub Variables (or using the `gha-terraform` role):
```bash
aws eks update-kubeconfig --name train-ticket-dev --region eu-central-1
kubectl get applications -n argocd
kubectl get nodepools,ec2nodeclasses
kubectl get clustersecretstores,externalsecrets -A
```

---

## 3. Clean Teardown & Why `aws-K8S-*` ENI Cleanup Exists

During EKS teardown, `vpc-cni` (`aws-node`) secondary ENIs (described as `aws-K8S-<instance-id>`) can remain in `available` state if a Karpenter or managed node terminates before `aws-node` deletes its attached ENIs. A lingering ENI blocks Terraform from deleting the node security group and private subnet (`DependencyViolation`).

`.github/workflows/infrastructure_destroy.yml` handles this automatically:
1. Terminates Karpenter-provisioned EC2 instances and deletes any `available` `aws-K8S-*` ENIs in the `train-ticket-dev` VPC.
2. Runs `terraform destroy -auto-approve`. If Terraform fails (e.g., an ENI was orphaned by the managed node group during destroy), it cleans any newly detached `aws-K8S-*` ENIs and retries `terraform destroy`.
3. Note that `deployment/infra/bootstrap` is **not** destroyed by CI; if tearing down the whole AWS account setup, empty the versioned `tfstate-mern-dev-<AWS_ACCOUNT_ID>` bucket first and run `terraform -chdir=deployment/infra/bootstrap destroy`.
