# DevOps Runbook

Operational depth backing `../SKILL.md`.

## Zero-Downtime Rollout Patterns

| Pattern | Mechanism | Use when |
|---|---|---|
| Rolling | Replace instances N at a time behind LB | Default for stateless services |
| Blue-green | Two full stacks; flip traffic atomically | Need instant rollback |
| Canary | Route 1% → 10% → 100% gated on error-rate metrics | High-risk changes, good telemetry |

Rules regardless of pattern:
- Migrations are backward-compatible first: expand (add nullable columns/tables) → deploy code → contract (drop old) in a LATER release. Never rename-and-drop in one deploy.
- Deploy order: migrate DB → roll new code → verify → (next release) drop legacy.
- Health gates: traffic shifts only when `/readyz` passes on new instances.

```bash
# Instant blue-green rollback: flip back to previous stack
kubectl rollout undo deployment/api                 # k8s
# or swap LB target group to the blue stack (cloud-specific)
```

## Database Migration Gating in CI

```yaml
  migrations:
    runs-on: ubuntu-latest
    services:
      postgres: { image: postgres:16-alpine, env: { POSTGRES_PASSWORD: test }, ports: ["5432:5432"] }
    steps:
      - uses: actions/checkout@v4
      - run: npx prisma migrate deploy          # or alembic upgrade head
        env: { DATABASE_URL: postgresql://postgres:test@localhost:5432/postgres }
      - run: npx prisma migrate deploy          # run TWICE: second run must be a no-op (idempotency)
        env: { DATABASE_URL: postgresql://postgres:test@localhost:5432/postgres }
```

A migration that fails on its own second run will eventually fail mid-rollout. Block merge if it does.

## Image Signing & Supply Chain

```bash
# Sign with keyless Sigstore cosign in CI after push
cosign sign --yes ghcr.io/org/app@sha256:<digest>
# Verify at deploy time — refuse unsigned images
cosign verify ghcr.io/org/app@sha256:<digest> \
  --certificate-identity-regexp '^https://github.com/org/app/' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Pin third-party actions by full SHA, not tags (`actions/checkout@<sha>`), in any repo touching production.

## Log Aggregation (self-hosted reference)

- Apps emit JSON lines to stdout — the collector's job starts there, apps stay dumb.
- Docker: `daemon.json` → `log-driver: json-file` with `max-size: 10m`, `max-file: 3` (rotation, not infinite growth).
- Ship with Promtail/Fluent Bit → Loki/Elasticsearch. Keep correlation: every log line carries `requestId` matching the API envelope.
- Retention: 30d hot, 1y cold for audit-relevant streams. Alert on log volume DROP (silent death is the failure mode everyone misses).

## Monitoring Baseline

RED method per service: **R**ate (req/s), **E**rrors (5xx ratio), **D**uration (p50/p95/p99).

```yaml
# Prometheus alert rules — symptom-based
groups:
  - name: api-slo
    rules:
      - alert: HighErrorRate
        expr: sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m])) > 0.02
        for: 5m
      - alert: LatencyP95Breach
        expr: histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le)) > 0.5
        for: 10m
```

Alert on user-visible symptoms with a runbook link in every alert annotation. If an alert pages someone who can't act on it, delete it.

## Release Checklist

1. CI green on main (lint/typecheck/test/build).
2. Image scanned (`trivy`), signed (`cosign`), tagged with immutable digest.
3. Migrations applied (expand phase only).
4. Roll out canary → watch error rate + p95 for 15 min → promote.
5. Tag release, changelog updated, previous digest noted as rollback target.
