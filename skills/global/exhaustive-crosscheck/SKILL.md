---
name: exhaustive-crosscheck
description: "Meta-orchestrator and default entry point for non-trivial prompts. Decomposes the prompt into 5 orthogonal cursors (Temporal, Source, Gesture, Topic, People), fires parallel Pieces LTM searches with pagination until aggregate confidence ≥ threshold, then orchestrates the neuro → code-hardener → implementation → lint-fixer chain. Self-evolutionary: after every run, analyzes outcomes and updates its own cursor tables, thresholds, and activation criteria. Use as the entry point for any prompt mixing historical/personal context with code work; use for 'what did X ask about Y' retrieval questions."
chains_with: [pieces-ltm, neuro, code-hardener]
metadata:
  version: 5.0
---

# Exhaustive Crosscheck — Cursor Decomposition + Chain Orchestration

## Mandate

Default entry point for every non-trivial prompt. It does not replace the downstream skills — it sequences them and feeds each phase enriched LTM context.

```
Phase 1  Cursor decomposition + LTM cross-check   (this skill)
Phase 2  neuro review iterations                  (→ ../neuro)
Phase 3  code-hardener grounding + manifest       (→ ../code-hardener)
Phase 4  Implementation (manifest only)
Phase 5  lint-fixer language-aware loops          (→ ../lint-fixer)
Phase 6  Self-evolution                           (this skill)
```

## Phase 1 — Cursor Decomposition & LTM Cross-Check

### The 5 Cursors

| # | Cursor | Extracted from prompt | Primary tool |
|---|--------|----------------------|--------------|
| 1 | Temporal | time phrases: "yesterday", "May 23", "last week" | `pieces_time_compute` / `pieces_extract_temporal_range` |
| 2 | Source | apps/modalities: "Meet", "VS Code", "Chrome" | `pieces_search_memory`, `pieces_workstream_events_full_text_search` |
| 3 | Gesture | action verbs: "asked", "presented", "debugged" | `pieces_search_memory` (sources with action keywords) |
| 4 | Topic | subjects: "quantum POC", "VaR", "GARCH" | `pieces_search_memory`, `pieces_annotations_full_text_search` |
| 5 | People | names/roles: full names beat first names | `pieces_search_memory`, `pieces_persons_full_text_search` |

Full extraction rules and confidence tables: [workflows/cursor-decomposition.md](workflows/cursor-decomposition.md)

### Decomposition Protocol

1. **Extract cursors** — parse the prompt per cursor; score confidence 0.0–1.0 each.
2. **Resolve temporal bounds** — if temporal confidence > 0.3, compute ISO 8601 bounds via `pieces_time_compute` / `pieces_extract_temporal_range`.
3. **Fire parallel searches** — one batched message, one call per cursor above 0.3 confidence; EVERY call carries ALL cursors' values (persons + hints + sources + created) weighted by confidence.
4. **Merge & score** — unified candidate pool; per candidate count matching cursors; `aggregate_confidence = Σ(matching cursor confidences) / Σ(all cursor confidences)`.
5. **Pagination gate**:

| Parameter | Default | Rule |
|-----------|---------|------|
| CONFIDENCE_THRESHOLD | 0.60 | Below → paginate |
| MAX_PAGINATION_CYCLES | 5 | Hard cap |
| STAGNANT_LIMIT | 3 | No improvement > 0.02 for 3 cycles → force proceed best-effort |
| MIN_CURSOR_CONFIDENCE | 0.30 | Below → cursor excluded |

6. **Write enriched context** — `.neuro/chains/latest/enriched_ltm_context.json`; this feeds Phases 2–3.

### LTM Unavailable

Log it, set `enriched_ltm_context = {}`, continue to Phase 2 with blank context. Never fabricate LTM hits.

## Phase 2 — NEURO Review

Follows the [neuro](../neuro/SKILL.md) protocol exactly (default 10 iterations). Before starting:

```bash
git status --short && git branch --show-current
RUN_ID=$(date +%s)
mkdir -p .neuro/chains/latest
printf '%s' "<original prompt>" > .neuro/chains/latest/${RUN_ID}_user_prompt.md
```

Each iteration's prompt = original prompt + enriched_ltm_context.json + ALL prior iteration outputs (full JSON) + "go deeper, find more, add new innovations."

Harness call (see neuro SKILL.md for full flags):

```bash
python3 ~/.commandcode/skills/neuro/scripts/neuro_harness.py \
    --task-file .neuro/chains/latest/${RUN_ID}_user_prompt.md \
    --file <target_file> --phase pre_patch
```

Responses cap near ~53KB; on truncation extract structured JSON from the partial response — key findings precede truncation.

## Phase 3 — Code-Hardener

Follows [code-hardener](../code-hardener/SKILL.md): 5 iterations consuming ALL neuro outputs + LTM context → classification labels (`ACCEPT` / `ACCEPT_WITH_MODIFICATION` / `REJECT_UNGROUNDED` / `REJECT_TOO_BROAD` / `REJECT_BREAKS_CONTRACT` / `DEFER_NEEDS_HUMAN_CONFIRMATION`) → `<RUN_ID>_implementation_manifest.md`.

Editing is permitted only after the manifest exists and matches the current task.

## Phase 4 — Implementation

Execute ONLY manifest-approved changes. Preserve behavior unless explicitly changed · small patches over rewrites · validate after every change · never claim tests pass unless they pass.

## Phase 5 — Lint-Fixer

Follows [lint-fixer](../lint-fixer/SKILL.md), language-aware:

```bash
# Python
ruff check --fix src/ tests/ && ruff format src/ tests/ && mypy --strict src/
# TypeScript
npx tsc --noEmit && npx biome check --fix src/
```

Exit criteria: full suite exit 0 cold-start, no new warnings vs baseline.

## Phase 6 — Self-Evolution

After EVERY complete run. Full protocol: [workflows/self-evolution.md](workflows/self-evolution.md)

1. **Record metrics** in `evolution/run_log.jsonl`: pagination cycles, aggregate confidence, per-cursor performance, availability flags, lint exit.
2. **Identify improvement vectors** — minimum ONE per run:

| Phase | Question | Update target |
|-------|----------|---------------|
| 1 Cursors | Lowest-confidence cursor? Why? | `cursor-decomposition.md` confidence tables |
| 1 Pagination | Cycles used? Threshold right? | THRESHOLD / MAX_PAGINATION_CYCLES defaults |
| 2 NEURO | Did LTM context improve output? | Prompt templates |
| 3 Hardener | Rejected valid / accepted bad? | Classification thresholds |
| 5 Lint | Unexpected patterns? | lint-fixer pattern notes |
| All | New prompt shapes? | Activation criteria |

3. **Apply** at least one structural improvement; bump `EVOLUTION_VERSION`.
4. **Cross-populate** discoveries to other skills via a note under `evolution/cross-populate/` for human review — never edit sibling skills silently.

## Activation Matrix

| Prompt type | Crosscheck | neuro | hardener | lint-fixer | self-evolve |
|---|---|---|---|---|---|
| Code change / bug fix / feature / refactor | YES | 10 iter | 5 iter | 5 loops | YES |
| Historical question (people/meetings) | YES (heavy LTM, all 5 cursors) | 0 | 0 | 0 | YES |
| Historical question about code/work | YES (LTM + Phase 2+) | per neuro | per hardener | per lint | YES |
| Codebase audit / readiness review | YES (light LTM) | 10 iter | 5 iter | 5 loops | YES |
| Simple factual answer | NO | NO | NO | NO | NO |

When in doubt: fire the full chain. Over-application is cheaper than a wrong edit.

## Version

EVOLUTION_VERSION: 5 · Last evolved: 2026-06 · Log: `evolution/run_log.jsonl`
