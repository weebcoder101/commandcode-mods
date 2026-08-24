# Environment Drift - "Works On My Machine"

Same code, different result = hidden state. Diff systematically, top to bottom; stop at the first meaningful delta and test whether it is the cause.

## Diff ladder (cheapest first)

```bash
# 1. Runtime
python --version && which python          # different interpreter? venv vs system?
# 2. Dependencies
pip freeze | sort > /tmp/here.txt         # repeat there; diff the files
diff /tmp/here.txt /tmp/there.txt
# 3. Environment variables
env | sort > /tmp/env.here                # diff; watch PATH, TZ, LANG, LC_ALL,
diff /tmp/env.here /tmp/env.there         # DATABASE_URL, feature flags, PYTHONHASHSEED
# 4. Config files
diff config.yaml config.yaml.bak
# 5. Data shape
sqlite3 app.db ".schema"                  # or your migration check tool
# 6. Platform
uname -a; echo $TZ; locale                # path separators, line endings, case sensitivity
```

## Classic culprits

| Delta | Typical symptom | Fix |
|-------|-----------------|-----|
| `PYTHONHASHSEED` unset | Set/dict iteration order differs between runs -> flaky output order | Sort before comparing/iterating for output; set seed for repro |
| Locale/LC_ALL | Date parsing, sorting, number formats differ | Pin locale in app bootstrap; parse with explicit format |
| Timezone | Off-by-hours timestamps, date-boundary bugs | Store UTC; convert at edges; freeze time in tests |
| Dependency minor version drift | Behavior change in transitive dep | Lockfile (`uv.lock`/`requirements.txt` with hashes); pin in CI |
| OS path/case | Tests pass Linux, fail macOS/Windows | `pathlib` everywhere; never hardcode separators |
| Stale local cache/db | New code meets old data | Reset local state; migrations up to date |

## Reproduce-the-environment recipe

When CI fails but local passes, rebuild local to match CI before touching code:

```bash
docker run --rm -it -e TZ=UTC -e LC_ALL=C.UTF-8 -v "$PWD":/app -w /app python:3.12 bash
pip install -e ".[dev]" && pytest -x -q     # now failing locally too? Real bug found.
```

Still green locally while CI red: read the CI log for setup steps you skipped (services, env vars, migration runs) - the delta is in the log, not the code.
