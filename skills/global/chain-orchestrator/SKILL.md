---
name: chain-orchestrator
description: "Skill-chain execution management for multi-step agent work: validates step dependencies, drives a pending/in_progress/done/blocked state machine, applies retry-with-backoff rules, and enforces a deterministic artifact naming convention so every run leaves auditable, resumable outputs. Use when executing three or more ordered steps, resuming an interrupted run, coordinating parallel sub-tasks that must rendezvous, or auditing which step failed and what to rerun. Trigger keywords: chain, orchestration, execution order, dependency validation, retry, backoff, resume, blocked, artifacts."
chains_with: [planning, exhaustive-crosscheck]
metadata:
  version: "2.0.0"
---

# Chain Orchestrator — Skill-Chain Execution Management

Executes ordered multi-step work as a state machine instead of free-form narration.
Every step carries exactly one status, every failure gets a classified disposition,
and every run leaves named artifacts that can be audited or resumed.

## 1. When to Use

| Situation | Use this skill? |
|---|---|
| 3+ ordered steps where later steps consume earlier outputs | Yes |
| Resuming a partially completed run after interruption | Yes |
| Parallel sub-tasks that must rendezvous before a final step | Yes |
| Work that must be auditable (what ran, what failed, what was produced) | Yes |
| Single-step edits, factual questions, pure lookups | No — just do the work |
| Independent steps with no shared outputs and no audit need | Optional |

## 2. State Machine

Four states per step. No others.

```
pending -----> in_progress -----> done
                  |    ^
                  v    |
                  |    +---- (unblocked)
                  v
               blocked -------> in_progress   (blocker removed)
                  |
                  v
               failed ------- > in_progress   (conditions changed; manual restart)
```

| Transition | Condition |
|---|---|
| pending -> in_progress | Every step in its `needs:` set is done |
| in_progress -> done | Exit 0 AND expected artifact exists AND artifact is non-empty |
| in_progress -> blocked | Missing input, unresolved dependency, permission denial, external wait |
| in_progress -> failed | Retry budget exhausted under the class rules (Section 5) |
| blocked -> in_progress | Blocker resolved; record what resolved it |
| failed -> in_progress | Only after conditions changed — never a blind rerun |
| done -> anything | Forbidden. Open a corrective step instead of reopening |

## 3. Chain File

Declare the chain once; execute mechanically. One active chain per workspace root.

```yaml
# .chain.yaml
name: migrate-auth-endpoints
artifacts_dir: artifacts/migrate-auth-endpoints/          # timestamped subdir added per run
steps:
  - id: inventory
    action: "grep current auth routes, write inventory.md"
    needs: []
  - id: baseline-tests
    action: "pytest tests/auth/ -q; save output as baseline"
    needs: [inventory]
  - id: patch
    action: "rewrite handlers onto new middleware"
    needs: [baseline-tests]
    retries: 2
  - id: verify
    action: "rerun suite; diff vs baseline; all green required"
    needs: [patch]
```

Rules:
- `id`: kebab-case, noun-or-verb-first (`inventory`, not `step-1`). Ids are unique.
- `needs`: step ids only. A cycle makes the chain invalid — reject at parse time,
  before any step runs.
- Every step writes exactly one primary artifact. No artifact, no done.

## 4. Execution Loop

Reference runner encoding Sections 2, 5, and 6. Each step is a directory
`steps/<id>/` containing `cmd.sh`, optional `verify.sh`, optional `retries`,
and a `needs` file listing prerequisite ids (one per line).

The complete runner lives at `scripts/chain-runner.sh` (executable). Invoke:

```bash
./scripts/chain-runner.sh <chain-dir>   # executes stages per .chain.yaml state machine
```

Read it before first use - it is the authoritative execution loop.

A step with no `needs` file starts immediately. If a pass makes no progress and
steps remain pending, their dependency set is unsatisfiable — stop and report
instead of looping.

## 5. Retry and Backoff Rules

Classify each step before running it; the class sets the policy.

| Step class | Retries | Backoff | On final failure |
|---|---|---|---|
| Read-only (search, read, list, stat) | 2 | 2s, 4s | failed; chain continues if nothing depends on it |
| Build / lint / static analysis | 2 | 5s, 20s | failed; dependents become blocked |
| Test suites | 1 rerun | 10s | persistent red is failed, never retried further |
| Network / API calls | 3 | 5s, 15s, 45s | blocked; log endpoint + response excerpt |
| Destructive writes (rm, DROP, force-push) | 0 | none | halt chain; human decision required |
| Permission-denied tool call | 0 | never repeat the call verbatim | try one alternative permitted mechanism; else blocked with the denial text |

Never retry when: the error is EPERM/EACCES, the input failed validation, or the
exit code means assertion failure (a red test is information, not a flake, until
proven otherwise by exactly one rerun). Retry budgets reset only when the
underlying condition changed: code edited, service restarted, credentials rotated.

## 6. Artifact Naming Convention

```
<artifacts_dir>/<chain-name>/<YYYYMMDD>-<HHMM>/<NN>-<step-id>.<ext>
```

| Artifact | Extension | Example |
|---|---|---|
| Step log (stdout + stderr) | `.log` | `01-inventory.log` |
| Machine-readable result | `.json` | `03-patch.result.json` |
| Human-readable deliverable | `.md` | `04-report.md` |
| Applied diff | `.patch` | `03-patch.patch` |
| Run summary (written last) | `_summary.json` | `migrate-auth-endpoints/20260612-0930/_summary.json` |

- Two-digit zero-padded ordinal keeps sort order equal to execution order.
- Never overwrite a previous run's directory; each run gets a fresh timestamp.
- `_summary.json` schema:
  `{"chain": str, "started": iso, "finished": iso, "steps": {"<id>": {"status": str, "attempts": int, "artifact": path}}, "failures": [{"id": str, "class": str, "signature": str}]}`

## 7. Failure Handling Table

| Failure signature | Classification | Action | Effect on chain |
|---|---|---|---|
| Non-zero exit, log shows syntax/compile error | code defect | fix, then one retry | dependents blocked meanwhile |
| Suite red that was green before | suspected flake | one rerun after 10s; still red = failed | verify step blocks ship |
| Tool-permission denial | environment limit | no verbatim retry; one alternative mechanism, else blocked | step blocked; record exact denial text |
| Timeout | resource bound | double the timeout, one retry | still slow = blocked |
| Missing input file / empty search result | upstream gap | blocked, naming the missing artifact | dependents stay pending |
| HTTP 5xx / rate limit | transient | class backoff schedule | exhausted = blocked |
| Exit 0 but empty/absent artifact | invalid result | treat as failure — exit code alone proves nothing | step fails validation gate |

Validation gate (restated because it is the one rule agents break most):
done requires exit 0 AND artifact exists AND artifact is non-empty.

## 8. Parallelism

- Steps with disjoint `needs` sets may run concurrently, provided they write
  distinct artifact paths. Shared mutable paths forbid concurrency.
- Rendezvous: a step with multiple `needs` starts only when all are done.
  Partial completion waits — never start on a subset.
- Maximum useful fan-out is the number of leaf steps with no shared outputs;
  adding workers beyond that only interleaves logs.

## 9. Resume and Audit

```bash
# Where is the chain? (from the chain dir)
grep -H . .state/* 2>/dev/null | sort        # state of every step
tail -n 50 .state/<step-id>.log              # why did this one fail
bash chain-runner.sh .                       # resume: done steps are skipped

# Is the chain really complete?
python3 - <<'PY'
import json, sys
s = json.load(open("_summary.json"))
bad = {k: v["status"] for k, v in s["steps"].items() if v["status"] != "done"}
print("failures:", s["failures"]); print("non-done steps:", bad or "none")
sys.exit(1 if bad or s["failures"] else 0)
PY
```

Completion audit before declaring victory: every step done; `_summary.json`
present with empty `failures`; every listed artifact opens and is non-empty;
no step was marked done in a prior run whose inputs changed afterwards.

Depth on recovery playbooks, deadlocks, and edge cases:
[references/state-and-recovery.md](references/state-and-recovery.md)
