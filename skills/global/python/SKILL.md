---
name: python
description: "Python 3.12+ engineering standards: strict typing, ruff/mypy/pytest quality gates, project layout, and copy-paste patterns. Use when writing or reviewing any Python code, configuring pyproject.toml, fixing mypy or ruff errors, structuring src and tests, or choosing between typing constructs."
chains_with:
  - lint-fixer
  - testing
  - code-hardener
metadata:
  version: "2.0"
---

# Python Engineering Standards

## Quality Gate (all five must pass before commit)

```bash
ruff check . --fix                 # lint + auto-fix import order
ruff format .                      # canonical formatting
mypy src/ --strict                 # zero errors, zero suppressions
pytest -x -q                       # fail-fast test run
pytest --cov=src --cov-branch --cov-fail-under=85
```

No `# type: ignore` without a comment linking the upstream issue. No bare `except:`. No `Any` where a concrete type exists — if truly dynamic use `object` plus `isinstance` narrowing.

## Modern Typing (Python 3.12+)

| Legacy | Required | Note |
|--------|----------|------|
| `Optional[str]` | `str \| None` | PEP 604 |
| `Union[int, str]` | `int \| str` | PEP 604 |
| `List[float]` | `list[float]` | builtin generics |
| `Dict[str, int]` | `dict[str, int]` | |
| `Callable[[int], str]` | from `collections.abc`, never `typing` | |
| `Tuple[int, ...]` | `tuple[int, ...]` | |
| `Type[T]` | `type[T]` | |

Decision rules:
- Duck-typed parameter → `typing.Protocol` (structural), not ABC inheritance.
- Heterogeneous fixed-length return → `tuple[A, B]`; variable-length variants → a frozen `@dataclass`.
- JSON-shaped dicts crossing module boundaries → `TypedDict` or pydantic model, never `dict[str, Any]`.
- Numeric arrays → `numpy.typing.NDArray[np.float64]`, never bare `np.ndarray`.

```python
from collections.abc import Iterator
from typing import Protocol

class SupportsClose(Protocol):
    def close(self) -> None: ...

def rows(conn: SupportsClose) -> Iterator[tuple[str, float]]:
    """Yield (key, value) pairs; caller owns closing."""
    try:
        yield ("a", 1.0)
    finally:
        conn.close()
```

## Imports

Order (enforced by `ruff check --select I --fix`):
1. Standard library — `pathlib`, `json`, `logging`
2. Third-party — `numpy`, `pandas`, `pydantic`
3. First-party — `yourpackage.*`; absolute imports only across packages
4. Local — same-module relative

Alphabetical within each group.

## Naming

| Element | Style | Example |
|---------|-------|---------|
| Class | PascalCase | `RetryPolicy` |
| Function / method | snake_case, verb-first | `load_frames()` |
| Variable | snake_case | `frame_count` |
| Constant | UPPER_SNAKE, module-level | `MAX_RETRIES = 5` |
| Private | leading `_` | `_merge_chunks()` |
| Type var | PascalCase + `T` suffix | `RowT` |

## Docstrings — Google style, public API only

```python
def estimate_mean(samples: NDArray[np.float64], alpha: float = 0.95) -> tuple[float, float]:
    """Estimate mean with a confidence interval.

    Args:
        samples: 1-D array of observations.
        alpha: Confidence level in (0, 1).

    Returns:
        (point_estimate, half_width) of the two-sided interval.

    Raises:
        ValueError: If samples is empty or alpha out of range.
    """
```

Private helpers get a one-liner or nothing. Never document the obvious.

## Project Layout

```
pyproject.toml            # single source of config (ruff, mypy, pytest)
src/
  your_package/
    __init__.py           # explicit __all__ exports
    logging.py            # logging.getLogger(__name__) setup, one place
    domain/               # core logic — zero I/O imports here
    io_/                  # readers/writers — the only place I/O lives
tests/
  conftest.py             # shared fixtures, tmp_path factories
  unit/test_*.py          # fast, no network, no disk
  integration/test_*.py   # @pytest.mark.integration
scripts/                  # runnable entrypoints, thin wrappers only
```

Rule: `domain/` must stay importable with no third-party I/O deps — that is what keeps it unit-testable.

## Error Handling

```python
class ConfigError(RuntimeError):
    """Raised when configuration fails validation."""


def load_config(path: Path) -> Config:
    if not path.exists():
        raise ConfigError(f"config not found: {path}")
    try:
        raw = path.read_text()
    except OSError as exc:
        raise ConfigError(f"cannot read {path}: {exc}") from exc  # never swallow
```

Catch specific exceptions at the layer that can act; re-raise with `from exc`. Log-and-return-None is forbidden — raise or return an explicit result union.

## Failure Modes

| Symptom | Root cause | Fix |
|---------|-----------|-----|
| `Returning Any from function declared to return T` | untyped third-party call | `isinstance` narrowing or vendor a `.pyi` stub |
| `Need type annotation for "results"` | inferred from empty container | annotate: `results: list[Row] = []` |
| mypy clean locally, fails in CI | different Python/stdlib versions | pin `python_version = "3.12"` in `[tool.mypy]` |
| E501 survives `ruff format` | long URL/string literal | split string, or justified `# noqa: E501` |
| F401 on re-exports | intentional `__init__.py` re-export | `from .mod import Thing as Thing` + `__all__` |
| Tests pass alone, fail in suite | shared module state / cwd dependence | inject paths via fixtures; ban module-level mutables |
| `pickle.load` on untrusted input | arbitrary code execution | JSON for data; joblib only for trusted ML artifacts |

## Kaggle / GPU Notes

Use GPU **T4 x2** in accelerator settings — not P100 (`sm_60` silently fails on modern wheels). Pin `transformers==4.49.0` + `bitsandbytes==0.45.2`. Set all seeds at the top of cell one. Cache preprocessed arrays as `np.savez_compressed("cache.npz", ...)` under `/kaggle/working/`.

Depth pushed to:
- [references/tooling.md](references/tooling.md) — full `pyproject.toml`, pre-commit, CI wiring, strict-mypy adoption path.
- [references/patterns.md](references/patterns.md) — Protocols vs ABCs, generics, `@overload`, context managers, container selection, fixture design, pytest-benchmark.
