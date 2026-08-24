---
name: testing
description: "Test strategy and standards: unit, integration, property-based (hypothesis), and benchmark tests with pytest; mocking boundaries; coverage policy; flaky-test quarantine; deterministic fixtures; Kaggle notebook validation. Use when writing or reviewing any test, fixing a bug (regression test required), raising coverage, or setting up CI test gates. Triggers: test, spec, coverage, pytest, fixture, mock, unit test, integration test, regression, flaky, hypothesis."
metadata:
  version: "2.0.0"
chains_with:
  - lint-fixer
  - refactoring
---

# Testing - Untested Code Is Broken Code

Every non-trivial change ships with tests. A bug fix ships with a regression test that FAILED before the fix - write it, watch it fail, then fix.

## Test types

| Type | Scope | Dependencies | Speed budget | Lives in |
|------|-------|--------------|--------------|----------|
| Unit | One function/class | All externals mocked/faked | <100 ms | `tests/unit/test_<module>.py` |
| Integration | Components together | Real DB/container/tmp dirs | <2 s | `tests/integration/` |
| Property-based | Invariants over generated inputs | Generated | <1 s | beside unit tests |
| Benchmark | Hot paths | Realistic sizes | minutes, marked slow | `tests/bench/` |
| Notebook (Kaggle) | Whole analysis | Kernel/session | Run All | committed `.ipynb` |

## Unit test anatomy

One behavior per test. Arrange-Act-Assert. Name = `test_<unit>_<behavior>_<condition>`:

```python
"""Unit tests for orders.pricing."""
import pytest
from myapp.orders.pricing import order_total, PriceError


class TestOrderTotal:
    def test_total_sums_quantity_times_price(self):
        items = [{"qty": 2, "price": 9.99}, {"qty": 1, "price": 5.00}]
        assert order_total(items) == pytest.approx(24.98)

    def test_total_rejects_empty_order(self):
        with pytest.raises(PriceError, match="empty"):
            order_total([])
```

Parametrize over cases instead of writing near-identical tests:

```python
@pytest.mark.parametrize(
    ("qty", "discount", "expected"),
    [
        (0, 0.00, 0.00),      # zero quantity short-circuits
        (10, 0.10, 90.00),    # standard discount applied
        (10, 0.00, 100.00),   # no discount
        (1, 0.50, 50.00),     # max discount boundary
    ],
)
def test_discount_matrix(qty, discount, expected):
    assert line_total(qty, unit_price=10.0, discount=discount) == pytest.approx(expected)
```

## Property-based tests (hypothesis)

Use for parsers, serializers, math/statistics, round-trips - anywhere invariants beat enumerated examples:

```python
from hypothesis import given, strategies as st

@given(st.lists(st.floats(min_value=-1e6, max_value=1e6), min_size=1))
def test_mean_within_bounds(xs):
    m = mean(xs)
    assert min(xs) <= m <= max(xs)

@given(st.text())
def test_slug_roundtrip(s):
    assert unslugify(slugify(s)) == s.strip().lower()
```

## Integration tests

Real dependencies, throwaway instances: `tmp_path` for files, sqlite/file-backed fakes for DBs, `httpx.MockTransport`/`responses` for HTTP contracts. Assert on persisted effects, not just return values.

## Mocks - three rules

1. Mock at architectural boundaries (HTTP, clock, filesystem, queue) - never your own business logic.
2. Assert interactions only when the interaction IS the contract (e.g. "publishes exactly once"); otherwise assert outcomes.
3. A mock mirroring a live API drifts; integration tests pin real contracts. Keep both layers.

## Coverage policy

| Layer | Gate | Enforced by |
|-------|------|-------------|
| Core logic | >=95%, error branches 100% | `--cov-fail-under=95` |
| API handlers | >=90% | CI job |
| Data pipelines | >=85% + golden-file test | CI job |
| Glue/scripts/UI | Best effort, smoke test | manual review |

Coverage proves execution, not assertion quality - a green 95% suite with weak asserts is worse than honest gaps.

## Commands

```bash
pytest -x -q                        # stop at first failure, quiet
pytest tests/unit -q                # fast layer only
pytest -k "pricing and not slow"    # select by keyword
pytest --lf                         # rerun last failures first
pytest --cov=myapp --cov-report=term-missing --cov-fail-under=90
pytest -p no:randomly               # rule out order-dependence (plugin installed)
pytest -n auto                      # parallel via pytest-xdist
pytest -m "not benchmark"           # skip slow marks in dev loop
```

`pyproject.toml`: `[tool.pytest.ini_options]` with `addopts = "-q --strict-markers"`, explicit `markers` (slow, benchmark, integration).

## Rules

1. Deterministic: fixed seeds, frozen clocks (`freezegun`), no network in unit tests.
2. Isolated: pass in any order, alone or parallel; never share mutable fixtures.
3. Test behavior, not implementation - refactors should not break tests ([refactoring skill](../refactoring/SKILL.md)).
4. Fast feedback: full unit layer under 30 s; anything slower gets marked `integration`.
5. Error paths are tested like happy paths - every `raise` needs a triggering test.

## Flaky-test triage

| Signature | Usual cause | Fix |
|-----------|-------------|-----|
| Fails in parallel only | Shared temp dir/global/module state | `tmp_path` fixture; inject dependencies |
| Fails rarely, passes on retry | Time, randomness, unordered dict/set | Freeze time; seed RNG; sort before compare |
| Fails in CI only | Resource limits, tz, locale, port clashes | Pin TZ/LC_ALL; unique ports; check OOM |
| Order-dependent | Tests leak state through fixtures | `pytest -p randomly`; make fixtures function-scoped |

Quarantine immediately: `@pytest.mark.xfail(strict=True, reason="JIRA-123")`, file the issue, fix within the sprint. Never delete a flaky test to make the suite green.

## Kaggle / notebook work

- Before every commit: **Run All** top-to-bottom in a fresh session - a notebook that depends on cell order is broken.
- Validate structure after edits: `python -c "import nbformat; nbformat.normalize(nbformat.read('notebook.ipynb', as_version=4)); print('ok')"`; commit only clean notebooks.
- Accelerator: **T4 GPU**, not P100 - T4 matches common CUDA versions and is what teammates/CI get.
- Extract logic worth unit-testing into `src/` modules imported by the notebook; notebooks orchestrate, modules compute.
- Never embed tokens or dataset credentials in cells - read from env/secrets.

## What NOT to test

Trivial one-line properties, third-party library internals, generated code, throwaway exploration scripts. Test the seams and the money paths.

Prompt-driven gap scanner (lists functions lacking suggested cases): [scripts/testing_harness.md](scripts/testing_harness.md)
