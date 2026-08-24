# Statistics Reference

## Full test-decision table

| Question | Test | scipy | Report |
|----------|------|-------|--------|
| Mean differs from value? | one-sample t | `stats.ttest_1samp(x, popmean)` | t, p, Cohen's d |
| Two independent groups? | Welch's t | `stats.ttest_ind(a, b, equal_var=False)` | t, p, d |
| Two paired measurements? | Wilcoxon signed-rank | `stats.wilcoxon(a, b)` | W, p, median diff |
| 3+ groups, normal? | one-way ANOVA | `stats.f_oneway(*groups)` | F, p, eta² |
| 3+ groups, non-normal? | Kruskal-Wallis | `stats.kruskal(*groups)` | H, p |
| Association, categorical? | chi-square | `stats.chi2_contingency(tab)` | chi2, p, Cramér's V |
| Correlation, robust? | Spearman | `stats.spearmanr(x, y)` | rho, p |
| Distribution differs? | KS two-sample | `stats.ks_2samp(a, b)` | D, p |
| Normality? | D'Agostino | `stats.normaltest(x)` | stat, p (p<0.05 → not normal) |

## Effect sizes — always compute

```python
import numpy as np
from scipy import stats

def cohens_d(a: np.ndarray, b: np.ndarray) -> float:
    na, nb = len(a), len(b)
    pooled = np.sqrt(((na - 1) * a.var(ddof=1) + (nb - 1) * b.var(ddof=1)) / (na + nb - 2))
    return float((a.mean() - b.mean()) / pooled)

def cramers_v(table: np.ndarray) -> float:
    chi2 = stats.chi2_contingency(table)[0]
    n = table.sum()
    return float(np.sqrt(chi2 / (n * (min(table.shape) - 1))))
```

Interpretation for d: 0.2 small · 0.5 medium · 0.8 large. A tiny p-value with d=0.05 on n=100k is a real but worthless difference.

## Power analysis before collecting data

```python
from statsmodels.stats.power import TTestIndPower

analysis = TTestIndPower()
n_per_group = analysis.solve_power(effect_size=0.5, alpha=0.05, power=0.8)
# ~64 per group to detect d=0.5 with 80% power
```

If achievable n gives power < 0.8 for the expected effect, say so instead of running an underpowered test.

## Multiple comparisons

k tests at α=0.05 give ~1−0.95^k false positives. With k≥5 planned comparisons:

```python
from statsmodels.stats.multitest import multipletests

rejected, p_corrected, _, _ = multipletests(p_values, alpha=0.05, method="fdr_bh")
```

Benjamini-Hochberg (`fdr_bh`) for exploratory screens; Bonferroni only when any single false positive is unacceptable.

## Bootstrap patterns

```python
import numpy as np

rng = np.random.default_rng(42)

def bootstrap_ci(data, stat=np.median, n_boot=10_000, alpha=0.05):
    idx = rng.integers(0, len(data), size=(n_boot, len(data)))
    estimates = stat(data[idx], axis=1)
    return tuple(np.percentile(estimates, [100 * alpha / 2, 100 * (1 - alpha / 2)]))

lo, hi = bootstrap_ci(x)                      # CI for the median
lo_d, hi_d = bootstrap_ci(paired_diff)        # CI for a difference
```

Bootstrap when: the statistic has no closed-form SE (median, ratio, extreme quantiles), or n is small with doubtful normality. Prefer BCA intervals (`scipy.stats.bootstrap(..., method="BCa")`) when the statistic's sampling distribution is skewed.

## Distribution fitting

```python
from scipy import stats as st

candidates = [st.norm, st.lognorm, st.genextreme, st.t]
for dist in candidates:
    params = dist.fit(x)
    ks_stat, p = st.kstest(x, dist.cdf, args=params)
    print(f"{dist.name}: KS={ks_stat:.4f} p={p:.4f}")
```

Pick by KS statistic + visual Q-Q, never by p-value alone (large n rejects everything). For tails prefer heavy-tailed families (t, GEV) over normal.

## Failure modes

| Symptom | Root cause | Fix |
|---------|-----------|-----|
| p=0.04 declared "strong effect" | p-value misread as effect size | report d/eta²/rho with CI |
| Significant in-sample, gone out-of-sample | overfitting or leakage | temporal/GroupKFold split; preprocess inside pipeline |
| Correlation flips after adding a group | Simpson's paradox | stratify; check per-group correlations |
| Everything significant at huge n | trivial effects at scale | define minimum-effect-of-interest up front |
| CI excludes 0 but decision unchanged | statistical vs practical significance | state the decision-relevant margin first |
| Repeated measures treated as independent | pseudoreplication | paired tests or mixed models |
