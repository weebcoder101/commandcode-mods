---
name: model-router
description: "Intelligent model selection for the NEURO multi-model API: routes each task to the optimal primary and secondary models from 120+ registered models, with chain and parallel execution plans. Use before any NEURO API call, when asked which model to use, or when wiring skills to model execution."
chains_with:
  - neuro
  - code-hardener
metadata:
  version: "2.0"
---

# Model Router Skill

## Purpose

Analyzes task context and selects the optimal combination of NEURO models for maximum effectiveness. Invoke this router before any NEURO API call so every non-trivial operation runs on the right specialist, not a single general-purpose default.

## The Problem It Solves

Using one general model for everything wastes the catalog: routing maps task → domain → tier → model, using REAL catalog ids (see scripts/model_registry.py — synced from the Command Code model reference).

```
Task Context → Router → Primary + Secondary set → NEURO API
                 ↓
         categorized registry (138 models)
```

## Model Categories

| Category | Count | Example models |
|----------|-------|----------------|
| CODE | 5 | claude-sonnet-5, gpt-5.3-codex, Qwen/Qwen3.8-Max, zai-org/GLM-5.3, gpt-5.4-mini |
| SECURITY | 5+ | auth-guard, policy-check, reg-compliance |
| FINANCE | 10+ | stock-val, cash-flow-ref, risk-evaluator |
| LEGAL | 8+ | legal-template, contract-risk-analyzer, clause-extractor |
| HR | 8+ | jd-writer, interview-analyst, offer-architect |
| MARKETING | 10+ | promo-writer, keyword-king, ppc-pilot |
| SALES | 6+ | battlecard-gen, churn-guard, deal-sieve |
| SUPPORT | 6+ | support-poly, empathy-edge, ticket-clean |
| DATA | 6+ | chart-mapper, anomaly-sense, trend-spotter, text-to-sql |
| DOCUMENT | 10+ | prd-draft, design-doc, release-logs, doc-master |
| OPERATIONS | 8+ | eisenhower-bot, milestone-check, goal-setter |
| GENERAL | 4 | claude-opus-5, gpt-5.6-sol, deepseek/deepseek-v4-pro, xai/grok-4.6 |

Tiers: 1 = fast/cheap, 2 = balanced (default), 3 = powerful/expensive. High-complexity tasks bias to tier 3; simple fixes to tier 1.

## Routing Logic (implemented in scripts/model_router.py)

1. **Analyze** the task: task type (from active skills), domain keywords, complexity (low/medium/high), language.
2. **Score** every registry model: +3 category match, +2 skill affinity, +2.5 domain match, +1.0–1.5 tier/complexity fit, +0.5 per keyword hit.
3. **Select** top scorer as primary; up to 3 secondaries with category diversity.
4. **Chain** (optional): predefined chains for known task types, else dynamic chain — primary sequential, chainables parallel, decomposition for high complexity.

### CLI

```bash
# Simple selection
python scripts/model_router.py \
    --task "Review the caching layer for race conditions" \
    --skills code-hardener python

# Full execution chain with parallel groups
python scripts/model_router.py --task "..." --chain --json

# Machine-readable selection
python scripts/model_router.py --task "..." --json
```

### Python API

```python
from model_router import ModelRouter

router = ModelRouter()
context = router.analyze_task("Fix the numpy bool_ serialization bug", ["debugging", "python"])
selection = router.select_models(context)

print(router.get_api_models(selection))   # real catalog ids
print(router.to_dict(selection))          # JSON-serializable
```

## Task Type → Category Mapping

| Task type | Primary | Secondary |
|-----------|---------|-----------|
| code_review / refactoring / debugging | CODE | SECURITY (reviews only) |
| security_review | SECURITY | LEGAL, FINANCE |
| architecture | GENERAL, CODE | DOCUMENT |
| documentation | DOCUMENT | CODE |
| data_analysis | DATA | — |
| financial_analysis | FINANCE | DATA |
| legal_review | LEGAL | SECURITY |
| performance | CODE, DATA | — |
| sprint_planning | OPERATIONS, HR | — |
| pr_review | CODE, SECURITY | — |

## Worked Examples

```bash
# Code review
python scripts/model_router.py \
    --task "Review the cache eviction algorithm for correctness" \
    --skills code-hardener lint-fixer
# → Primary: Claude Sonnet 5 (code, tier 2)
#   Secondary: Anomaly Sense (data), Performance (code)

# Security audit
python scripts/model_router.py \
    --task "Audit the authentication flow for session fixation" \
    --skills security code-hardener
# → Primary: Auth Guard (security, tier 2)
#   Secondary: Policy Check (security, tier 1), Contract Risk Analyzer (legal, tier 2)

# Data analysis
python scripts/model_router.py \
    --task "Analyze the sensor time series for anomalies before modeling" \
    --skills data performance
# → Primary: Risk Evaluator (finance, tier 2)
#   Secondary: Anomaly Sense (data, tier 2), Trend Spotter (data, tier 2)
```

## Self-Evolution

After every selection:
1. Append the selection to `evolution/model_routing_log.jsonl` (task, chosen models, outcome).
2. Measure whether the specialist outperformed the general default.
3. Adjust `skill_affinity` weights in `scripts/model_registry.py` when evidence accumulates.

No log file → no weight changes. Never tune weights from a single data point.

## Registry Maintenance

`scripts/model_registry.py` is generated from the NEURO `/v1/models` endpoint (last sync noted in its header). To refresh: re-pull the endpoint, regenerate the `MODELS` dict, keep the `ExecutionMode`/chain fields intact. Never edit model IDs by hand.

## Chaining

- **neuro** — receives `get_api_models()` output for API calls
- **code-hardener** — uses CODE-category models for hardening passes
- **exhaustive-crosscheck** — uses multi-model chains for verification

## References

- Registry: [scripts/model_registry.py](scripts/model_registry.py) (138 models, chain metadata)
- Router engine: [scripts/model_router.py](scripts/model_router.py) (scoring, chaining, CLI)
