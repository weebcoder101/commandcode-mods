# Python Tooling Reference

## pyproject.toml — canonical config

```toml
[project]
name = "your-package"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = [
    "numpy>=2.0",
    "pydantic>=2.7",
]

[dependency-groups]
dev = [
    "pytest>=8.2",
    "pytest-cov>=5.0",
    "pytest-benchmark>=4.0",
    "mypy>=1.10",
    "ruff>=0.5",
]

[tool.ruff]
line-length = 100
target-version = "py312"
src = ["src", "tests"]

[tool.ruff.lint]
select = [
    "E", "W",       # pycodestyle
    "F",            # pyflakes
    "I",            # isort
    "B",            # bugbear
    "UP",           # pyupgrade
    "SIM",          # simplify
    "RUF",          # ruff-specific
    "T20",          # ban print in src/ (use logging)
]
ignore = ["E501"]   # formatter owns line length

[tool.ruff.lint.per-file-ignores]
"tests/**" = ["S101"]  # asserts allowed in tests
"scripts/**" = ["T20"]

[tool.mypy]
python_version = "3.12"
strict = true
files = ["src"]
warn_unreachable = true
pretty = true

[[tool.mypy.overrides]]
module = "untyped_third_party.*"
ignore_missing_imports = true

[tool.pytest.ini_options]
testpaths = ["tests"]
addopts = "-ra --strict-markers --strict-config"
markers = [
    "integration: requires network or external service",
    "slow: >5s runtime, run explicitly",
]

[tool.coverage.run]
branch = true
source = ["src"]

[tool.coverage.report]
fail_under = 85
exclude_lines = ["pragma: no cover", "if TYPE_CHECKING:", "raise NotImplementedError"]
```

## Commands

```bash
uv sync --group dev                 # env from lockfile
ruff check . --fix && ruff format . # lint then format (this order)
mypy src/ --strict                  # types
pytest -m "not integration and not slow" -x -q   # fast loop
pytest --benchmark-only             # perf suite separately
```

## Strict-mypy adoption on an untyped codebase

| Phase | Setting | Rationale |
|-------|---------|-----------|
| 1 | `disallow_untyped_defs` on new code dirs only | stop the bleeding |
| 2 | `disallow_any_generics`, `check_untyped_defs` everywhere | cheap wins |
| 3 | `no_implicit_optional`, `warn_redundant_casts` | hygiene |
| 4 | `strict = true` per-package via overrides | finish |

Never flip strict globally overnight — thousands of errors, nobody fixes them.

## pre-commit

```yaml
repos:
  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.5.0
    hooks:
      - id: ruff
        args: [--fix]
      - id: ruff-format
  - repo: local
    hooks:
      - id: mypy
        entry: mypy src/ --strict
        language: system
        pass_filenames: false
        types: [python]
      - id: pytest-fast
        entry: pytest -m "not integration and not slow" -x -q
        language: system
        pass_filenames: false
        stages: [pre-push]
```

## CI gate shape

```yaml
- run: uv python install 3.12 && uv sync --group dev
- run: ruff check . && ruff format --check .
- run: mypy src/ --strict
- run: pytest -q --cov=src --cov-branch --cov-fail-under=85
```

All four steps required; a PR missing any one does not merge.
