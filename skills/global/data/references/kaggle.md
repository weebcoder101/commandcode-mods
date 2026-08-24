# Kaggle Workflow Reference

## Notebook setup — every kernel, top cell

```python
# Seeds FIRST, before any library that consumes randomness
import os, random, numpy as np, torch

SEED = 42
random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)
torch.cuda.manual_seed_all(SEED)
os.environ["PYTHONHASHSEED"] = str(SEED)
```

## Accelerator selection

| Accelerator | Verdict |
|-------------|---------|
| **GPU T4 x2** | default choice — sm_75, works with modern wheels |
| GPU P100 | avoid — sm_60 silently fails on recent CUDA builds |
| CPU x4 | fine for pandas/stats work |

T4 notes: fp16 only (no bf16 support on sm_75), pair fp16 with `GradScaler`, use DataParallel across the 2 GPUs unless the model is small.

## Dependency pins (known-good set)

```
transformers==4.49.0
bitsandbytes==0.45.2
```

Install with `%pip install -q ...` in the first cell. If a wheel needs compilation, expect failure — find a pinned prebuilt version instead.

## Paths and persistence

- Absolute paths only: inputs `/kaggle/input/<dataset>/`, outputs `/kaggle/working/`.
- Everything outside `/kaggle/working/` is discarded when the session ends.
- Save programmatically-edited notebooks only after `nbformat.normalize()`:

```python
import nbformat

nb = nbformat.read("notebook.ipynb", as_version=4)
nbformat.normalize(nb)
nbformat.write(nb, "/kaggle/working/notebook.ipynb")
```

## Caching expensive intermediates

```python
from pathlib import Path
import numpy as np

CACHE = Path("/kaggle/working/features.npz")

if CACHE.exists():
    z = np.load(CACHE)
    X_train, X_val = z["X_train"], z["X_val"]
else:
    X_train, X_val = build_features()          # slow path, once per session
    np.savez_compressed(CACHE, X_train=X_train, X_val=X_val)
```

Rules: compressed `.npz` for arrays, `joblib.dump/load` for fitted sklearn models, parquet for frames. Name caches after their parameters (`features_v2_win21.npz`) so stale caches cannot load by accident.

## Validation on grouped data

```python
from sklearn.model_selection import GroupKFold

gkf = GroupKFold(n_splits=5)
for tr_idx, va_idx in gkf.split(X, y, groups=df["entity_id"]):
    ...  # no entity appears in both train and validation folds
```

Any dataset with multiple rows per entity (user, patient, device, series) requires grouped splits — plain KFold inflates scores through entity leakage.

## Script-mode kernels (kernel-metadata.json)

```json
{
  "id": "username/kernel-slug",
  "title": "Kernel Slug",
  "code_file": "train.py",
  "language": "python",
  "kernel_type": "script",
  "is_private": true,
  "enable_gpu": true,
  "dataset_sources": ["username/dataset-slug"],
  "competition_sources": [],
  "kernel_sources": []
}
```

Accelerator is `"NvidiaTeslaT4"` where an explicit machine shape is required. Push with `kaggle kernels push`; poll with `kaggle kernels status username/kernel-slug`.

## Failure modes

| Symptom | Root cause | Fix |
|---------|-----------|-----|
| CUDA error right at model init | P100 selected (sm_60) | switch to T4 x2 |
| OOM mid-training | full-batch fp32 | gradient accumulation + fp16 + smaller batch sweep |
| Kernel output missing after commit | wrote outside `/kaggle/working/` | absolute working paths everywhere |
| Great CV score, dead leaderboard | entity leakage in split | GroupKFold on the entity key |
| Notebook save rejected | hand-edited JSON cells | `nbformat.normalize()` before write |
| Results change between runs | seeds set after data loading | seed block as the literal first cell |
