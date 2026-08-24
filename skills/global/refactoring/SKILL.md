---
name: refactoring
description: "Behavior-preserving restructuring in small, mechanically verified steps: extracting functions, renaming, splitting modules, removing duplication, taming long functions and god classes. Use when improving the structure of working code or paying down tech debt without changing behavior. Triggers: refactor, cleanup, extract, rename, simplify, duplicate, tech debt, messy, too long, god class."
metadata:
  version: "2.0.0"
chains_with:
  - code-hardener
  - testing
---

# Refactoring - Change Structure, Preserve Behavior

Refactoring changes structure, not behavior. If behavior changes, it is rewriting - say so and plan it. Behavior preservation is proven by tests, never assumed.

## Preconditions (all three, or stop)

1. Test suite green.
2. Working tree clean in VCS.
3. Adequate tests on the target code - if thin, write characterization tests first ([references/characterization.md](references/characterization.md)).

## Safety ladder (cheapest rung first)

`rename local` -> `extract variable` -> `extract function` -> `extract class` -> `move module` -> `inline/split`.

Each rung: ONE transformation -> run fast tests -> commit. Never stack two transformations in one step; when something breaks you must know which edit did it.

```bash
# the mechanical loop, repeated per step
ruff check --fix . && pytest -x -q && mypy --strict src/ \
  && git commit -am "refactor(orders): extract price computation from process_order"
```

## Smell -> action table

| Smell | How to detect | Action |
|-------|---------------|--------|
| Long function (>40 lines or 2+ responsibilities) | Read it; summarize its jobs aloud | Extract one named step per commit |
| Deep nesting (>3 levels) | Count indent levels | Guard clauses; invert conditions; early return |
| Duplicated block (>=5 lines, twice) | `grep` for distinctive literals | Extract function; parameterize the difference |
| Magic literal used twice | `grep -n "0.19\|42" src/` | Named constant with a sourced comment |
| God class (>500 lines, disjoint state) | `wc -l`; list methods by concern | Split by responsibility, one extraction at a time |
| Feature envy (uses another object's accessors more than its own state) | Read the method | Move the method to that object |
| Primitive obsession (dicts/strings passed as pseudo-objects) | Signatures full of `dict[str, Any]` | Introduce dataclass / TypedDict |
| Long parameter list (>4) | Signature | Parameter object |
| Flag argument that switches behavior | `if flag:` inside body | Split into two named functions |
| Dead code | `vulture`, unused-import linters | Delete; git remembers everything |

## Worked example - extract pipeline

```python
# Before - validation, pricing, persistence tangled
def process_order(order):
    if not order.items:
        raise ValueError("empty order")
    total = sum(qty * price for qty, price in order.items)
    if order.country != "US":
        total += total * 0.20
    db.save(order, total)
    return total

# After - each helper extracted in its OWN commit
def process_order(order):
    validated = _validate(order)
    total = _price(validated)
    _persist(validated, total)
    return total
```

Rename for clarity: `x = calc(r, 0.95)` becomes `net_total = apply_tax(gross_total, rate=0.20)`. A rename is only done when the new name states intent, not implementation.

Replace conditional dispatch with a mapping when branches keep growing:

```python
_FORMATTERS = {"pdf": render_pdf, "csv": render_csv}

def render_report(report: Report, kind: str) -> bytes:
    formatter = _FORMATTERS.get(kind)
    if formatter is None:
        raise ValueError(f"unknown report kind: {kind}")
    return formatter(report)
```

## Guardrails during any refactor

- Public API unchanged: `grep -rn "<symbol>" --type py` every call site before touching a signature.
- `mypy --strict` gains no new suppressions; `ruff check` stays clean.
- Hot path? Benchmark before and after; accept up to +/-10%. Regressions beyond that revert the step.
- Tests are modified only to rename references - never to weaken assertions mid-refactor.

## When NOT to refactor

- The code works, meets no one's hands, and is scheduled for deletion.
- A rewrite is already planned - refactor there instead.
- No tests exist and writing characterization tests costs more than the change is worth (document the debt).
- Deadline pressure: note it, open a follow-up task, ship the feature.

## Stop conditions

- Third failed attempt at the same extraction -> the design underneath is wrong; escalate to the planning skill.
- You catch yourself changing behavior "just a little" -> stop; that is a feature change with its own review.
- Extraction produces a helper with 7 parameters -> wrong seam; pick a different boundary.

Characterization-test recipe and seam-finding: [references/characterization.md](references/characterization.md)
