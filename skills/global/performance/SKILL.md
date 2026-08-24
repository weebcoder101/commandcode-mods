---
name: performance
description: "Performance engineering: cProfile/line/memory profiling workflow, bottleneck identification tables, NumPy/pandas vectorization, caching, algorithm complexity budgets, and pytest-benchmark verification. Use when code is slow, memory grows, latency exceeds SLO, scaling to larger data, or before any optimization work."
chains_with:
  - python
  - code-hardener
metadata:
  version: "2.0"
---

# Performance Skill — Measure Before You Optimize

## First Rule

**Do not optimize without a profile.** Intuition about bottlenecks is wrong ~80% of the time, and "optimizations" without measurements routinely regress correctness and speed simultaneously.

## Trigger Conditions

- User reports latency or "slow"
- Dataset larger than previously handled (rows × columns × dtypes)
- Endpoint p95 above SLO
- RSS growing across iterations (suspected leak)
- Benchmark test fails its threshold (`pytest-benchmark` regression check)

## Workflow

### Step 1 — Profile (mandatory)

```bash
# Wall-clock hotspots by function
python -m cProfile -o profile.out your_script.py
python -m pstats profile.out   # then: sort cumulative, stats 15

# Line-level timing of one function
kernprof -l -v -u 1e-6 your_script.py     # @profile-decorated functions

# Memory growth line by line
python -m memory_profiler your_script.py  # @profile on suspect function

# Quick sanity timer (no tooling)
python -c "
import time, your_module
t0 = time.perf_counter(); your_module.run(); print(f'{time.perf_counter()-t0:.3f}s')"
```

Rule: one profile per hypothesis. Change one thing, re-profile.

### Step 2 — Classify the bottleneck

| Signature in profile | Bottleneck class | First fix |
|----------------------|------------------|-----------|
| One Python function dominates cumtime | CPU-bound | vectorize / better algorithm / cache |
| Time spread over thousands of tiny calls | interpreter overhead | numpy/pandas ops, not loops |
| Many `recv`/`read`/`poll` waits | I/O-bound | batching, connection pooling, async |
| RSS climbs, gc time grows | memory-bound | generators/chunking, fix reference cycles |
| Same query text repeated many times | N+1 access pattern | batch fetch, join once |
| Threads blocked on one lock | contention | shard state, shrink critical section |
| `np.where`-free loop over `.iloc` | row-wise pandas antipattern | column-wise vectorized expression |

Complexity budget before touching anything:

| n | O(n²) | O(n log n) | O(n) |
|---|-------|------------|------|
| 10⁴ | 100 ms | 1 ms | 0.1 ms |
| 10⁶ | 16 min | 140 ms | 10 ms |
| 10⁸ | years* | 20 s | 1 s |

If n is heading to 10⁷+, an O(n²) fix is dead on arrival regardless of constants.

### Step 3 — Apply the cheapest sufficient fix

Order by cost-to-implement:

```python
# 1. Vectorize (100x typical)
df["result"] = df["a"] * df["b"]                    # NOT df.apply row-wise

# 2. Cache pure functions (skips recomputation)
from functools import lru_cache

@lru_cache(maxsize=1024)
def parse_config(path: str) -> tuple[tuple[str, float], ...]: ...

# 3. Precompute loop-invariants outside the loop
inv_cov = np.linalg.inv(cov)                        # once, not per iteration

# 4. Chunk what does not fit in memory
for chunk in pd.read_csv("big.csv", chunksize=250_000): ...

# 5. Only then: threads (I/O-bound) or multiprocessing (CPU-bound)
from concurrent.futures import ThreadPoolExecutor   # network calls
from concurrent.futures import ProcessPoolExecutor  # pure-python CPU work
```

NumPy rules of thumb: avoid `np.vectorize` (it is a loop); prefer broadcasting; use `np.einsum` for contractions; allocate output arrays once inside tight loops to avoid repeated allocation.

### Step 4 — Verify

- [ ] Before/after numbers recorded (same machine, same input, ≥3 runs, report median)
- [ ] Correctness: outputs bit-identical or within stated tolerance (`np.allclose`)
- [ ] No regression elsewhere: full test suite + benchmarks green
- [ ] Threshold codified: `pytest-benchmark` with `--benchmark-autosave` so future regressions fail CI

## Failure Modes

| Symptom | Root cause | Fix |
|---------|-----------|-----|
| Optimized code slower than original | cache misses / conversion overhead swamps savings | re-profile; keep the change only if measured faster |
| Results differ after vectorization | float non-associativity or dtype downcast | compare with `np.allclose(rtol=...)`; pin dtype explicitly |
| Memory doubles during "vectorized" op | temporary arrays from chained expressions | chunk, use in-place ops (`out=` parameter), or numexpr |
| `lru_cache` leaks memory | unbounded args space (arrays/lists as keys) | hashable key tuple only, bound maxsize, or keyed dict cache |
| Profiler shows nothing hot but wall-time high | time spent in C extensions or waiting on I/O | py-spy dump / instrument around the call boundaries |
| Fast locally, slow in prod | different data volume or cold caches | benchmark against production-shaped inputs |
| Multiprocessing slower than serial | pickling cost dominates for small tasks | batch tasks per worker; raise chunksize; shared memory |

Depth pushed to:
- [references/profiling.md](references/profiling.md) — py-spy, flame graphs, memory snapshots, pandas-specific profiling, benchmark methodology.
- [references/scaling.md](references/scaling.md) — parallelism selection table, chunking patterns, GPU/Kaggle T4 notes, storage-format impact.
