---
name: token-predictor
description: "Estimate whether a task fits the context budget before starting, and run a pre-ship checklist with deduped, signal-driven questions. Use when a task looks large ('refactor the whole', 'migrate all files', 'audit'), when context nears its limit and you must decide compact-now vs finish-first, or before declaring work done. Trigger words: token estimate, context window, fits in context, ship checklist, ready to ship."
chains_with:
  - testing
  - context-compactor
metadata:
  version: 2.0.0
---

# Token Predictor — Context Budget + Ship Gate

Two jobs: (1) predict if a task fits the remaining context window; (2) block shipping until
the checklist passes. Run the budget check BEFORE reading files, not after.

## Part 1 — Context Budget Estimation

### Conversion rules

| Measure | Rule |
|---------|------|
| Chars → tokens | tokens ≈ chars ÷ 4 (English/code); ÷ 3 for dense JSON/minified/log lines |
| File cost | `wc -c` per file → tokens; add ~60 tokens/file overhead for framing |
| Tool output | cap reads up front (`limit`/`offset`); assume full output counts against budget |
| Conversation | prior turns count too; only ~remaining is spendable |

### Per-section budget (of usable window)

| Section | Share of window | Notes |
|---------|----------------|-------|
| Task definition + plan | 5% | fixed cost, pay it first |
| Code being edited (full files) | 40% | read with offset/limit, never whole trees |
| Search/grep results | 10% | prefer `files_with_matches`, then targeted reads |
| Command/build/test output | 15% | pipe to file; grep the log instead of re-running |
| Scratch/intermediate data | 10% | keep out of context; write to scratchpad |
| Safety margin (response + tools) | 20% | never spend below this line |

### Decision rule

```
estimate = Σ(file tokens) + Σ(expected tool outputs) + response_reserve(≥2k)
if estimate ≤ 0.7 × remaining_window → proceed directly
elif estimate ≤ 1.0 × remaining      → proceed in phases; compact between phases
else                                  → compact FIRST (see table), then re-estimate
```

Compact when ANY of these fires:
- remaining < 25% of window and >50% of the task remains
- a single file needed whole exceeds 15% of the window → read it in slices
- tool output already dumped > 10% and more commands are queued

Compaction order (cheapest value loss first): drop old tool outputs → collapse
already-applied diffs → summarize completed subtasks to one line each → keep only
current file slices verbatim.

## Part 2 — Pre-Ship Checklist

Generate questions from task signals, not a fixed list:

| Signal detected in task/diff | Ask |
|------------------------------|-----|
| touches auth/session/secret handling | Tokens validated+expired? Credentials ever logged? |
| writes DB schema/migration | Backward-compatible? Rollback path tested? |
| adds/changes API endpoint | Schema documented? Errors leak internals? Idempotent on retry? |
| touches tests | Failure paths covered, not just happy paths? Flaky tests quarantined? |
| deploys/releases | Secrets injected at deploy time? Health check meaningful? Rollback documented? |
| concurrency/shared state | Races guarded? Cancellation cleans up? Timeouts on async ops? |
| error handling changed | Network-down path tested? Recoverable vs fatal distinguished? |

Rules: one question per signal, max 5; skip signals absent from this change;
every NO must produce either a fix or an explicit accepted-risk note before ship.
Dedup across sessions via SHA-256 of the question text (log at `evolution/shipping_questions_log.jsonl`).

## Verification

```bash
# Budget: tokens for the files you plan to touch
wc -c file1.ts file2.ts | awk '{s+=$1} END {print s/4 " tokens"}'

# Checklist generator (deduped, signal-driven)
python3 ~/.commandcode/skills/token-predictor/scripts/predict.py \
  --prompt "<task description>" --project-root . --count 5 --json
```

Ship gate: budget decision recorded + every checklist item YES or risk-accepted. Otherwise keep working.
