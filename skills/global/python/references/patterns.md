# Python Pattern Reference

## Protocol vs ABC vs inheritance

| Situation | Use |
|-----------|-----|
| Structural duck typing across unrelated classes | `Protocol` |
| Shared implementation code | ABC with concrete methods |
| Closed set of variants | `enum.Enum` |
| Tagged union of states | frozen dataclass subclasses + `match` |

```python
from typing import Protocol, runtime_checkable

@runtime_checkable
class Exporter(Protocol):
    def export(self, rows: list[dict[str, object]]) -> bytes: ...

def dump(exporter: Exporter, rows: list[dict[str, object]]) -> bytes:
    return exporter.export(rows)   # any structurally-compatible object works
```

## Generics with bounds (PEP 695)

```python
from typing import TypeVar

NumberT = TypeVar("NumberT", bound=float | int)

def scale(xs: list[NumberT], k: NumberT) -> list[NumberT]:
    return [x * k for x in xs]     # preserves the precise input type

def head_tail[T](items: list[T]) -> tuple[T, T]:
    if len(items) < 2:
        raise ValueError("need >= 2 items")
    return items[0], items[-1]
```

## @overload when return type depends on args

```python
from typing import overload

@overload
def parse(raw: str) -> dict[str, str]: ...
@overload
def parse(raw: bytes) -> dict[str, bytes]: ...
def parse(raw: str | bytes) -> dict[str, str | bytes]:
    ...  # single implementation below the overloads
```

## Context managers

```python
import contextlib
import sys
import time
from collections.abc import Iterator

@contextlib.contextmanager
def timer(label: str) -> Iterator[None]:
    t0 = time.perf_counter()
    try:
        yield
    finally:
        print(f"{label}: {time.perf_counter() - t0:.3f}s", file=sys.stderr)
```

Use `contextlib.ExitStack` for a dynamic number of resources. Never rely on `__del__`.

## Data container selection

| Need | Choice |
|------|--------|
| Internal value object, known fields | `@dataclass(frozen=True, slots=True)` |
| Boundary validation (API/JSON/config) | pydantic v2 `BaseModel` |
| Max-speed immutable records | `msgspec.Struct` |
| Lightweight heterogeneous tuple | `tuple[A, B, C]` |
| Dict with fixed keys crossing modules | `TypedDict` + `NotRequired` |

## pytest fixture design

```python
import pytest

@pytest.fixture
def sample_rows() -> list[tuple[str, float]]:
    return [("a", 1.0), ("b", -2.0), ("c", 0.5)]

@pytest.fixture
def csv_file(tmp_path, sample_rows):
    p = tmp_path / "rows.csv"
    p.write_text("\n".join(f"{s},{v}" for s, v in sample_rows))
    return p

@pytest.mark.parametrize(
    ("value", "expected"),
    [(1.0, "pos"), (-2.0, "neg"), (0.0, "zero")],
    ids=["one", "minus-two", "zero"],
)
def test_sign(value: float, expected: str) -> None:
    assert sign(value) == expected
```

Rules: fixtures build data, tests hold assertions. Factory fixtures (`make_user(**over)` returning a closure) when many tests need variations. Never share mutable module-level state between tests.

## pytest-benchmark

```python
def test_chunk_parse(benchmark):
    payload = b",".join(b"a,b,c" for _ in range(10_000))
    result = benchmark(parse_chunks, payload)
    assert len(result) == 10_000
```

Run `pytest --benchmark-autosave`; compare with `pytest-benchmark compare`. A change is not faster until the benchmark says so.
