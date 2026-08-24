---
name: lint-fixer
description: "Mandatory post-implementation lint and type-check loop, language-aware. Python: ruff check --fix, ruff format, mypy --strict. TypeScript: tsc --noEmit, biome/eslint --fix. Runs after ANY change that modifies source files; iterates fix→re-check until clean or blocked, and never claims green that isn't green. Triggers: after implementation, before commit, lint errors, type errors, make it pass strict."
chains_with: [code-hardener, automated-learning]
metadata:
  version: 2.0
---

# Lint Fix — Language-Aware Post-Implementation Pipeline

## Purpose

Run MANDATORILY after any implementation that modifies source files. Ensures:
1. All type errors resolved (strict mode)
2. All lint violations fixed or explicitly waived
3. No new lint/type issues introduced
4. Code passes the project's configured quality gates

## Step 0 — Detect the Language

| Signal | Verdict |
|--------|---------|
| `pyproject.toml` / `setup.py` / `*.py` in diff | Python pipeline |
| `tsconfig.json` / `package.json` / `*.ts`/`*.tsx` in diff | TypeScript pipeline |
| Both | Run BOTH pipelines on their respective files |
| Neither | Fall back to whatever linter config exists at repo root |

## Loop Structure (max 5 loops)

Each loop = run checks → categorize failures → apply fixes → re-run. Stop when clean or when remaining items are non-auto-fixable.

### Python Pipeline

```bash
# Loop 1: lint + autofix
ruff check --fix src/ tests/
ruff format src/ tests/

# Loop 2: types
mypy --strict src/

# Loop 3: import order + remaining
ruff check --fix --select I src/ tests/
```

Fix rules by error family:

| Error family | Fix |
|---|---|
| Unused imports/variables (`F401`, `F841`) | Remove; keep re-exports via `__all__` |
| Import order (`I001`) | `ruff check --select I --fix` sorts automatically |
| Missing type annotations (mypy-strict) | Annotate public functions first, then private; use `from __future__ import annotations` |
| Optional without null check | Narrow with `if x is None: raise` or `assert_never` exhaustiveness |
| `Any` propagation | Replace with concrete type or `typing.TypeVar`; never silence with `# type: ignore` without a reason comment |
| NDArray/DataFrame value types | Annotate as `np.ndarray[tuple[int, int], np.dtype[np.float64]]` style; for pandas prefer explicit dtype access over `.values` |
| Unformatted code | `ruff format` — never hand-format |

### TypeScript Pipeline

```bash
# Loop 1: types
npx tsc --noEmit

# Loop 2: lint + autofix
npx biome check --fix src/        # or: npx eslint --fix src/

# Loop 3: unused exports
npx ts-prune -p tsconfig.json     # remove or underscore-prefix dead exports
```

Fix rules by error family:

| Error family | Fix |
|---|---|
| Missing properties / wrong arg types | Fix the call site to match the declared contract — do not loosen the type |
| `any` propagation | Replace with `unknown` + type guard narrowing |
| Unused vars/imports | Remove; prefix intentionally-unused params with `_` |
| Promise without await/catch | Add `await` or explicit `.catch`; unhandled rejection is an error |
| Circular imports surfaced by tsc | Break via dependency inversion (interface module) |

## Complex Pattern Detection (Loop 4)

Scan for patterns that pass basic lint but break later:

| Language | Scan for |
|---|---|
| Python | mutable default args, bare `except:`, `pd.DataFrame.values` without dtype intent, numpy bool_ vs python bool mixing, list comprehensions building numpy arrays element-wise |
| TS | circular Layer/service dependencies, missing scope for forked effects, decode-without-error-boundary, `Eq` without proper narrowing |

## Loop 5 — Final Verification Gate

Re-run the FULL check suite from a cold start and require exit 0:

```bash
# Python
ruff check src/ tests/ && ruff format --check src/ tests/ && mypy --strict src/

# TypeScript
npx tsc --noEmit && npx biome check src/
```

If a reviewer harness (e.g. neuro) is available, route the complete diff through it for regression sign-off; if it rejects, iterate back to Loop 1 with its feedback. If unavailable, the cold-start exit-0 gate above is sufficient sign-off.

## Exit Criteria

- [ ] Full check suite exits 0 from cold start
- [ ] No new warnings introduced vs pre-change baseline
- [ ] Every suppression (`# type: ignore`, `eslint-disable`) has a justification comment
- [ ] Remaining unfixed items are listed explicitly with reasons — never silently dropped

## Failure Modes

| Failure | Action |
|---------|--------|
| Linter not installed | Install per repo convention (`pip install ruff mypy` / repo's package manager); report what you installed |
| Pre-existing errors outside your diff | Do NOT fix unrelated files; note count + file list in output, fix only your diff's errors |
| Auto-fix makes tests fail | Revert that specific autofix, fix manually at root cause |
| Cannot reach clean after 5 loops | Report exact remaining errors + why each resists autofix; do not claim success |

## Effect-TS Note

Effect-TS-specific error families and fix patterns live in [references/effect-patterns.md](references/effect-patterns.md) — consult it only when the repo uses Effect.
