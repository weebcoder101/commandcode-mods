---
name: context-compactor
description: "Phase 0 token-compression skill — feeds total available context (codebase state, LTM snapshots, conversation history, file trees) through programmatic metadata extraction plus optional NEURO enrichment to produce a compact context bundle preserving informational fidelity at reduced token count. Use when input context exceeds ~150k tokens, before long orchestration chains, or with --force on any session where cheaper context helps. Triggers: compact context, compress conversation, token budget, context too large."
chains_with: [neuro, exhaustive-crosscheck]
metadata:
  version: 2.0
---

# Context Compactor — Fidelity-Preserving Token Compression

## Purpose

Input context dominates the token bill on frontier models. This skill compacts it BEFORE the main agent reads it:

1. **Programmatic extraction** (no LLM): entities, decisions, open items, dependencies, code blocks, file paths, API contracts — the structural differentials of the context
2. **Optional NEURO enrichment**: key insights + entity relationships
3. **Optional NEURO full rewrite** (`--stdin`/`--raw-input` mode): rewrites raw text to ~15% length preserving all unique information

Compaction REPLACES the context going forward: old context is dropped, the compact bundle becomes the working context. Same behavior as any `/compact`.

## Chain Position

```
Phase 0  context-compactor   ← FIRST, before other skills load context
Phase 1  exhaustive-crosscheck
Phase 2  neuro
Phase 3  code-hardener
Phase 4  lint-fixer
Phase 5  automated-learning
```

## Activation

MANDATORY when estimated input exceeds 150,000 tokens. OPTIONAL below (use `--force`). Never compact when NEURO is unavailable AND raw-rewrite mode was requested — fall back to metadata-only extraction, which needs no API.

## CLI

```bash
H=~/.commandcode/skills/context-compactor/scripts/compactor_harness.py

# Standard: assemble from project files, auto-threshold at 150k tokens
python3 $H --project-root .

# Force compaction below threshold
python3 $H --force

# Compact raw text (conversation transcript, pasted log)
cat transcript.md | python3 $H --stdin --print-output
python3 $H --raw-input big_context.md --token-budget 20000

# Include extra files in the bundle
python3 $H --extra spec.md migration.md
```

## Pipeline

| Phase | What happens | Failure mode |
|-------|-------------|--------------|
| 1 Assemble | Project context doc → AGENTS.md → `git diff HEAD` → LTM summaries (last 3) → active task → last 5 compaction log entries → extra files | Missing sources skipped silently |
| 2 Extract | Regex-based differential extraction: entities, decisions, open items, deps, code blocks, paths, API contracts | None — pure Python |
| 3 Enrich | NEURO adds `key_insights` + `relationships` (non-fatal if unavailable) | Skipped without API key |
| 4 Build | Structured markdown bundle; AGENTS.md preserved VERBATIM at front, never compressed | — |
| 5 Write | `.neuro/context_cache/session_<id>.md` + append `.neuro/compaction_log.jsonl` | — |

Fidelity floor: 0.98 default. Below floor after retries → pass RAW context with a warning. Never silently drop information.

## Output Artifacts

| Artifact | Location | Purpose |
|----------|----------|---------|
| Compact context | `.neuro/context_cache/session_<id>.md` | Feeds the main agent |
| Compaction log | `.neuro/compaction_log.jsonl` | Audit trail; last 5 entries feed the next run's meta-context |

## Expected Compression

| Context type | Ratio |
|---|---|
| Code-heavy (diffs, implementations) | 1.5–2.5x — code kept verbatim |
| Narrative-heavy (discussions, plans) | 3–5x |
| Mixed session | 2–3x |

## Preserved vs Removed

Preserved verbatim: named decisions · open loops (TODO/FIXME/BLOCKED) · error traces · file paths · API contracts · config values · ALL code blocks · AGENTS.md.

Removed: restated conclusions · duplicate blocks · filler prose · boilerplate · formatting overhead.

Full protocol: [workflows/compaction-protocol.md](workflows/compaction-protocol.md)

## Failure Behavior

| Condition | Action |
|---|---|
| NEURO API unavailable | Metadata-only extraction; never block |
| Fidelity below floor after retries | Pass raw context WITH warning |
| Empty bundle (no sources found) | Report and abort — do not emit an empty replacement |
