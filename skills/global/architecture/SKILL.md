---
name: architecture
description: "Architectural design review and decisions: layering, dependency direction, coupling, patterns, and anti-patterns. Use when designing a new module or service, defining API/data contracts, choosing between architectural patterns, refactoring structure, or when the user asks 'how should this be structured'."
chains_with:
  - code-hardener
  - product
metadata:
  version: 2.0.0
---

# Architecture — Design Before Build

Every architectural decision must be explicit, documented, and justified. No implicit choices.

## Core Principles

1. **Separation of concerns** — one module, one named responsibility. Business logic isolated from infrastructure; data access isolated from presentation; configuration externalized.
2. **Dependency rule** — dependencies point INWARD toward business logic. Outer layers may depend on inner layers; never the reverse. Cross-cutting needs (logging, auth) enter via interfaces at the boundary.
3. **Contracts before implementation** — define API/data contracts first; version from day one; document request/response schemas before coding handlers.
4. **Explicit data flow** — every flow has a source, path, and sink. Transformations are pure where possible. Side effects are named, bounded, and visible at call sites.

## Decision Procedure

1. Name the responsibility boundary being drawn (what moves together, what must not).
2. List modules + allowed dependencies; verify the graph is a DAG before writing code.
3. For each external boundary (network, DB, filesystem, third party), define the adapter interface and its failure contract (timeouts, retries, fallback).
4. Write the decision as a short ADR: context → options → choice → consequence.
5. Re-check against the Evaluation Checklist below; fix violations now, not "later".

## Evaluation Checklist

- [ ] Each module has a single, nameable responsibility
- [ ] Dependency graph is a DAG (no cycles)
- [ ] Public API is minimal, documented, and hides internals
- [ ] Configuration externalized (no env lookups deep in business logic)
- [ ] Error handling designed per boundary, not retrofitted
- [ ] Testing strategy defined (what's unit-testable without infra?)
- [ ] Performance characteristics understood for the hot path
- [ ] Security boundaries identified (trust edges named)
- [ ] Scale limits documented (known ceiling + what breaks first)

## Patterns

| Pattern | Use when | Generic example | Avoid when |
|---------|----------|-----------------|------------|
| Repository | data access needs swapping/testing | `UserRepository` over any store | thin CRUD with no logic |
| Factory | construction has branching rules | parser factory per file format | one constructor line |
| Strategy | interchangeable algorithms chosen at runtime | pricing / retry / sort policies | only one implementation ever |
| Observer | N subscribers react to events | cache invalidation on save | strict ordering required |
| Adapter | third-party API must fit your domain | payment-provider wrapper | API already matches domain |
| Decorator | cross-cutting behavior layered on | logging/caching/metrics wrapper | behavior is core logic |
| Pipeline | sequential transforms on a stream | ingest→validate→transform→load | steps need random order |
| Bridge | two independent axes of variation | storage backend × encryption mode | one axis only |

## Anti-Patterns

| Anti-pattern | Signal | First fix |
|--------------|--------|-----------|
| God module | imports everything, name needs "And" | split by verb groups in its API |
| Circular dependency | A→B→A; import errors under refactor | invert: interface + injection |
| Leaky abstraction | impl types appear in public signatures | wrap behind domain type |
| Shotgun surgery | one concept change = edits in 5+ files | centralize the concept |
| Feature envy | module reads B's data more than its own | move the function to the data |
| Premature optimization | abstraction with exactly one user | inline until second use case exists |

## Verification

```bash
# Layering rule: inner layer must never import outer (adjust names to your layout)
grep -rnE "(from|import) .*(infrastructure|adapters)" src/domain \
  && echo "VIOLATION: domain imports outer layer" || echo "layering ok"

# Import cycles (Python) — exits 1 on first cycle found
python3 cycles.py   # see script below

# Import cycles (JS/TS) — no config needed
npx -y madge --circular src
```

Python cycle checker (`cycles.py`, stdlib only):

```python
import ast, pathlib, sys
edges = {}
for f in pathlib.Path("src").rglob("*.py"):
    edges.setdefault(f.stem, set())
    try:
        tree = ast.parse(f.read_text())
    except SyntaxError:
        continue
    for n in ast.walk(tree):
        if isinstance(n, ast.ImportFrom) and n.module and n.level == 0:
            edges[f.stem].add(n.module.split(".")[0])
seen, stack = set(), set()
def visit(m):
    if m in stack:
        print(f"CYCLE at {m}"); sys.exit(1)
    if m in seen:
        return
    seen.add(m); stack.add(m)
    [visit(d) for d in edges.get(m, ()) if d in edges]
    stack.discard(m)
for m in sorted(edges):
    visit(m)
print("no import cycles")
```

Record every accepted violation with reason + revisit date in the ADR.
