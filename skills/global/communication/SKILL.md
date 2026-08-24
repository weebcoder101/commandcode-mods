---
name: communication
description: "Concrete message formats for technical communication: status updates, handover docs, incident reports, and PR descriptions with fill-in templates. Use when writing a progress update, handing work to another agent or engineer, reporting an outage or bug, opening a pull request, or explaining a technical decision to any audience. Trigger keywords: status update, handover, incident report, PR description, executive summary, explain decision."
chains_with: [automated-learning, planning]
metadata:
  version: "2.0.0"
---

# Communication — Templates Over Prose

## Rules (all formats)

1. **Lead with the outcome.** First line = what happened / what you need. Context after.
2. **Tables over prose.** If comparing 2+ things, it is a table.
3. **Commands over descriptions.** Show the exact command, not "run the tests".
4. **One message = one purpose.** Never mix a status update with a request.
5. **No filler.** Delete: "just checking in", "as per my last message", "hope this helps".

## Format Selector

| Situation | Template | First line pattern |
|---|---|---|
| Mid-task check-in | Status Update | `[DONE/BLOCKED/IN-PROGRESS] <thing>` |
| Work moves to someone else | Handover Doc | `HANDOVER — <goal> — <state>` |
| Something broke | Incident Report | `[SEV<n>] <system> down/degraded` |
| Code ready for review | PR Description | `<type>(<scope>): <imperative summary>` |
| Decision needs sign-off | Decision Memo | `DECISION NEEDED: <choice in one line>` |

## Status Update

```markdown
[DONE] Kaggle fleet error-bars run — all regimes beat paper baseline
- Numbers: low 0.915±0.004 | int 0.940±0.007 | high 0.951±0.004 (15 runs)
- Artifacts: results_partA_1550_errorbars/
- Next: fold into paper §5.2
```

Rules: ≤6 bullets. Numbers with units/error bars. Blocker gets its own line with the exact
unblock command. Never bury the state word.

## Handover Doc

```markdown
# HANDOVER — <goal> — <state: blocked|partial|done>
## CRITICAL CONTEXT (read first)
<what the next agent MUST know before touching anything — 3 lines max>
## TASKS
1. <task> — exact steps:
   <copy-paste commands, in order>
2. ...
## VERIFICATION LOOP
- <command> → expect <exact output>
## DO NOT
- <tempting-but-wrong actions>
## RESUME
<how to hand back / restart the original workflow>
```

Rules: self-contained — the reader has ZERO of your context. Every claim carries its grep/command.
Test your doc mentally: could you execute it cold?

## Incident Report

```markdown
[SEV2] api-gateway 5xx spike — mitigated, monitoring
- Impact: ~12% of requests failed 14:03–14:19 UTC (~1.8k requests)
- Root cause: cert rotation raced connection pool refresh
- Fix: pool restart (deploy 41af2c9); permanent fix tracked #5521
- Timeline: detect 14:05 → page 14:06 → mitigate 14:19
- Action items: add rotation integration test (#5522), alert on 5xx>1% for 5m (#5523)
```

Severity: SEV1 outage/data-loss · SEV2 degraded+workaround · SEV3 minor/no user impact.
Never speculate root cause in the first message — "cause under investigation" is honest.

## PR Description

```markdown
## What
<one sentence — behavior change, not implementation tour>
## Why
<link/issue + one sentence motivation>
## Verification
- `pytest tests/test_x.py -q` → 14 passed
- manual: <step>
## Risk & rollback
<what could break; revert = `git revert <sha>`>
```

Keep diffs reviewable: <400 lines or say why not. Response-to-review: quote → answer → commit hash.

## Decision Memo

```markdown
DECISION NEEDED: Postgres vs ClickHouse for events
Context: 50M events/mo, p95 read <200ms required
Options table: | | postgres | clickhouse |
  write throughput | 5k/s | 80k/s |
  ops burden | known | new |
Recommendation: X because <constraint that dominates>
Reversible? yes — switch cost ≈ <effort>. Decide by <date>.
```

## Anti-Patterns

| Tell | Fix |
|---|---|
| "ASAP" / "urgent" with no deadline | State the actual deadline and consequence |
| Wall of text | Split into template above |
| Apologizing for normal delays | State new ETA only |
| Explaining what went fine in incidents | Impact → cause → fix → actions, stop |
