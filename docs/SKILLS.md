# Skills Catalog

37 skills, Anthropic Agent Skills spec (`SKILL.md` frontmatter + optional
`scripts/`, `references/`, `workflows/`). All pass machine validation:

- YAML frontmatter parses; quoted description with trigger keywords
- `name` == directory name
- `chains_with` ⊆ real skill ids, ≤ 3 entries
- Body 80–200 lines (depth goes to `references/`)
- Every referenced file exists on disk
- Zero private-project identifiers, zero secrets (scanned)

Grading combines the mechanical audit with content-density review
(protocol tables, runnable code, worked examples per skill).

## Discipline & reasoning

| Skill | Lines | Grade | Notes |
|---|---|---|---|
| planning | 128 | A | decomposition patterns, plan formats |
| debugging | 127 | A | hypothesis-driven loops, bisection tables |
| exhaustive-crosscheck | 138 | A | cross-verifies via neuro harness pre/post patch |
| breakthrough-overdrive-innovation | 88 | A− | falsification protocol + worked example |
| communication | 111 | A | audience/register matrices |
| guardian-ai | 141 | A | 5-gate guardrail protocol + deep reference doc |
| code-hardener | 116 | A | grounding filter, implementation manifest gate |
| deslop | 200 | A | anti-slop frontend dials + canonical skeletons in references/ |
| testing | 145 | A | pyramid, glue-vs-core strategy table |

## Code & quality

| Skill | Lines | Grade | Notes |
|---|---|---|---|
| refactoring | 103 | A− | safe-move catalog, smell→action table |
| lint-fixer | 122 | A | language-aware py/ts pipelines (scripts included) |
| api | 171 | A | contract-first design, versioning tables |
| architecture | 108 | A− | boundary patterns, tradeoff records |
| performance | 118 | A− | measurement-first checklists |
| python | 155 | A | idiom + packaging + venv workflows |
| effect | 167 | A | Effect-TS service/layer patterns incl. ScopedCache deadlock class |
| frontend | 124 | A | component contracts, a11y gates |
| git | 130 | A | branch policy, history hygiene tables |

## Data & quantum

| Skill | lines | Grade | Notes |
|---|---|---|---|
| data | 144 | A | pipeline hygiene, caching checkpoints |
| quantum | 107 | B+ | pattern classifier harness (real CLI: `--prompt-file`) |
| quantum-smart | 199 | A | execution-verified Qiskit 2.4.1 pattern library |

## Ops & automation

| Skill | Lines | Grade | Notes |
|---|---|---|---|
| devops | 196 | A | CI/CD, deploy safety tiers |
| automation | 135 | A− | job design, idempotency rules |
| security | 122 | A | threat checklist + runnable scan harness |
| onboarding | 97 | B+ | repo-walk framework |
| herdr | 195 | A | multi-agent herding workflows (CLI-native) |

## Meta-tooling

| Skill | Lines | Grade | Notes |
|---|---|---|---|
| pieces-ltm | 96 | A | real SSE handshake + memory persistence scripts |
| model-router | 143 | A | registry of 17 REAL catalog models w/ prices (fabrications purged) |
| customize-opencode | 119 | A− | CMDC mods/BYOK retarget |
| chain-orchestrator | 184 | A | chain state machine + executable runner in scripts/ |
| neuro | 89 | B+ | review-loop entry point; depth via chained skills |
| automated-learning | 106 | A− | taste-capture loops |
| research | 85 | B+ | citation-first search protocol |
| token-predictor | 85 | B+ | context-budget estimation harness |
| youtube-transcript | 86 | A− | transcript extraction + edge-case matrix |
| product | 99 | A− | spec templates, prioritization tables |
| context-compactor | 96 | A | structural metadata compaction (Core Principle framing) |

## Chain graph (chains_with)

```
neuro → code-hardener → lint-fixer → automated-learning   (hardening chain)
debugging ↔ exhaustive-crosscheck ↔ guardian-ai           (verification chain)
breakthrough-overdrive-innovation → {neuro, code-hardener}
quantum-smart → data ; quantum → data
chain-orchestrator → {any}                                (execution umbrella)
```

No phantom ids: every edge terminates at a shipped skill directory.
