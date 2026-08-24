---
name: neuro
description: "External architectural review harness for non-trivial work — routes code changes through a multi-iteration progressive review chain before any edit. Use for new modules, architectural changes, cross-file refactors, API or data-contract changes, performance- or security-sensitive code, bug fixes affecting existing behavior, PR/code review, or any task where triviality is uncertain. Skip only for typos, formatting-only changes, one-line lint fixes, comment cleanup, unused-import removal."
chains_with: [code-hardener, lint-fixer, automated-learning]
metadata:
  version: 2.0
---

# NEURO — Progressive Architectural Review

## Purpose

Route non-trivial engineering work through an external reviewer model BEFORE editing code. The reviewer provides first-pass architectural critique, risk analysis, minimal-patch strategy, edge cases, and validation guidance across progressive iterations that deepen each round.

NEURO is advisory. The current repo, its tests, and user instructions remain authoritative. Never fake NEURO output; never silently substitute stale cache for live review.

## Activation

| Change type | Use? |
|---|---|
| New module, cross-file refactor, API/data-contract change | YES |
| Performance-sensitive or security-sensitive code | YES |
| Bug fix that could alter existing behavior | YES |
| Code/PR review, architectural decision | YES |
| Typo, formatting, one-line lint fix, comment cleanup | NO |

If unsure → use it.

## Iteration Protocol (default 10)

Unless the user overrides the count, run **10 iterations**. The value comes from the progressive accumulation itself: each iteration receives the original prompt plus the FULL output of all prior iterations (never summaries), plus an explicit instruction to go deeper. The prompt grows every round.

| # | Focus | Looks for |
|---|-------|-----------|
| 1 | Direct analysis | Context, target files, immediate risks |
| 2 | Deepened analysis | Missed risks, hidden dependencies |
| 3 | Innovation | Approaches not yet considered, alternative architectures |
| 4 | Cross-reference | Tests, neighboring files, contracts, docs |
| 5 | Edge-case hunt | NaN/empty input, races, timeouts, memory pressure |
| 6 | Performance | Big-O, bottlenecks, allocation hot spots |
| 7 | Security & integrity | Injection, secrets, resource exhaustion, thread safety |
| 8 | Backward compat | Contract/schema drift, consumer impact, migration |
| 9 | Testability | Missing tests, flaky tests, rollback plan |
| 10 | Final synthesis | Consolidated, priority-ranked action plan |

Minimum viable run when latency-constrained: iterations 1, 5, 7, 10 (analysis + edges + security + synthesis). Never drop below 4.

## Inputs to Gather First

Original prompt · current branch + `git status --short` · full contents of target files · neighboring contracts (tests, APIs, schemas) · intended change scope · known constraints · failure modes to avoid.

## Artifacts

Write each iteration to `.neuro/chains/latest/<RUN_ID>_neuro_iter_<N>.json`, then `<RUN_ID>_neuro_synthesis.json`. Generate `RUN_ID=$(date +%s)` at start; write the raw prompt to `<RUN_ID>_user_prompt.md`.

Each iteration's JSON must contain: updated problem summary, cumulative affected-files list, refined minimal patch strategy, expanded risk list, newly discovered edge cases, contract/compat risks, tests to run, changes to avoid, confidence level, open questions — and `new_innovations` from iteration 3 onward.

Full protocol details: [workflows/neuro-review-protocol.md](workflows/neuro-review-protocol.md)

## Harness

```bash
export NEURO_API_KEY=<key>            # env var only — never in files
export NEURO_API_BASE_URL=<your OpenAI-compatible endpoint>   # any /v1 root

# Single review call
python3 ~/.commandcode/skills/neuro/scripts/neuro_harness.py \
    --task "<description>" \
    --file <target.py> --file <other.ts> \
    --scan-type full_audit --phase pre_patch

# Full 10-iteration chain (writes artifacts to .neuro/chains/latest/)
python3 ~/.commandcode/skills/neuro/scripts/neuro_chain.py \
    --task "<description>" --file <target.py>
```

Scan types: `security` · `bug_hunt` · `full_audit` · `test_gap`. Model via `NEURO_MODEL` (no default — must be set to a real id, e.g. a tier-3 catalog model). Config reference: [CONTEXT.md](CONTEXT.md).

## Handoff

After the final iteration: do NOT edit source yet. Activate [code-hardener](../code-hardener/SKILL.md) and pass ALL iteration outputs into it for grounding against repo truth. After hardening, run [lint-fixer](../lint-fixer/SKILL.md) post-implementation, then log the run via [automated-learning](../automated-learning/SKILL.md). No production source file may be edited until the hardener's implementation manifest exists.

## Failure Behavior

| Condition | Action |
|---|---|
| No API key / unreachable | Do NOT fake output. Risky task → stop and report blocker. Trivial task → reclassify as trivial, proceed with normal validation. |
| Truncated response (>~50KB cap) | Extract structured JSON from partial response; key findings precede truncation |
| One iteration fails mid-chain | Retry once; if still failing, synthesize from completed iterations and note the gap in the synthesis artifact |
