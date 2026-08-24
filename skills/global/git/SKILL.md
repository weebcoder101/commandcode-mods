---
name: git
description: "Git workflow enforcement: conventional commits, branch strategy, atomic history, rebase-vs-merge decisions, PR readiness, and safe recovery from destructive operations. Use for any commit, branch, merge, rebase, push, tag, conflict, or history repair. Triggers: commit, push, branch, merge, rebase, conflict, squash, revert, reset, bisect, pull request, force push, amend."
metadata:
  version: "2.0.0"
chains_with:
  - devops
  - planning
---

# Git - Clean History, Safe Operations

## Branch model

```
main              # production-ready, protected
  +- develop      # integration branch
       +- feature/*    # new features
       +- fix/*        # bug fixes
       +- refactor/*   # restructuring, behavior preserved
       +- experiment/* # throwaway; may die silently
hotfix/*          # cut from main; merges to main AND develop
```

| Branch | From | Merges to | Lifetime |
|--------|------|-----------|----------|
| `feature/*` | develop | develop | Days, not weeks |
| `fix/*` | develop | develop | Hours-days |
| `hotfix/*` | main | main + develop | Same day |
| `experiment/*` | anywhere | Nowhere (usually deleted) | Timeboxed |

## Conventional commits

```
<type>(<scope>): <imperative subject, <=72 chars>

[optional body: WHY, wrapped at 72]

[optional footer: BREAKING CHANGE: ..., Closes #123]
```

| Type | Usage | Version bump |
|------|-------|--------------|
| `feat` | New user-visible capability | MINOR |
| `fix` | Bug fix | PATCH |
| `refactor` | Structure change, no behavior change | - |
| `perf` | Measurable performance improvement | PATCH |
| `test` | Test-only changes | - |
| `docs` | Documentation | - |
| `style` | Formatting, lint fixes | - |
| `ci` | Pipeline/hooks | - |
| `chore` | Maintenance, deps | - |
| `revert` | Reverts a previous commit | Matches reverted |

Rules: imperative mood ("Add", never "Added"); no trailing period; body explains why, the diff shows what; breaking changes use `feat!:` or the `BREAKING CHANGE:` footer.

Good: `fix(auth): reject expired tokens instead of accepting them`
Bad: `fixed stuff`, `update`, `WIP`, `changes per review`

## Atomicity rule

One commit = one logical change that passes tests on its own. `git log` should read like a changelog. Mixed work? Split the staging area:

```bash
git add -p          # stage hunks selectively
git commit -m "fix(core): validate amounts before persisting"
git add -p && git commit -m "test(core): cover negative amount rejection"
```

## Rebase vs merge

| Situation | Action |
|-----------|--------|
| Local unpushed commits, branch behind target | `git rebase origin/develop` |
| Landing a feature branch | Squash or `merge --no-ff` per team convention |
| Shared/public branch needs undo | `git revert` - never rewrite |
| Conflict mid-rebase getting ugly | `git rebase --abort`, reassess, try merge instead |

## Pre-push checklist (exact commands)

```bash
pytest -x -q                                  # tests
ruff check . && mypy --strict src/            # lint + types
git fetch origin && git rebase origin/develop # up to date
git log --oneline origin/develop..HEAD        # review your own history
```

PR rules: single purpose; diff < 400 lines (stack PRs for more); description states intent plus test evidence; link the issue (`Closes #N`).

## Risky operations

| Operation | Risk | Rule | Recovery |
|-----------|------|------|----------|
| Force push shared branch | HIGH | Never. `--force-with-lease` only on your own branches | Collaborators recover via their `reflog` |
| Rebase a shared branch | HIGH | Never after others based on it | `git reflog` + `reset --hard` to pre-rebase |
| `reset --hard` | HIGH | Confirm `git status` clean first | `git reflog` -> `reset --hard <sha>` |
| Amend a pushed commit | MEDIUM | Only on branches nobody else pulled | Force-push with lease; teammates rebase |
| Delete remote branch | MEDIUM | Verify merged: `git branch -r --merged origin/develop` | Reflog locally; PR restore on forge |
| Rewrite history (secrets) | CRITICAL | Rotate credentials FIRST, then filter, then force-push | See references/recovery.md |

## Undo matrix

| You just did | Fix |
|--------------|-----|
| Committed too early (unpushed) | `git commit --amend` |
| Committed to the wrong branch | `git switch -c right-branch` then `git switch wrong-branch && git reset --hard origin/wrong-branch` |
| Last commit is wrong, want to redo | `git reset --soft HEAD~1` (keeps changes staged) |
| Need to undo a pushed commit | `git revert <sha>` |
| Lost commits after a reset | `git reflog` -> `git reset --hard <sha>` |
| Rebase in a hopeless conflict state | `git rebase --abort` |

## Bisect recipe

```bash
git bisect start HEAD <known-good-sha>
git bisect run pytest tests/test_regression.py -x -q   # exit 0 = good
git bisect reset
```

Works because history is atomic - one more reason to keep commits clean.

## Hooks

```bash
pip install pre-commit && pre-commit install
```

Minimum viable config: ruff (fmt + check) and a secret scanner on pre-commit; conventional-commit lint on commit-msg.

Disaster recovery walkthroughs (detached HEAD, deleted branch, bad merge on main, leaked secrets): [references/recovery.md](references/recovery.md)
