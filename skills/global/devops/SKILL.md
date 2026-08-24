---
name: devops
description: "Containerize, build CI/CD pipelines, and ship reliably: Docker multi-stage builds, GitHub Actions quality gates (lint → typecheck → test → build), compose stacks, environment/secret management, health checks, and rollback plans. Use when writing or debugging Dockerfiles, compose files, or CI workflows; setting up deployment or release processes; fixing broken pipelines; or hardening production readiness."
chains_with:
  - security
metadata:
  version: 2.0.0
---

# DevOps — Ship Reliably

## Docker Multi-Stage Builds

Node/Vite app:

```dockerfile
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build          # emits dist/

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S app && adduser -S app -G app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
USER app
EXPOSE 3000
HEALTHCHECK CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "dist/server.js"]
```

Python service:

```dockerfile
FROM python:3.12-slim AS builder
WORKDIR /app
COPY requirements.txt .
RUN pip wheel --no-cache-dir --wheel-dir /wheels -r requirements.txt

FROM python:3.12-slim AS runtime
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN useradd --create-home app
COPY --from=builder /wheels /wheels
RUN pip install --no-cache-dir /wheels/* && rm -rf /wheels
COPY src/ ./src/
USER app
EXPOSE 8000
HEALTHCHECK CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/healthz')" || exit 1
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

Layer rules:
- Copy manifests (`package.json`, `requirements.txt`) and install BEFORE copying source — code changes must not bust the dependency layer.
- One concern per RUN; chain cleanup into the same layer: `apt-get update && apt-get install -y pkg && rm -rf /var/lib/apt/lists/*` style cleanup on the SAME line.
- Never bake secrets into layers — not even in builder stages (they survive in cache). Build args are visible via `docker history`; use BuildKit `--mount=type=secret`.
- Run as non-root USER. Pin base image digests for production: `FROM node:22-alpine@sha256:<digest>`.
- `.dockerignore`: `.git`, `node_modules`, `.venv`, `dist`, `.env*`, tests, CI configs.

## CI Quality Gate — lint → typecheck → test → build

Order matters: fail fast at the cheapest check.

```yaml
name: ci
on:
  push: { branches: [main] }
  pull_request:

jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run lint            # seconds
      - run: npm run typecheck       # tsc --noEmit
      - run: npm test -- --coverage  # minutes
      - run: npm run build           # proves the artifact compiles
      - uses: actions/upload-artifact@v4
        with: { name: dist, path: dist }

  docker:
    needs: quality                   # image only builds after all gates pass
    runs-on: ubuntu-latest
    permissions: { contents: read, packages: write }
    steps:
      - uses: actions/checkout@v4
      - uses: docker/login-action@v3
        with: { registry: ghcr.io, username: ${{ github.actor }}, password: ${{ secrets.GITHUB_TOKEN }} }
      - uses: docker/build-push-action@v6
        with:
          push: ${{ github.ref == 'refs/heads/main' }}
          tags: ghcr.io/${{ github.repository }}:${{ github.sha }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

Pipeline rules:
- Every gate is blocking; no `continue-on-error` on lint/typecheck/test.
- Cache dependencies (`cache: npm|pip`), never cache `node_modules` directories directly.
- Pipelines target <10 min wall time; anything slower gets parallelized or split.
- Secrets ONLY via `${{ secrets.* }}` masked env vars — never echoed, never written to files that end up in artifacts.
- Scan the built image before push: `trivy image --exit-code 1 --severity HIGH,CRITICAL <image>`.

## Environment & Secrets

```bash
# .env — local only, NEVER committed (.env* in .gitignore)
DATABASE_URL=postgresql://localhost:5432/appdb
API_KEY=            # injected by secret manager in real environments
```

- Config comes from environment variables with fail-fast validation at boot (zod schema server-side / pydantic `Settings`). App refuses to start on missing required vars.
- Local: `.env` + dotenv loader. CI: encrypted repo/package secrets. Production: secret manager (Vault/cloud KMS) with rotation.
- Same image promotes through environments — differences come from env/config ONLY, never rebuilds.

## Compose Stack

```yaml
services:
  api:
    build: .
    ports: ["3000:3000"]
    environment:
      DATABASE_URL: postgresql://app:app@db:5432/appdb   # dev-only value; prod injects its own
    depends_on:
      db: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:3000/healthz"]
      interval: 30s
      timeout: 3s
      retries: 3
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: app      # local dev credential only
      POSTGRES_DB: appdb
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U app -d appdb"]
      interval: 5s
volumes:
  pgdata:
```

## Production Readiness Checklist

- [ ] `/healthz` liveness (process up) + `/readyz` readiness (dependencies reachable) — separate concerns
- [ ] Graceful shutdown: SIGTERM → stop accepting, drain in-flight, exit ≤30s
- [ ] Logs to stdout as JSON lines: timestamp, level, requestId, msg — no files inside the container
- [ ] Resource limits set (memory/CPU) so one container can't starve the host
- [ ] Error tracking wired (Sentry or equivalent)
- [ ] Rate limiting + CORS allowlist + security headers at the edge
- [ ] Backups scheduled AND restore tested (an untested backup is a rumor)
- [ ] Alerts on symptoms (error rate, latency, saturation), not causes
- [ ] Rollback = redeploy previous tag/image digest; documented and rehearsed

## Failure Modes

| Symptom | Root cause | Fix |
|---|---|---|
| Image rebuilds reinstall all deps every commit | Source copied before manifest | Manifest+install layers first |
| Works locally, crashes in container | Missing env var / different arch | Fail-fast config validation; build for target platform |
| Container exits instantly, no logs | PID 1 doesn't handle signals / crashed on boot | `docker logs`; init process; validate entrypoint locally |
| OOM-killed under load | No memory limit + unbounded heap | Set limits; size heap below limit; load-test |
| CI green but deploy breaks | Build not part of the gate | Add `npm run build` step; deploy the exact artifact you tested |
| Flaky pipeline: network timeouts | External calls without retry/cache | Retry with backoff; pin mirrors; cache dependencies |
| Disk fills on host | Old images/containers accumulate | Prune old images weekly; log rotation on the daemon |
| Secret appears in `docker history` | ARG/ENV baked a credential | Rebuild with `--mount=type=secret`; rotate the leaked key NOW |

## Verification

```bash
docker build -t app:local .                          # clean build, no warnings about secrets
docker run --rm -d -p 3000:3000 --name app app:local
curl -sf http://localhost:3000/healthz               # 200
docker exec app id -u                                # non-zero (non-root)
docker history app:local | grep -iE 'secret|key'     # empty
trivy image --exit-code 1 --severity HIGH,CRITICAL app:local
act -j quality                                       # dry-run workflow locally (optional)
```

Deep dives: `references/devops-runbook.md` — zero-downtime rollout patterns, image signing, log aggregation setup, database migration gating.
