# Characterization Tests - Locking In Current Behavior

No refactoring starts without tests on the target code. When tests don't exist, write characterization tests: they pin what the code DOES today, not what it should do. You are the photographer, not the art critic.

## Golden-master recipe (30 minutes max)

1. Pick 3-5 representative inputs, including edge cases you suspect are handled oddly (empty, single element, boundary, unicode).
2. Run the current code, capture outputs as literal fixtures.
3. Assert future runs reproduce them exactly.

```python
import json
from pathlib import Path
import pytest
from myapp.reports.invoice import render_invoice

GOLDENS = Path("tests/goldens")

def golden_master(name: str, actual) -> None:
    """First run: writes the golden. Every run after: asserts equality."""
    f = GOLDENS / f"{name}.json"
    if not f.exists():
        GOLDENS.mkdir(exist_ok=True)
        f.write_text(json.dumps(actual, indent=2, sort_keys=True))
        pytest.skip(f"golden written: {name}")
    assert json.loads(f.read_text()) == actual

def test_render_invoice_typical():
    invoice = build_sample_invoice()
    golden_master("invoice_typical", render_invoice(invoice))

def test_render_invoice_empty_line_items():
    golden_master("invoice_empty", render_invoice(build_invoice(items=[])))
```

Commit the goldens. Now `pytest -x -q` after every refactor step proves byte-level behavior preservation.

Tips:
- Serialize outputs deterministically: `sort_keys=True`, fixed timestamps injected via a fake clock, stable ordering of collections.
- Cover error paths too - capture what exception type and message the code raises today.
- If an output looks like a BUG, do not fix it during the refactor. Pin it, note it, fix it in a separate behavior-changing commit after the refactor lands.

## Finding seams in untestable code

A seam = a place you can alter behavior without editing the method under test.

| Situation | Seam |
|-----------|------|
| Hardcoded global/module state | Monkeypatch the attribute (`monkeypatch.setattr(mod, "TAX_RATE", 0.2)`) |
| Direct constructor call inside the function | Subclass and override; pass via parameter if signature allows |
| Static/direct DB or HTTP calls | Wrap the call site behind a thin function first (that extraction IS phase 1), then fake it in tests |
| `datetime.now()` / `time.time()` | Inject `now_fn: Callable[[], datetime] = datetime.now` default param |

Rule: the seam-extraction commit is itself behavior-preserving and verified by whatever tests exist plus manual smoke - keep it tiny.

## Minimal coverage bar before refactoring

- Every public entry point of the module: at least one happy-path + one edge case.
- Every branch you intend to touch: covered by some test (check `pytest --cov=src/<pkg> --cov-report=term-missing`).
- One golden master if the module produces structured output.
- Below this bar: write the missing tests FIRST as their own commit (`test: pin current behavior of X`), then start the ladder.

## During the refactor

- Tests may be renamed/moved, NEVER loosened. If an assertion must change, STOP - you just found a behavior change; investigate or accept it explicitly as rewriting.
- A characterization test failing after a "pure rename" means the rename wasn't pure (shadowing, dynamic dispatch, string-based lookup). Grep the string forms of the old name: `"old_name"`, getattr patterns, templates.
