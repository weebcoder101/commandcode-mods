---
name: data
description: "Rigorous data analysis: pandas/numpy manipulation, statistical testing with effect sizes, honest validation, and reproducibility. Use when analyzing datasets, cleaning data, running statistical tests, building plots, validating models, or when someone asks whether a result is statistically real."
chains_with:
  - python
  - performance
metadata:
  version: "2.0"
---

# Data Skill — Rigorous, Reproducible, Documented

## Mandate

Every analysis is reproducible from a clean environment. Every headline number carries a confidence interval. Every assumption is stated next to the result.

## Loading

```python
import numpy as np
import pandas as pd

# Column pruning — load only what you need
df = pd.read_parquet("data.parquet", columns=["date", "value", "volume"])

# Chunked processing for files larger than memory
result = pd.concat(process(chunk) for chunk in pd.read_csv("big.csv", chunksize=100_000))

# Dtypes at load time — object dtype is a bug you have not found yet
df = pd.read_csv("data.csv", dtype={"id": "string", "value": "float64"}, parse_dates=["date"])
```

## Cleaning Checklist (run before any modeling)

| Check | Command | Action if violated |
|-------|---------|--------------------|
| Missingness mechanism | `df.isna().mean()` + domain question | MCAR → drop; MAR/MNAR → impute + flag column |
| Exact duplicates | `df.duplicated().sum()` | drop, log count |
| Near-duplicates | `duplicated(subset=["key"])` | dedupe on business key |
| Dtypes | `df.dtypes` | `category` for low-cardinality strings; datetime not object |
| Index | `df.index.is_unique`, `df.index.is_monotonic_increasing` | sort + reset for time ops |
| Range bounds | `df["value"].describe()` | clip or drop; document the decision |
| Constant columns | `df.nunique() <= 1` | drop — pure noise for models |

Keep raw data immutable. Write cleaned outputs to a new file; never overwrite the source.

## Common Patterns

```python
# Rolling window with min_periods to avoid silent NaN propagation
df["roll_mean"] = df["value"].rolling(21, min_periods=15).mean()

# Groupby named aggregations (readable, type-friendly)
summary = df.groupby("group", observed=True).agg(
    n=("value", "size"), mean=("value", "mean"), std=("value", "std")
)

# Time-based resampling — always close the rule (D, W, ME, QE)
daily = df.set_index("date").resample("D")["value"].sum()

# Merge with validation to catch join explosions early
m = orders.merge(customers, on="customer_id", validate="m:1", how="left")

# Query instead of stacked boolean masks on large frames
hot = df.query("value > @threshold and status == 'active'")
```

## Statistical Rigor

### Always report (all five, no exceptions)

Point estimate · 95% CI · sample size · test statistic + p-value · effect size. A p-value without an effect size is not a result.

```python
from scipy import stats

# Normality — p < 0.05 means NOT normal; most real data is not
stat, p = stats.normaltest(x)

# Bootstrap CI — works for any statistic, no distributional assumptions
rng = np.random.default_rng(42)
boot = [np.mean(rng.choice(x, size=len(x), replace=True)) for _ in range(10_000)]
lo, hi = np.percentile(boot, [2.5, 97.5])

# Two-sample comparison — report Cohen's d alongside
t_stat, p = stats.ttest_ind(a, b, equal_var=False)  # Welch by default
d = (a.mean() - b.mean()) / np.sqrt((a.var() + b.var()) / 2)

# Non-parametric fallback when normality fails
u_stat, p = stats.mannwhitneyu(a, b, alternative="two-sided")
```

### Test selection

| Data | Test |
|------|------|
| 2 independent groups, ~normal | Welch's t-test |
| 2 groups, non-normal | Mann-Whitney U |
| Paired measurements | Wilcoxon signed-rank |
| 3+ groups | Kruskal-Wallis (non-normal) / one-way ANOVA |
| Two categorical | chi-square (`stats.chi2_contingency`) |
| Two continuous, monotonic | Spearman (robust) / Pearson (linear, normal) |

### Validation rules

- Time series → temporal split or walk-forward. **Never** `train_test_split` with shuffle on ordered data.
- Grouped data (multiple rows per entity) → `GroupKFold` on the entity key; a plain split leaks entities across folds.
- Report the simple-model baseline. If a complex model wins by <2%, ship the simple one.
- Preprocess inside the CV loop (`sklearn.pipeline.Pipeline`) — fitting a scaler on the full dataset leaks.

## Visualization

| Question | Chart |
|----------|-------|
| Distribution of one variable | histogram + KDE |
| Comparison across groups | box / violin |
| Relationship between two numerics | scatter (+ regression line) |
| Correlation matrix | heatmap, annotated |
| Trend over time | line with confidence band |
| Composition | stacked bar (≤5 segments) |
| Tail behavior | Q-Q plot against fitted normal |

Standards: descriptive title, axis labels with units, legend when >1 series, colorblind-safe palette (`seaborn.colorblind`), source note at bottom, `figsize=(10, 6)` default. Save figures to files — never only `plt.show()`.

## Reproducibility Contract

```python
# Top of every notebook/script, before any randomness
import numpy as np, random
SEED = 42
random.seed(SEED)
np.random.seed(SEED)
```

- `np.random.default_rng(SEED)` for new code; `np.random.seed` only for legacy interop.
- Record package versions (`pd.show_versions()` or `pip freeze`) alongside results.
- Relative paths in code; resolve data roots from a config, never from `os.getcwd()`.
- Cache expensive intermediates: `np.savez_compressed("cache.npz", features=X)`; reload with `np.load("cache.npz")["features"]`.
- Persist fitted sklearn models with `joblib.dump` / `joblib.load` — not pickle (safer, handles numpy arrays efficiently).
- One notebook = one question. Multi-question notebooks become unrunnable in 3 edits.

Depth pushed to:
- [references/statistics.md](references/statistics.md) — full test-decision table with code, power analysis, multiple-comparison correction, bootstrap patterns, distribution fitting.
- [references/kaggle.md](references/kaggle.md) — Kaggle notebook workflow: T4 x2 setup, pinned deps, kernel-metadata.json, npz caching, GroupKFold pipelines.
