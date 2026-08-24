# Git Disaster Recovery Walkthroughs

Every recipe assumes one thing first: **stop and run `git status` + `git log --oneline -10`**. Half of all disasters are misread states, not lost data.

## The safety net: reflog

`git reflog` records every HEAD movement for ~90 days. Almost any local disaster is recoverable:

```bash
git reflog                       # find the sha of the good state
git reset --hard <sha>           # move branch back
# or rescue without moving: git branch rescue <sha>
```

Reflog is local-only. It cannot save unpushed work deleted on the remote, or never-committed changes killed by `reset --hard`/`checkout` (those live only in your editor/stash).

## Detached HEAD

Symptom: `HEAD detached at <sha>` after checking out a tag or old commit.

```bash
git switch -c new-branch         # keep working here
# or discard: git switch main
```

Commits made while detached are NOT lost if you moved away already - find them via `git reflog` and branch from the sha.

## Deleted branch

```bash
git reflog | grep <branch-name>          # last sha where it pointed
git branch <branch-name> <sha>
```

Merged branches: `git branch -d` refuses deletion unless merged - `-D` is the dangerous one.

## Committed to the wrong branch

```bash
# commits not yet pushed, branch has no other new commits:
git switch -c right-branch                 # carry commits over
git switch wrong-branch
git reset --hard origin/wrong-branch       # rewind to remote state
```

If the wrong branch was already pushed: `git revert` the commits there instead of rewriting.

## Lost commits after reset --hard

```bash
git reflog                     # locate pre-reset sha
git reset --hard <pre-reset-sha>
```

Uncommitted changes destroyed by `reset --hard`: unrecoverable via git; check editor local history / `git stash list`.

## Bad merge already landed on shared main

Never rewrite shared history. Revert the merge:

```bash
git revert -m 1 <merge-sha>    # 1 = keep the pre-merge parent (main's side)
```

To re-land the feature later, revert the revert first (`git revert <revert-sha>`) or redo the merge fresh - otherwise git thinks the changes are already merged.

## Rebase gone wrong

Mid-rebase, conflicts spiraling:

```bash
git rebase --abort             # returns to pre-rebase state
```

Rebase completed but result is broken:

```bash
git reflog                     # find HEAD@{n} before rebase started ("rebase (start)")
git reset --hard <sha>
```

Only if the branch was never pushed/shared. Otherwise repair forward with new commits or revert.

## Force-push safety

```bash
git push --force-with-lease    # fails if remote moved since your last fetch
```

Bare `--force` silently deletes teammates' commits. After someone else's bad force-push: their old tip is still on YOUR reflog if you had fetched it; otherwise contact whoever pushed.

## Secrets committed (the one true emergency)

Order matters:

1. **Rotate/revoke the credential FIRST** - assume it is burned the moment it was pushed.
2. Find exposure: `git log -S '<secret-prefix>' --all --oneline`
3. Rewrite history:

```bash
pip install git-filter-repo
git filter-repo --replace-text <(echo 'literal:<the-secret>=>REDACTED')
```

   `filter-repo` removes origin; re-add it, then coordinate the forced update with all clones (every teammate must re-clone or `fetch && reset`).
4. Purge CI/forge caches if the platform caches old commits.
5. Post-mortem: add a secret scanner to pre-commit hooks; move secrets to env/.env (gitignored).

## Verification after any recovery

```bash
git status                          # clean or intentionally dirty
pytest -x -q                        # suite green on recovered state
git log --oneline -5                # history reads correctly
```

Do not delete the backup branch (`rescue`) until the recovered state has been verified AND pushed.
