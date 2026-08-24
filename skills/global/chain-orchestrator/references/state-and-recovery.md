# State and Recovery — Chain Orchestrator Deep Reference

Companion to `SKILL.md`. Load when a chain is wedged, deadlocked, or producing
artifacts you cannot trust.

## 1. State File Semantics

State lives one file per step (`<id>` contains exactly one word) plus a log
(`<id>.log`) per step. Treat the state directory as append-mostly:

| File | Written by | Meaning |
|---|---|---|
| `<id>` | runner | current status word: pending / in_progress / done / blocked / failed |
| `<id>.log` | step + verify | full stdout/stderr of the last attempt |
| `_summary.json` | runner, at end | machine-readable run record |

Invariants:
- A step is `in_progress` only while a process for it is alive. If the host died,
  stale `in_progress` files are the resume-time recovery queue.
- `done` is immutable within a run. Corrective work is a new step
  (`fix-<original-id>`), never a reopened status.
- Every non-done terminal state must have a matching entry in `_summary.json`
  `failures[]` with a failure signature from the table in SKILL.md Section 7.

## 2. Resume Playbook

```bash
cd <chain-dir>
grep -H . .state/* 2>/dev/null | sort          # 1. snapshot every status
for f in .state/*.log; do                       # 2. find where it stopped
  [ -s "$f" ] && echo "== $f" && tail -n 5 "$f"
done
```

Decision order:
1. Any `in_progress` left over? The previous run was killed mid-step. Inspect that
   log first; if the artifact for that step exists and verifies, mark done and
   continue, otherwise reset to pending and rerun.
2. Any `failed`? Read its log, classify with the Section 7 table, fix the cause,
   then reset only that step to pending. Never reset its completed ancestors.
3. Any `blocked`? Resolve the named blocker, then reset to pending. Record what
   resolved it in the log so the audit trail stays honest.
4. Rerun the runner. Done steps are skipped by design.

## 3. Deadlock Recognition

A pass that makes zero progress with steps still pending means an unsatisfiable
dependency set. Diagnose:

```bash
python3 - <<'PY'
import sys, pathlib
state = pathlib.Path(".state")
st = {p.name: p.read_text().strip() for p in state.iterdir() if not p.name.endswith(".log")}
pending = [k for k, v in st.items() if v == "pending"]
waiting = {}
for sid in pending:
    needs_file = pathlib.Path("steps") / sid / "needs"
    waiting[sid] = [n for n in needs_file.read_text().split() if st.get(n) != "done"] if needs_file.exists() else []
print("pending:", pending)
print("unmet needs:", waiting)
PY
```

- Unmet need names a failed/blocked step -> normal backlog; fix upstream first.
- Unmet need names a nonexistent step id -> typo in `needs`; correct the chain file.
- Cycle (A needs B, B needs A) -> reject the chain; cycles are invalid at parse time.

## 4. Edge Cases

| Case | Rule |
|---|---|
| Step produces multiple outputs | One primary artifact carries the done gate; others are secondary and unverified |
| Step legitimately writes nothing | Its `verify.sh` must assert the nothing (e.g. grep proves absence); empty proof counts as an artifact |
| Idempotency required | Steps must tolerate rerun: prefer write-to-temp + rename over in-place mutation |
| Clock skew across hosts | Timestamped run dirs may interleave; `_summary.json` is authoritative, not directory names |
| Very large logs | Truncate to head+tail when archiving, but keep the full log until the chain completes |
| Concurrent runs of the same chain | Forbidden. One active chain per workspace root; use distinct chain dirs otherwise |

## 5. Anti-Patterns

- Marking done on exit code alone — the validation gate exists because agents do this constantly.
- Retrying permission denials verbatim — the denial will repeat; change mechanism or stop.
- Blind whole-chain reruns after a single failure — resets destroy evidence and waste budget.
- Free-text statuses ("mostly done", "wip") — the state machine has four words.
- Silent scope growth mid-run — new work becomes a new step with declared needs.
