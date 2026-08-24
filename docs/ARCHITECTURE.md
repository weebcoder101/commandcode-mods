# Architecture & Flows

How the mods and skills compose into one coherent agent harness.

## 1. The Dream Gate editing workflow

```
                 ┌──────────────────────────────────────────────┐
                 │ SYSTEM PROMPT (appendSystemPrompt, per turn) │
                 │  teaches: correlate → plan-all → batch-edit  │
                 └──────────────────┬───────────────────────────┘
                                    ▼
   model wants to edit ──► beforeToolCall(edit/write/apply_patch)
                                    │
                     no plan this round? ──► BLOCK + scaffold teaching
                     │                                        the 3 steps
                     ▼
   1. correlate <files>  ──► lazy reverse-import index (built once/run)
                             ├─ py/ts/js extractors at boot
                             ├─ java/go/rust/ruby/c#/php lazy on first hit
                             ├─ resolution-verified edges only
                             └─ depth 1–3 importer tree + batch hint
                     ▼
   2. ONE plan (≤5 files): ## Approach / ## Correlations / ## Verification
      → arms batch allowance for exactly those files until run_start
                     ▼
   3. ALL edit calls, same message as the plan → PASS
```

Key lifecycle facts:

- The gate only sees the **current round's** plan text — plans don't persist across rounds.
- The batch allowance survives internal tool-result cycles (a batch may span many rounds) and
  dies on the user's next message (`run_start`), which also invalidates the correlate index.
- Block scaffolds open with "Do NOT brute-force retry" — they teach, not just refuse.

### Correlate correctness (validity campaign)

The correlation engine was stress/validity tested, not just perf-tested:

- Ground-truth fixtures: hand-built graphs with negative controls (must-NOT-report files).
- Adversarial: basename collisions (`index.ts`, `effect.ts`), import cycles, depth-3 chains,
  vendored dirs, ghost targets (files nobody can import).
- Real-repo audit vs an **independently computed** truth set (own walker resolving relative
  imports): recall 100%, precision 129/129 byte-proven.
- Defect classes found & fixed by the campaign: silent render caps hiding true importers;
  read-budget starvation cutting cross-directory edges; npm-package names phantom-matching
  local files (dotless single-token bare specs now provably reject); single-file read chunks
  losing their delimiters; find fallback missing explicit `-o` between test pairs.

Lesson institutionalized: **plumbing-green ≠ truth-green** — any correlation claim needs
precision/recall evidence against independent ground truth.

## 2. Turn pipeline (sensor + guards)

```
user message ──► dream-sensor: keyword classify → inject relevant skill summaries
                 (advisory; never blocks — gating every turn taxes tokens)
             ──► dream-skills: manifest injection
             ──► appendSystemPrompt composition order = mod load order
during run ──► loop-guard: byte-identical result × identical args ⇒ warn + break
any moment ──► crash-guard: transport-class exception ⇒ absorb + log, session survives
run end   ──► sidebar recap entry + tok-meter totals
```

## 3. Network topology (proxy stack)

```
Command Code CLI
   │
   ▼
anon-proxy :21331          reversible mask/unmask (map file, HOME-relative paths)
   │
   ▼
keepalive  :20129          connect retry/backoff; streams pipe verbatim once started
   │
   ▼
model router :20128        upstream inference
```

Failure philosophy: connection-level blips are recoverable and absorbed below the turn level
(keepalive retry, crash-guard net); mid-stream breakage stays visible ("Connection error") so
the harness can retry cleanly — no silent corruption.

## 4. Skills execution model

- Progressive disclosure: `SKILL.md` ≤200 lines carries the operating protocol; `references/`
  holds depth; `scripts/` holds runnable, executable tooling.
- `chains_with` declares handoff edges; dream-sensor composes them per turn; the
  chain-orchestrator executes multi-skill pipelines from `.chain.yaml` via
  `scripts/chain-runner.sh`.
- guardian-ai gates dangerous actions across any chain: G1 hard-block → G2 secret-leak →
  G3 scope → G4 tier → G5 verdict, append-only JSONL decision log.

## 5. Publication hygiene (this repo)

- Sanitize-before-push: staged copies scanned for personal names, private-theory branding,
  secret-shaped strings, compiled caches — all must be ZERO before commit.
- Machine audit (yaml parse, name==dir, chains_with ⊆ real ids, referenced files exist,
  80–200 line band) must exit 0 across all skills.
- Local working copies remain untouched; only the sanitized staging tree ships.
