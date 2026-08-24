---
name: automated-learning
description: "Self-evolution engine — captures what worked, what failed, and what to change after every non-trivial run. Produces routing patches, registry hygiene checks, and a paste-ready Learning Note for run_log.jsonl. Use after any non-trivial task completes, after routing errors (wrong skill selected), after verification failures (tests/lint/constraints unmet), or when YAML frontmatter parse failures are suspected. Triggers: post-run review, learning note, self-evolution, routing patch, registry audit."
chains_with: [exhaustive-crosscheck, pieces-ltm]
metadata:
  version: 2.0
---

# Automated Learning — Self-Evolution Engine

## Purpose

Make the agent harness improve itself continuously without manual prompting. After every non-trivial task, capture learning signals, produce routing patches, and emit a paste-ready Learning Note for the evolution log.

## When to Trigger

- After any non-trivial execution completes (multi-file change, chain of 2+ skills, or any failure)
- After any routing error: wrong skill selected, missing skill, alias mismatch
- After any verification failure: tests, lint, type checks, or constraints not met
- After any YAML frontmatter parse failure is suspected

Skip for trivial runs: single-file typo fixes, formatting-only changes, one-line lint fixes.

## Step 1 — Capture Signal

Extract exactly three bullets:

| Field | Rule | Bad | Good |
|-------|------|-----|------|
| What worked | Name the exact tool/command/pattern that succeeded | "search worked" | "`glob **/*.test.ts` found all test files in one call" |
| What failed | Name the exact tool/command/pattern that broke + the error | "lint failed" | "`ruff check` exit 1 on `src/api.py:42` — unused import" |
| What to change | One specific rule/mapping/constraint to adjust | "be careful" | "Map alias `hardener` → canonical id `code-hardener`" |

## Step 2 — Produce Routing Patch

Plain English, exactly three items:

1. **ADD**: one new routing rule ("If user says 'git-workflow', map to canonical id `git`")
2. **REMOVE/WEAKEN**: one existing rule that caused the failure
3. **ALIAS**: one new alias mapping (`"hardener" → code-hardener`)

If no failure occurred, emit a positive confirmation instead: `mistake: none`, plus one rule worth promoting from this run.

## Step 3 — Registry Hygiene Checklist

Run against the current repo's skill registry:

```bash
# name field must equal directory name; description must be quoted
for f in ~/.commandcode/skills/*/SKILL.md; do
  d=$(basename $(dirname "$f"))
  python3 -c "import yaml,sys; d=yaml.safe_load(open(sys.argv[1]).read().split('---')[1]); assert d['name']=='$d', f\"name mismatch: {d['name']} != $d\"" "$f" \
    || echo "BROKEN: $f"
done
```

- [ ] All `description:` strings are double-quoted (unquoted strings break on `:`)
- [ ] `name:` equals directory name exactly
- [ ] Every `chains_with` id exists in the registry
- [ ] No orphan directories (directory without SKILL.md)

## Step 4 — Emit Learning Note

Output a section titled `Learning Note (paste into run_log.jsonl)` containing ONE JSON object:

```json
{
  "timestamp_utc": "<ISO 8601 UTC>",
  "prompt_excerpt": "<first 120 chars>",
  "chain": ["<skills in execution order>"],
  "chain_length": <int>,
  "outcome": "success | failed | partial",
  "mistake": "<what went wrong, or 'none'>",
  "fix_rule": "<the ADD rule from Step 2>",
  "was_ltm_available": true,
  "lint_exit_clean": true,
  "files_changed": ["<path>"],
  "pieces_written": true,
  "key_decisions": ["<decision>"],
  "registry_hygiene": {"yaml_quoted": true, "name_directory_match": true, "no_orphans": true},
  "notes": "<free text>"
}
```

Field rules:

| Field | Rule |
|-------|------|
| `timestamp_utc` | Canonical. Never write `timestamp_local`. |
| `pieces_written` | MUST be verified against actual persistence (e.g. `evolution/pieces_writes.jsonl`), never assumed |
| `outcome: partial` | When some validation passed but blockers remain |
| `mistake: unidentified` | When the failure cause cannot be pinned — note the ambiguity |

## Failure Modes

| Failure | Action |
|---------|--------|
| Can't identify what failed | `mistake: "unidentified"` + note the ambiguity in `notes` |
| YAML parse failure suspected | Set `registry_hygiene.yaml_quoted: false`, include offending file in `notes` |
| Skill name mismatch detected | Put the mismatch in `fix_rule` verbatim |
| No errors occurred | `mistake: "none"` + promote one positive pattern into `fix_rule` |
| Persistence claimed but unverifiable | `pieces_written: false` + flag as violation in `notes` |

## Integration

The Learning Note appends to the current repo's evolution log (default `.neuro/chains/latest/run_log.jsonl` or wherever the repo keeps its evolution log). Chain position: last step after [context-compactor](../context-compactor/SKILL.md) / lint-fixer / code-hardener chains complete.
