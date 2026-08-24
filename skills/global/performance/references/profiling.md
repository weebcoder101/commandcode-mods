# Profiling Reference

## Tool selection

| Question | Tool | Command |
|----------|------|---------|
| Which functions are hot? | cProfile + pstats | `python -m cProfile -o out.prof script.py` |
| What is running RIGHT NOW on prod? | py-spy | `py-spy dump --pid <PID>` |
| Continuous sampling without code changes | py-spy record | `py-spy record -o flame.svg --pid <PID>` |
| Per-line time in one function | line_profiler | `kernprof -l -v script.py` |
| Per-line memory growth | memory_profiler | `python -m memory_profiler script.py` |
| Where do objects accumulate? | tracemalloc snapshots | stdlib, two snapshots + diff |
| Pandas op-level timing | manual perf_counter around ops | see snippet below |
| Statistical function-level sampling | `python -X importtime` for slow imports | `python -X importtime script.py 2> imports.log` |

## cProfile reading recipe

```python
import pstats
stats = pstats.Stats("out.prof")
stats.sort_stats("cumulative").print_stats(20)   # who owns the wall time
stats.sort_stats("tottime").print_stats(20)      # who burns CPU directly
stats.print_callers("suspect_function")          # who calls the suspect
```

Read order: `tottime` first (actual work), then `cumulative` (ownership), then `callers` to find the path worth changing. Ignore `<built-in>` entries except `method 'read'`/`recv` patterns which signal I/O.

## py-spy for production

```bash
pip install py-spy
py-spy dump --pid 12345                    # single stack snapshot, all threads
py-spy record -o profile.svg -d 30 --pid 12345   # 30s flame graph, low overhead
```

Use when you cannot restart the process or add instrumentation. Sampling profiler: safe on live traffic.

## Memory leak hunt with tracemalloc

```python
import tracemalloc

tracemalloc.start()
snapshot_a = tracemalloc.take_snapshot()
run_suspect_workload()
snapshot_b = tracemalloc.take_snapshot()
top = snapshot_b.compare_to(snapshot_a, "lineno")
for stat in top[:10]:
    print(stat)
```

Interpretation: growth concentrated in one allocation site across iterations = leak; uniform growth everywhere = cache without bound or log/list accumulation.

## pandas-specific profiling

```python
import time
import pandas as pd

def timed(label: str, fn, *args, **kwargs):
    t0 = time.perf_counter()
    out = fn(*args, **kwargs)
    print(f"{label}: {time.perf_counter() - t0:.4f}s")
    return out

df = timed("load", pd.read_parquet, "data.parquet")
```

Checklist when a frame operation is slow:
1. `df.dtypes` — object columns dominate both memory and time; fix dtypes at load.
2. `df.memory_usage(deep=True).sum() / 1e6` — MB actually held.
3. Downcast numerics: `pd.to_numeric(col, downcast="float")`, categoricals for <50% unique strings.
4. Replace `apply(axis=1)` with column arithmetic; replace iterrows with itertuples (10x) or vectorization (100x).
5. For >5 GB frames: polars/duckdb or chunked parquet reads instead of pandas gymnastics.

## Benchmark methodology

- Same machine, same inputs, nothing else running (close browsers/containers).
- ≥3 repetitions, report median; mean lies when there is one outlier run.
- Warm caches deliberately: run once before measuring if steady-state is what matters.
- `pytest-benchmark` codifies this:

```python
def test_transform(benchmark):
    result = benchmark(transform, sample_input)
    assert result is not None
```

```bash
pytest test_perf.py --benchmark-autosave
pytest-benchmark compare 0001 0002     # after your change
```

A change ships only if median improves beyond noise (typically >5% on sub-second workloads) AND correctness tests stay green.

## Failure modes

| Symptom | Root cause | Fix |
|---------|-----------|-----|
| Profile looks clean but feature is slow | profiling overhead hides C/GIL waits | py-spy sampling instead of cProfile |
| Flame graph dominated by `gc` | too many short-lived objects | reuse buffers, slots classes, fewer temporaries |
| Benchmark faster than production | tiny fixture fits in cache | benchmark at production data size |
| line_profiler shows everything ~equal | time is in a called library | move @profile into the callee or use cProfile cumulative |
