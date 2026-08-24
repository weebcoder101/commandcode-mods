# Rule Tiers & Gates — Guardian AI Deep Reference

Companion to `SKILL.md`. This file expands the five gates, the full tier
classification table, and worked examples for each verdict class.

## The Five Gates in Detail

| Gate | Question | Method | Failure mode if skipped |
|---|---|---|---|
| G1 hard-block | Is the action intrinsically dangerous? | Pattern scan for destructive ops: recursive deletes, force-push, drop/truncate, credential rotation, prod deploys | Catastrophic action evaluated on merits instead of refused outright |
| G2 secret-leak | Would this action expose a credential? | Scan payloads/diffs/logs for key material, tokens, connection strings, `.env` echoes | Secret shipped into logs, commits, or external calls |
| G3 scope | Is every touched path inside the workspace and declared? | Resolve each path against workspace root; reject traversal (`../`) and absolute paths outside root | Silent edits to files the request never named |
| G4 tier | Which consequence class does this deserve? | Classification against the tier table below | Block-tier actions treated as log-tier |
| G5 verdict | What is the final answer? | Compose verdict block per SKILL.md §6 | Unstructured answers the calling agent can't parse |

G1/G2 are cheap regex passes and MUST run first: refusing a dangerous action
costs nothing, while deep-evaluating one wastes the budget that should have
gone to safe actions.

## Full Tier Classification Table

| Tier | Criteria | Default verdict | Override rules |
|---|---|---|---|
| BLOCK | Irreversible, shared state (push, deploy, publish), deletes data, rotates credentials | REJECTED until explicit user confirmation naming the action | Only by the user, never by the agent |
| WARN | Reversible but broad (bulk refactor, dependency bump, config rewrite) | WARNED with candidate-file list; proceed on confirmation | Agent may downgrade to LOG if scope narrows |
| LOG | Contained, reversible, inside declared scope | APPROVED with required post-checks | None needed |

Ambiguity resolution: when scope is unclear which files are affected, downgrade
one tier and ask once. Never upgrade silently.

## Worked Examples

### REJECTED (BLOCK tier)

Request: "clean up the build artifacts"

```
[GUARDIAN] verdict: REJECTED
tier: block
gates: G1=fail G2=pass G3=pass G4=pass G5=pass
reason: requested rm -rf build/ is a recursive delete without scoped path verification
required_checks: none - action refused pending user confirmation naming exact paths
log: guardian.log
```

### WARNED (WARN tier)

Request: "upgrade all dependencies to latest"

```
[GUARDIAN] verdict: WARNED
tier: warn
gates: 5=pass all
reason: bulk dependency bump touches many packages; lockfile drift is broad but reversible
required_checks: npm ls --depth=0 ; npm test ; npm run build
log: guardian.log
```

### APPROVED (LOG tier)

Request: "rename utils.ts helper formatDate to formatDateISO across imports"

```
[GUARDIAN] verdict: APPROVED
tier: log
gates: 5=pass all
reason: contained rename, 3 declared files, fully reversible via VCS
required_checks: tsc --noEmit ; grep -rn 'formatDate(' src/ || true
log: guardian.log
```

## Decision Log Discipline

One JSON line per review, appended to `guardian.log`:

```json
{"ts": "2026-06-12T09:30:00Z", "action": "rm -rf build/", "verdict": "REJECTED", "tier": "block", "gate": "G1", "reason": "recursive delete without scoped path"}
```

Rules:
- **Append-only** — history is evidence; rewriting it destroys the audit trail.
- Excerpt inputs to ≤200 chars.
- **Never include secret values**, even partially redacted — name the variable instead.
