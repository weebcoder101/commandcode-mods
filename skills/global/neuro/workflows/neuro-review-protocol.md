# NEURO review protocol — progressive iteration chain

## Required sequence

1. Inspect current repo state:
   - `pwd`
   - `git status --short`
   - `git branch --show-current`
2. Identify target files.
3. Read each target file fully if reasonably sized.
4. Read neighboring contracts:
   - tests
   - API clients
   - data schemas
   - docs
   - pipeline scripts
5. Generate a unique run ID: `RUN_ID=$(date +%s)`
6. Write original user prompt to `.neuro/chains/latest/${RUN_ID}_user_prompt.md`
7. Execute the iteration chain (default 10 iterations; see below).
8. Save all iteration outputs under `.neuro/chains/latest/`.
9. Produce synthesis artifact.
10. Hand ALL outputs to `code-hardener`.

## Iteration protocol

Each iteration MUST follow this exact sequence:

### Step A: Build cumulative prompt
Concatenate:
1. Original user prompt
2. Full JSON content of ALL previous iteration outputs (iter 1 through iter N-1) — full content, never summaries
3. Any new files discovered since last iteration
4. Explicit instruction: "Go deeper. Find more. Add new innovations. The prompt grows larger each round."

### Step B: Call NEURO
Call live NEURO through the harness (`scripts/neuro_harness.py` or `scripts/neuro_chain.py`) with the cumulative prompt.

### Step C: Save output
Save response to `.neuro/chains/latest/${RUN_ID}_neuro_iter_<N>.json`

### Step D: Verify
Ensure the output is non-empty, well-formed JSON, and contains new insights beyond previous iterations. If an iteration fails twice, synthesize from completed iterations and note the gap in the synthesis artifact.

## Request contents

**Iteration 1 must include:**
- User's exact prompt
- Current task classification
- Project context (from the current repo's own docs)
- Git branch and status
- Target files with full contents
- Relevant neighboring files
- Expected validation commands
- Known blockers
- Explicit "do not break" constraints

**Iterations 2+ add:**
- Full content of ALL prior iteration JSON outputs
- Instruction to go deeper and add new innovations

## NEURO must answer (each iteration)

Ask for these keys:

- `verdict`
- `risk_level`
- `summary`
- `must_fix`
- `should_fix`
- `do_not_touch`
- `implementation_plan`
- `tests_required`
- `edge_cases`
- `architecture_notes`
- `regression_risks`
- `new_innovations` (iterations 3+)

## Non-bypass rule

Never implement from any single iteration output. All iterations must complete before handoff to code-hardener.

## Cache policy

For risky/non-trivial code work, prefer live transport and cache bypass.

If cache is used, the artifact must clearly say it is cached.

If `--force-live` is used, cache is forbidden.

## Secret policy

Never put API keys into:

- source code
- any `*.md` doc
- logs
- committed files

Use environment variables only (`.env.neuro` / `.env.secret`, chmod 600, never committed).

## Required output files

After N iterations (N defaults to 10):

```text
.neuro/chains/latest/<RUN_ID>_user_prompt.md
.neuro/chains/latest/<RUN_ID>_neuro_iter_1.json
...
.neuro/chains/latest/<RUN_ID>_neuro_iter_<N>.json
.neuro/chains/latest/<RUN_ID>_neuro_synthesis.json
```

The synthesis consolidates all iterations into a priority-ranked action plan with impact/effort ordering.
