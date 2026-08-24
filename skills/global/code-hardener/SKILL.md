---
name: code-hardener
description: "Second-stage logic filter and architectural hardening — validates review recommendations against repository truth across progressive grounding, scope/contract, security/performance, and test-coverage iterations, then emits an implementation manifest that is the only plan execution may follow. Use after any neuro review usage or whenever code is about to be edited following architectural analysis; use for every non-trivial code modification. Triggers: hardening pass, implementation manifest, grounding check, pre-edit gate."
chains_with: [neuro, lint-fixer, automated-learning]
metadata:
  version: 2.0
---

# Code Hardener — Grounding Filter & Implementation Gate

## Purpose

Second stage of the hardening chain: consume review recommendations (from [neuro](../neuro/SKILL.md) or any prior analysis), filter every recommendation against repository truth across progressive iterations, and produce the single implementation manifest that execution may follow.

```
User prompt + repo context
→ neuro (review iterations)
→ code-hardener (5 iterations) ← this skill
→ implementation manifest
→ edit code
→ validation
→ lint-fixer
→ update repo docs
```

The hardening iterations ARE the value. The skill is self-contained: it runs on whatever review material exists — a full neuro chain, a single review document, or its own direct analysis when no upstream output exists.

## Activation

Activate automatically:

- After any `neuro` skill usage completes
- When `.neuro/chains/latest/*_hardener_iter_*.json` or `*_neuro_iter_*.json` artifacts exist for the current task
- When the user asks for code hardening / architectural improvement / applying NEURO recommendations
- Whenever production code is about to be edited after review

## Iteration Protocol (exactly 5)

Each iteration receives: original prompt · ALL available upstream review output · ALL prior hardener iterations (full content, growing context) · current repo state.

### Iteration 1 — Grounding Filter

Check EVERY file/function/dataset referenced by the upstream recommendations:

| Check | Method |
|-------|--------|
| Referenced files exist | `ls` / glob; mark genuinely new ones as NEW |
| Functions/classes/endpoints exist | grep the symbol; mark NEW otherwise |
| Advice matches current repo state | Compare against `git diff HEAD`, recent commits |
| Conflicts with project docs | Read the repo's own context doc if present |
| Would delete working behavior | Trace callers before accepting |
| Missing tests, hidden contract changes, security/secrets risks, perf regressions | Flag per category |

Classify each recommendation:

| Label | Meaning |
|-------|---------|
| `ACCEPT` | Verified against repo; proceed as stated |
| `ACCEPT_WITH_MODIFICATION` | Core idea valid; scope adjusted to repo reality |
| `REJECT_UNGROUNDED` | References nonexistent files/symbols |
| `REJECT_TOO_BROAD` | Rewrite where a patch suffices |
| `REJECT_BREAKS_CONTRACT` | Changes public API/schema/consumer expectations without plan |
| `DEFER_NEEDS_HUMAN_CONFIRMATION` | Ambiguous impact on live behavior/data |

Artifact: `<RUN_ID>_hardener_iter_1.json`

### Iteration 2 — Scope & Contract Audit

Patch minimality (no rewrite unless required) · public interface preservation · data-contract documentation · UI/API boundary stability · actionable failure modes · protection of working features · explicit quant/modeling assumptions where applicable.

Artifact: `<RUN_ID>_hardener_iter_2.json`

### Iteration 3 — Security & Performance Audit

Secret exposure/injection · unbounded loops and memory growth · thread safety/races · subprocess handling · input validation gaps · temp-file leaks · Big-O impact of each proposed change vs baseline.

Artifact: `<RUN_ID>_hardener_iter_3.json`

### Iteration 4 — Test & Validation Coverage

Missing tests for new paths · flaky-test identification · rollback completeness · benchmark strategy for perf changes · regression detection · manual verification steps for UI/API work.

Artifact: `<RUN_ID>_hardener_iter_4.json`

### Iteration 5 — Final Gate & Manifest

Consolidate everything into `<RUN_ID>_implementation_manifest.md` (+ `_hardener_iter_5.json`) containing:

1. Files explicitly ALLOWED to edit
2. Files explicitly FORBIDDEN to edit
3. Exact intended change per allowed file
4. Explicitly rejected changes + why
5. Required tests/lint/build commands (exact commands)
6. Rollback risks + strategy
7. Post-change verification steps
8. Repo-doc update requirements

All iteration artifacts go to `.neuro/chains/latest/`.

Detailed checklists: [workflows/logic-filter.md](workflows/logic-filter.md) · [workflows/two-pass-neuro-chain.md](workflows/two-pass-neuro-chain.md) · gate details: [workflows/implementation-gate.md](workflows/implementation-gate.md)

## Implementation Discipline

Once the manifest exists and matches the current task:

- Implement ONLY what the manifest approves
- Preserve existing behavior unless the manifest explicitly changes it
- Prefer small patches over rewrites
- Run validation after every change; fix failures at root cause
- Never claim tests pass unless they pass

## Gate Conditions

Editing is forbidden while the final manifest is missing, stale, empty, or unrelated to the current task. When running after a full neuro chain, also require the chain's synthesis artifact before starting iteration 1 — if it's absent, run the hardener's own grounded analysis first and note that in iter 1's JSON (`upstream: "self-generated"`).

After implementation and validation: run [lint-fixer](../lint-fixer/SKILL.md), then log via [automated-learning](../automated-learning/SKILL.md), then update the current repo's project-context doc with date/branch/task/files changed/validation results.
