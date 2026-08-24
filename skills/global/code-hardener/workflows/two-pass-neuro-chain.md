# Full hardening chain — NEURO review + 5 Hardener iterations + Final Review

## Required sequence

1. Inspect current repo state: project context doc (if any), `git status --short`, branch.
2. Gather relevant files fully read.
3. Generate unique run ID: `RUN_ID=$(date +%s)`; write prompt to `.neuro/chains/latest/<RUN_ID>_user_prompt.md`.

### Phase 1: NEURO review iterations (default 10)

Execute the neuro skill protocol (see `../neuro/workflows/neuro-review-protocol.md`). Each iteration N includes full output of iterations 1..N-1.

Save each to `.neuro/chains/latest/<RUN_ID>_neuro_iter_<N>.json`, then produce `<RUN_ID>_neuro_synthesis.json`.

If NEURO is unavailable and the task is non-trivial/architectural: stop and report the blocker. Do not fake output. If trivial: classify trivial, proceed with normal validation only.

### Phase 2: Code-Hardener 5 iterations

| Step | Focus | Artifact |
|------|-------|----------|
| 1 | Grounding filter (consumes ALL neuro outputs) | `<RUN_ID>_hardener_iter_1.json` |
| 2 | Scope & contract audit (+ iter 1) | `<RUN_ID>_hardener_iter_2.json` |
| 3 | Security & performance audit (+ iters 1-2) | `<RUN_ID>_hardener_iter_3.json` |
| 4 | Test & validation coverage (+ iters 1-3) | `<RUN_ID>_hardener_iter_4.json` |
| 5 | Final gate & manifest (+ iters 1-4) | `<RUN_ID>_hardener_iter_5.json` + `<RUN_ID>_implementation_manifest.md` |

### Phase 3: Final Review Gate

Produce the final review consuming ALL accumulated outputs:
`.neuro/chains/latest/<RUN_ID>_final_review.md`

It must include:
- Consolidated change plan
- ALLOW/DENY file list
- Rollback strategy
- Explicit approval statement (`Implementation allowed: true`)

Only then may production source be edited.

## Blocking conditions

Stop if:

- NEURO API key/base URL is missing AND the task is architectural.
- Live NEURO cannot be reached for a risky task.
- Cache is used when live transport is required.
- Any iteration output is empty.
- The final review or manifest cannot be produced.
- Fewer than 5 hardener iterations completed (when running the full protocol).
- Fewer than 4 review iterations completed (when running the default neuro count of 10).

## Non-bypass rule

Do not replace the chain with your own reasoning. You may reason about how to execute the chain, but may not implement non-trivial source-code changes until all chain outputs exist and the manifest matches the current task.

## Required output files

```text
.neuro/chains/latest/<RUN_ID>_user_prompt.md
.neuro/chains/latest/<RUN_ID>_neuro_iter_<1..N>.json   (N defaults to 10)
.neuro/chains/latest/<RUN_ID>_neuro_synthesis.json
.neuro/chains/latest/<RUN_ID>_hardener_iter_1..5.json
.neuro/chains/latest/<RUN_ID>_implementation_manifest.md
.neuro/chains/latest/<RUN_ID>_final_review.md
```
