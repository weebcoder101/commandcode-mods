# Scaling Reference

## Parallelism selection

| Workload | Tool | Why |
|----------|------|-----|
| Many HTTP/API calls | `ThreadPoolExecutor` or asyncio | GIL released during socket waits |
| Pure-Python CPU-bound | `ProcessPoolExecutor` / multiprocessing | separate interpreters bypass GIL |
| Numeric array math | NumPy/numexpr vectorization | C loops, no process spawn cost |
| Embarrassingly parallel over files | ProcessPoolExecutor + `imap_unordered` | streaming results as they finish |
| One big array op | GPU (CuPy/torch) | orders of magnitude over CPU for float math |

Decision rule: threads for waiting, processes for computing, vectors for arithmetic — in that order of preference.

## Chunking pattern (larger-than-memory)

```python
from pathlib import Path
import numpy as np
import pandas as pd

def process_file(path: Path) -> pd.DataFrame:
    parts = []
    for chunk in pd.read_parquet(path, iterator=True) if path.suffix == ".parquet" else pd.read_csv(path, chunksize=250_000):
        parts.append(reduce_chunk(chunk))       # filter/aggregate DOWN here
    return pd.concat(parts, ignore_index=True)
```

Rule: every chunk step must shrink data (filter, aggregate) or you have just moved the problem. Persist intermediate aggregates, not raw rows.

## GPU notes (Kaggle T4 x2)

- Choose **GPU T4 x2**, never P100 — P100's sm_60 silently fails on recent CUDA wheels.
- fp16 only on sm_75 (no bf16); pair with `torch.cuda.amp.GradScaler`.
- Known-good pins: `transformers==4.49.0`, `bitsandbytes==0.45.2`.
- Two GPUs: `DataParallel` unless model is small enough that its overhead loses; keep batch divisible by 2.
- Seeds before anything else; cache preprocessed tensors under `/kaggle/working/`.

## Storage format impact

| Format | Read speed | Size | When |
|--------|-----------|------|------|
| CSV | baseline | largest | human interchange only |
| Parquet (columnar) | 5–20x CSV | ~3–10x smaller | default for analytics |
| Feather | fastest full-frame load | large | transient inter-process handoff |
| npz (compressed) | fast array load | compact | numeric arrays/features |

Column pruning (`columns=[...]`) matters more than format choice — reading 3 of 40 columns beats any compression win.

## Scaling failure modes

| Symptom | Root cause | Fix |
|---------|-----------|-----|
| Processes slower than serial | pickling large args per task | pass file paths/shared memory; batch tasks |
| Threads give no speedup on CPU work | GIL held by pure-Python compute | switch to processes or vectorize |
| GPU utilisation ~30% | dataloader starves the GPU | prefetch, more workers, pin_memory |
| OOM with 2 GPUs | model replicated per device | gradient checkpointing, smaller batch, model parallelism |
| Speedup plateaus at N/k workers | Amdahl: serial fraction dominates | profile the serial section first |
| Cache hit rate collapses at scale | key includes volatile field | normalize keys; TTL per layer |
