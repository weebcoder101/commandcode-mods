---
name: automation
description: "Build trigger-driven automations and scheduled jobs: event triggers (webhooks, file watches, CI events), cron schedules with correct five-field syntax, idempotent job scripts, lockfile-based concurrency guards, retry with backoff, dead-man's-switch monitoring, and pipeline chaining of validation steps. Use when creating or debugging scheduled tasks, watchers, CI-triggered jobs, notification pipelines, or any script that runs unattended on a schedule."
chains_with:
  - automated-learning
  - testing
metadata:
  version: 2.0.0
---

# Automation — Trigger-Driven Workflows

Unattended code fails differently than interactive code. Every rule here exists because a job silently died once.

## Anatomy

Each automation declares three parts:

```yaml
# automations/<name>.yaml
name: nightly-dependency-audit
trigger:
  type: cron
  schedule: "17 3 * * *"          # off the :00/:30 marks — see Cron Rules
pipeline:
  - step: npm audit --audit-level=high
    on_fail: continue             # collect all findings, don't stop at first
  - step: pip-audit --strict
    on_fail: continue
notify:
  on_fail: channel=eng-alerts     # silence = health; notify only on failure
```

## Trigger Selection

| Trigger | Use when | Mechanism |
|---|---|---|
| Webhook / event | React to external system in real time | HTTP endpoint → enqueue job |
| Cron schedule | Time-based, no upstream event exists | crontab / CI `schedule:` |
| File watch | Local rebuild/regen loops (`watchexec`, `entr`) | Debounced watcher command |
| CI event | React to push/PR/success of another workflow | `on: pull_request` / `workflow_run` |
| Manual CLI | One-off or dangerous actions | Explicit invocation only |

Prefer event over polling. Poll only when the source has no webhook AND freshness tolerance ≥ poll interval.

## Cron Rules

Five fields: `min hour dom month dow`.

```bash
# crontab -e
CRON_TZ=UTC                          # pin timezone explicitly, never inherit server tz
17 3 * * *      /usr/local/bin/nightly-audit.sh        # daily 03:17 UTC
*/15 * * * *    /usr/local/bin/poll-upstream.sh         # every 15 min
23 */6 * * *    /usr/local/bin/sync-job.sh              # every 6 hours at :23
0 9 * * 1-5     /usr/local/bin/weekday-report.sh        # weekdays 09:00
0 4 1 * *       /usr/local/bin/monthly-cleanup.sh       # 1st of month
```

- Avoid `0 0 * * *`: everyone schedules midnight; use an odd minute.
- `dom`+`dow` OR semantics surprise people: when both are restricted, cron runs on EITHER match. Pick one.
- Always set `PATH` inside crontab (`PATH=/usr/local/bin:/usr/bin:/bin`) — cron's default PATH is minimal and is the #1 "works in my shell" failure.
- Long-running jobs: wrap with `flock` (below). Overlapping cron runs corrupt data more often than they save time.

## Unattended-Job Contract

Every scheduled script MUST have all four:

1. **Idempotency** — safe if run twice. Derive inputs from dated/stateful keys, not "now".
2. **Locking** — `flock` guard prevents overlap:

```bash
#!/usr/bin/env bash
set -euo pipefail
exec 9>/run/lock/nightly-audit.lock
if ! flock -n 9; then
  echo "$(date -u +%FT%TZ) previous run still active, skipping" >&2
  exit 0                                  # skip, do NOT queue up
fi
# ... actual work ...
```

3. **Structured logging** — one JSON line per event to stdout/stderr: `{"ts":"...","level":"info","job":"nightly-audit","msg":"scanned 214 deps"}`. The scheduler/collection captures it; never log to files you'll never read.
4. **Failure signal** — non-zero exit + notification on failure. A silent failure is worse than no job.

## Retry & Alerting

```bash
run_with_retry() {
  local attempts=3 delay=10 cmd="$*"
  for i in $(seq 1 "$attempts"); do
    if $cmd; then return 0; fi
    echo "attempt $i/$attempts failed, retrying in ${delay}s" >&2
    sleep $((delay ** i))                  # exponential backoff: 10, 100, 1000s
  done
  return 1                                 # final failure propagates to alert layer
}
```

- Retry transient errors (network, rate limits) only; fail immediately on logic/validation errors.
- **Dead man's switch**: for must-run jobs, ping a heartbeat URL (`healthchecks.io` style) on success. Missing heartbeat = alert. Exit-code alerting misses the worst failure mode: the job that never started.
- Notifications carry: job name, run timestamp, failing step, last 20 log lines, link to full logs. Alerts without context get ignored.

## Pipeline Design

- Each step independently testable and re-runnable; artifacts passed as files/env, not hidden globals.
- Fail fast by default; `continue-on-step-failure` only for pure-report steps.
- Gate side effects behind ALL validation steps passing.
- Keep total runtime bounded — every job has a timeout (`timeout 3600 cmd`), no exceptions.

## Failure Modes

| Symptom | Root cause | Fix |
|---|---|---|
| Job "works manually", fails under cron | Minimal PATH / different cwd / missing env | Absolute paths; set PATH in crontab; `cd` explicitly; dump env in debug mode |
| Two runs corrupted shared state | No locking, overlapping executions | `flock -n` guard; skip if held |
| Silent death, nobody notices for weeks | Only exit-code alerting; job never ran | Dead man's switch heartbeat + "cron sent mail" checked |
| Duplicate side effects (double emails) | Not idempotent; retried after timeout | Idempotency key from input state, not wall clock |
| Cron runs twice at DST boundary | Server-local timezone schedule | `CRON_TZ=UTC` or explicit tz-aware scheduler |
| Log file ate the disk | Verbose logging to unrotated files | Log to stdout, let collector rotate; cap with `logrotate` anyway |
| Job hangs forever, lock held | Upstream call without timeout | `timeout` wrapper on every network call; watchdog kills stuck runs |

## Verification

```bash
crontab -l | grep -v '^#'                       # confirm entries installed
flock -n /run/lock/test.lock true && echo "lock mechanism OK"
shellcheck your-job.sh                           # static analysis before scheduling
# Dry-run the exact cron environment (minimal PATH):
env -i PATH=/usr/local/bin:/usr/bin:/bin /bin/sh -c '/usr/local/bin/nightly-audit.sh --dry-run'
systemctl list-timers --all                      # if using systemd timers instead
grep CRON /var/log/syslog | tail                 # did cron actually fire? (Debian/Ubuntu)
```

Deep dives: `references/automation-recipes.md` — systemd timer units, GitHub Actions scheduled workflows, webhook receiver skeleton, file-watch loop, notification helpers.
