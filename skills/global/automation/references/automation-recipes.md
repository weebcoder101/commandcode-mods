# Automation Recipes

Copy-paste implementations backing `../SKILL.md`.

## Systemd Timer (preferred over cron on modern Linux)

```ini
# /etc/systemd/system/nightly-audit.service
[Unit]
Description=Nightly dependency audit

[Service]
Type=oneshot
User=deploy
WorkingDirectory=/opt/app
ExecStart=/opt/app/scripts/nightly-audit.sh
TimeoutStartSec=3600
# Hardened defaults:
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/app-state
```

```ini
# /etc/systemd/system/nightly-audit.timer
[Unit]
Description=Run nightly audit at 03:17 UTC

[Timer]
OnCalendar=*-*-* 03:17:00 UTC
Persistent=true            # run missed job on boot (catches downtime)
RandomizedDelaySec=300

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now nightly-audit.timer
systemctl list-timers nightly-audit.timer          # verify next fire time
journalctl -u nightly-audit.service -n 50          # last run logs
```

Why timers > cron: `Persistent=true` catches missed runs, journald captures logs, dependencies between units are declarative.

## GitHub Actions Scheduled Workflow

```yaml
name: nightly-audit
on:
  schedule:
    - cron: "17 3 * * *"     # UTC only — Actions has no tz field
  workflow_dispatch: {}      # manual trigger for testing

jobs:
  audit:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm audit --audit-level=high || true   # collect, don't abort early
      - run: pip install pip-audit && pip-audit --strict || true
      - name: Notify on findings
        if: failure() || steps.audit.outcome == 'failure'
        env: { SLACK_WEBHOOK: ${{ secrets.SLACK_WEBHOOK }} }
        run: .github/scripts/notify.sh "nightly-audit found issues"
```

Caveat: scheduled workflows are disabled after 60 days of repo inactivity — re-enable or move to infra-owned schedulers.

## Webhook Receiver Skeleton (idempotent, verified)

```ts
import { createHmac, timingSafeEqual } from "crypto";
import { createServer } from "http";

const seen = new Set<string>();   // dedupe store — Redis in production

createServer(async (req, res) => {
  if (req.method !== "POST") { res.statusCode = 405; return res.end(); }
  const raw = await readBody(req);
  const sig = req.headers["x-signature-256"];
  const expected = createHmac("sha256", process.env.WEBHOOK_SECRET!).update(raw).digest("hex");
  if (!sig || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    res.statusCode = 401; return res.end();               // verify BEFORE parsing/acting
  }
  const event = JSON.parse(raw);
  if (seen.has(event.id)) { res.statusCode = 200; return res.end(); }  // at-least-once delivery → dedupe
  seen.add(event.id);
  await enqueue(event);                                    // fast ack, work happens async
  res.statusCode = 202; res.end();
}).listen(8080);
// Respond fast (<5s); long work goes to a queue — senders time out and retry, causing duplicate processing.
```

## File-Watch Loop (debounced)

```bash
# watchexec: rebuild + test on change, debounced 500ms
watchexec -r --debounce 500ms \
  --exts ts,tsx,css \
  -- bash -c 'npm run build && npm test -- --reporter=dot'
```

Ignore noisy dirs (`--ignore dist/ --ignore node_modules`) or every build output retriggers itself.

## Notification Helper (context-rich alerts)

```bash
#!/usr/bin/env bash
# notify.sh "message" — sends job name, host, tail of logs
set -euo pipefail
MSG="${1:?message required}"
PAYLOAD=$(jq -n --arg text "🚨 ${JOB_NAME:-$(basename "$0")} on $(hostname): $MSG" '{text: $text}')
curl -fsS -X POST -H 'Content-Type: application/json' \
  -d "$PAYLOAD" "${SLACK_WEBHOOK:?SLACK_WEBHOOK not set}" > /dev/null
```

Secrets via environment only (`SLACK_WEBHOOK` injected from secret manager) — never embedded in scripts.

## Heartbeat (dead man's switch)

```bash
# LAST line of a must-run job — absence of this ping pages you
curl -fsS --max-time 10 "https://hc-ping.example.com/${HEARTBEAT_UUID:?not set}" > /dev/null
```

Monitor the heartbeat externally with a grace period ≈ 2× expected interval.
