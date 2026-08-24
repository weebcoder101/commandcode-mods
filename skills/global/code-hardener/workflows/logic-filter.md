# Code Hardener logic filter — Iteration 1 grounding

Use this checklist on accumulated review output before allowing any implementation.

## Grounding checks

- Every referenced file must exist or be explicitly marked as new.
- Every referenced function/class/endpoint/test must exist or be explicitly marked new.
- Every referenced dataset/artifact must exist or be explicitly marked required.
- Every project claim must be grounded in repo files, Git history, tests, or current command output — never in memory or assumption.

Verify with commands, not recollection:

```bash
git diff HEAD --stat                 # what actually changed
git log --oneline -10                # recent state
grep -rn "<symbol>" src/ tests/      # does the referenced symbol exist
```

## Scope checks

- Patch is minimal; no broad rewrite unless explicitly required.
- No unrelated files edited.
- No generated caches committed.
- No secrets printed or committed.
- No hiding validation failures.

## Architecture checks

- Public interfaces preserved unless intentionally changed.
- Data contracts documented when touched.
- UI/API boundary stable.
- Failure modes actionable.
- Existing working features protected.
- Quant/modeling assumptions explicit where applicable.

## Validation checks

- Tests identified by exact command.
- Lint/build commands identified.
- Manual verification steps identified if UI/API work involved.
- Rollback risk documented.

## Decision labels

Classify each upstream recommendation:

- `ACCEPT`
- `ACCEPT_WITH_MODIFICATION`
- `REJECT_UNGROUNDED`
- `REJECT_TOO_BROAD`
- `REJECT_BREAKS_CONTRACT`
- `DEFER_NEEDS_HUMAN_CONFIRMATION`

## Output

Produce `.neuro/chains/latest/<RUN_ID>_hardener_iter_1.json` containing:

- Classification of every recommendation
- Rejected items with justification
- Accepted items with modification notes
- Grounding verification results (with the commands run)
- `upstream`: `"neuro"` when prior review output existed, else `"self-generated"`
