---
name: breakthrough-overdrive-innovation
description: "Deep-thinking protocol for hard problems: constraint enumeration, inversion analysis, cross-domain transfer, and falsification before commitment. Use when stuck after normal approaches fail, designing something novel, choosing between architectures with real tradeoffs, or when the user asks to think deeper / find a breakthrough / question assumptions. NOT for routine tasks with known solutions. Trigger keywords: breakthrough, stuck, novel approach, think deeper, first principles, question assumptions, innovation."
chains_with: [neuro, code-hardener]
metadata:
  version: "2.0.0"
---

# Breakthrough Overdrive — Falsifiable Deep Thinking

A protocol, not a mood. Output = a decision with a falsification record, not a brainstorm.

## When / When Not

| Use | Skip |
|---|---|
| 2+ failed normal attempts | First attempt, obvious fix exists |
| Architecture choice with real tradeoffs | CRUD work, well-trodden patterns |
| "Impossible" constraints that conflict | When a reference implementation exists — read it first |
| Novel design, no precedent | Debugging (use debugging skill — systematic beats creative) |

## The Five Passes

### 1. Enumerate Constraints (write them down)
List every real constraint with its type: HARD (physics/spec/budget) vs SOFT
(convention/preference/habit). Most "impossible" problems are 2 HARD + 4 SOFT that
were never separated. Attack the SOFT ones first.

### 2. Invert
Ask: *what would guarantee failure?* List the failure modes, then check which ones
the current plan already commits. Inversion catches more than brainstorming because
failure modes are concrete while ideas are vague.

### 3. Cross-Domain Transfer
How is this solved in a DIFFERENT field? (compiler register allocation ↔ scheduling;
epidemiology R0 ↔ viral loops; thermodynamics ↔ information theory.) Name the
source domain explicitly — vague analogy is not transfer. If the mechanism maps,
steal it; if only the vocabulary maps, drop it.

### 4. Generate 3 Candidates
Minimum three, structurally different (not one idea with two costumes). Table them:

| Candidate | Mechanism (how it actually works) | Cost | Falsifiable prediction |
|---|---|---|---|

If you cannot state a falsifiable prediction, it is not a candidate — it is a wish.

### 5. Falsification Pass
For each candidate, answer in order:
- What observation would prove this wrong? (must be checkable NOW, not "someday")
- Cheapest test that could kill it today: command, query, or 20-line spike
- Run the cheapest kill-test BEFORE committing to any candidate

## Output Format

```markdown
Constraints: <n HARD, m SOFT> — soft ones relaxed: <list>
Inversion findings: <failure modes the plan already committed>
Candidates: <table from pass 4>
Kill-test results: <what was run, what died, what survived>
Decision: <candidate> — because <constraint that decided it>
Reversibility: <how to undo if the falsification was wrong>
```

## Worked Example (condensed)

Problem: "API p99 latency doubled after we added caching."

```
Constraints: 2 HARD (<50ms p99 SLO, single Postgres primary) / 3 SOFT (team prefers Redis, existing cache lib, Friday deploy ban)
Inversion findings: cache stampede on TTL expiry already committed; unbounded key cardinality from user-ID suffixes
Candidates: (1) single-flight locks | mechanism: coalesce duplicate fetches | cost: +1 Redis roundtrip | prediction: stampede spikes vanish in Grafana
(2) stale-while-revalidate | mechanism: serve stale, refresh async | cost: bounded staleness | prediction: p99 < SLO within 1 deploy, staleness alert stays green
(3) kill the cache, add covering index | mechanism: query gets fast enough to not need cache | cost: write amplification | prediction: EXPLAIN shows index scan, cache hit-rate metric flatlines
Kill-test results: EXPLAIN on top-3 queries showed seq scans → index test ran first, cut p95 61%
Decision: candidate 3 — because the SOFT constraint 'we prefer Redis' was masking a missing index
Reversibility: DROP INDEX CONCURRENTLY; cache layer untouched during test
```

## Anti-Patterns

| Tell | Why it fails |
|---|---|
| One "obviously best" candidate | No falsification happened — that's conviction, not analysis |
| Analogy without mechanism | Vocabulary transfer produces plausible nonsense |
| "Think outside the box" with no constraint list | The box IS the constraint list; skipping it = random walk |
| Falsification deferred to "after we build" | That's production testing, not thinking — most expensive kind |
| Brainstorm dump with no decision | The protocol ends in a decision or it didn't run |
