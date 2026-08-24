---
name: planning
description: "Spec-first planning and task decomposition: requirements clarification, impact analysis, phased implementation plans with per-phase verification, and risk assessment with rollback. Use when starting a non-trivial feature, refactor, migration, or debugging effort - anything spanning multiple files, 100+ lines, or an architectural choice. Triggers: plan, approach, design, architecture decision, how should I, best way to, break down, estimate, roadmap, migration."
metadata:
  version: "2.0.0"
chains_with:
  - architecture
  - git
---

# Planning - Think Before You Code

No code for a non-trivial task before a written plan exists. The plan is the contract: it names the files, the phases, the verification commands, and the way back.

## When this skill fires

| Trigger | Minimum plan |
|---------|--------------|
| 3+ files or 100+ lines touched | Full 5-step process below |
| Ambiguous/underspecified request | Steps 1-2, then re-scope with the requester |
| "How should I... / what's the best way..." | Steps 1-4, recommendation form |
| Migration, schema change, API change | Full process + mandatory rollback section |
| Typo, rename, one-file fix | No plan - just do it |

## The 5 steps

### 1. Clarify requirements (2 min cap)

- Restate understanding in 2-3 sentences. If the requester would not sign it, stop and ask.
- List 3-5 explicit requirements (verbatim where possible) and 2-3 assumptions, flagged as assumptions.
- One clarifying question max, and only if the answer changes the file list. Otherwise proceed and mark the assumption.
- Done looks like: a testable definition of success ("`pytest tests/test_orders.py` passes; API returns 422 on negative qty").

### 2. Impact analysis

Enumerate, concretely - no "etc.":

| Category | How to find it |
|----------|----------------|
| Read (understand first) | `grep -rn "<symbol>" src/` for every touched symbol |
| Create | New modules; note where they belong per project layout |
| Modify | Call sites of changed signatures: `grep -rn "def <name>\|<name>(" src/` |
| Delete | Dead code found on the way; confirm zero references first |
| Tests to add/update | Existing test files for touched modules |
| Config/docs/schema | pyproject, .env.example, README, migrations |
| Behavior risk | Public API surface, persisted data, performance-sensitive paths |

### 3. Phased implementation plan

Numbered, each phase independently verifiable - every phase ends with a runnable check, or it is not a phase:

```markdown
## Plan: <one-line title>

### Phase 1: Foundation
1. <action> -> <expected observable outcome>
Verify: `pytest tests/unit/test_x.py -q`

### Phase 2: Core
2. <action> -> <outcome>
Verify: `pytest tests/integration -q && mypy --strict src/`

### Phase 3: Polish
3. <action>; 4. <action>
Verify: `ruff check . && pytest -q` (full suite green)

### Final validation
- [ ] Full test suite green
- [ ] Lint + types clean
- [ ] Manual check: <exact user-visible behavior to poke>
```

Rules: phases are committable units (maps to the git skill's atomic history); the riskiest phase goes earliest; no phase named "and the rest".

### 4. Risk assessment

| Risk | Likelihood | Impact | Mitigation | Rollback |
|------|------------|--------|------------|----------|
| <what could break> | H/M/L | H/M/L | <guard, test, flag> | <exact undo: revert commit, restore table, toggle flag> |

Mandatory rows: anything touching persisted data, public APIs, or concurrency. A risk without a rollback entry is an unaccepted risk - either add one or descope.

### 5. Present and gate

Show the plan (steps 1-4) to the requester. Wait for approval before executing. During execution, if reality diverges from the plan - a phase's verification fails twice, or scope appears that step 2 missed - STOP, update the plan, re-gate. A stale plan followed diligently is worse than no plan.

## Templates

### Bug-fix plan
```markdown
Root cause: <one sentence, mechanism not symptom>
Fix strategy: <one sentence>
Files: <touch list>
Regression test: <test that fails pre-fix>
Rollback: `git revert <sha>`
```

### Feature plan
```markdown
Goal: <one sentence>
Users: <who benefits, how they touch it>
Success: <observable check>
Components: <new/modified list from step 2>
Data flow: <input -> transform -> output/persistence>
Phases: <from step 3>
Risks: <top 2 rows from step 4>
```

### Refactor plan
```markdown
Target smell: <from refactoring skill's table>
Behavior lock: <tests that must stay green, or characterization tests to write first>
Step sequence: <safety-ladder rungs, one commit each>
Abort criteria: <when to stop and escalate>
```

## Anti-patterns

| Anti-pattern | Symptom | Correction |
|--------------|---------|------------|
| Planning in your head while coding | Phases shift mid-implementation | Write it down; the doc is the deliverable |
| Vague phases ("implement the feature") | No verifiable exit | Every phase gets a command that proves it |
| Skipping impact analysis | Surprise call sites, missed config | The grep table in step 2 is not optional |
| No rollback for risky changes | "We can't undo the migration" | Risk rows without rollback block the plan |
| Plan as ritual, never consulted | Execution drifts silently | Re-gate on divergence; version the plan with the work |
| Big-bang phase | 2000-line PR, unreviewable | Split until each phase is one commit |

Full worked example (feature + migration plan, filled in): [references/plan-templates.md](references/plan-templates.md)
