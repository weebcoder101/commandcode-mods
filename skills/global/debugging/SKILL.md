---
name: debugging
description: "Systematic fault isolation: reproduce reliably, binary-search the failure space, prove the root cause, apply the minimal fix, lock it in with a regression test. Covers flaky tests, environment drift, race conditions, memory leaks, and git bisect. Use when anything behaves unexpectedly - test failures, crashes, wrong output, hangs, regressions, production incidents, or 'works on my machine'. Triggers: bug, error, crash, fails, broken, hang, flaky, intermittent, regression, stack trace, exception."
metadata:
  version: "2.0.0"
chains_with:
  - code-hardener
  - testing
---

# Debugging - Evidence Over Intuition

Do not guess and do not change random things. Every edit is an experiment testing a written hypothesis; every hypothesis comes from observed evidence.

## The loop

| Phase | Time budget | Exit criterion |
|-------|-------------|----------------|
| 1. Reproduce | 10% | Failure fires on demand from a saved command |
| 2. Isolate | 40% | Smallest input that still fails |
| 3. Root cause | 30% | One-sentence causal explanation |
| 4. Fix | 10% | Minimal change merged with its regression test |
| 5. Verify | 10% | Repro passes, full suite green |

## 1. Reproduce

1. Capture exact steps, inputs, versions: `python --version && pip freeze | grep <pkg>`, OS, env vars.
2. Encode it as a single runnable command or failing test - if you cannot run it, you cannot claim you fixed it.
3. Non-deterministic? Build a loop harness before touching code:

```bash
# run 200x, stop on first failure; seed captured for replay
for i in $(seq 1 200); do
  SEED=$i pytest tests/test_flaky.py -x -q || { echo "failed with SEED=$i"; break; }
done
```

4. Write expected vs actual in one line each. Divergence is the observable you chase.

## 2. Isolate

- **Binary search everything**: 1000-line file -> probe line 500. Pipeline -> dump intermediate state between stages. History -> `git bisect`. Call stack -> break at the deepest frame with correct data.
- **Diff working vs broken**: same code, different machine? Diff `pip freeze`, env (`env | sort`), config files, data schema. Same input, different result means hidden state.
- **Delete until fixed**: comment out halves; when the bug vanishes, whatever you just removed contains it. Add back piecewise.
- **Verify assumptions mechanically**: insert `assert`/`print(repr(x))` at boundaries - repr exposes trailing whitespace, sneaky Nones, wrong types that log output hides.

```python
import itertools
for i, chunk in enumerate(itertools.islice(pipe(source), 100_000)):
    if bad(chunk):
        print(f"first bad chunk #{i}: {chunk!r}")
        break
```

## 3. Root cause

Fill in exactly this sentence before fixing: `<trigger> causes <component> to <wrong action>, because <mechanism>, producing <symptom>`. "The code is broken" or "race condition somewhere" is not a root cause. If you cannot write the sentence, return to isolation.

## 4. Fix

Smallest change that removes the mechanism - not the symptom. Guarding against a bad caller while the callee still accepts garbage is a patch, not a fix; fix where the invariant belongs, harden the rest later. Ship fix + regression test in the same commit:

```python
def test_issue_142_division_by_zero_on_empty_batch():
    # failed before the fix: ZeroDivisionError
    assert summarize([]) == {"count": 0, "mean": None}
```

## 5. Verify checklist

- [ ] Original repro command now exits 0
- [ ] New regression test present and named after the failure
- [ ] Full suite green: `pytest -x -q`
- [ ] Lint/types clean: `ruff check . && mypy --strict src/`
- [ ] No leftover debug scaffolding (`grep -rn "breakpoint()\|print(\"DEBUG" src/`)
- [ ] Similar bugs elsewhere? `grep -rn "<bad pattern>" src/`

## Symptom -> root cause -> fix

| Symptom | Likely root cause | First checks |
|---------|-------------------|--------------|
| Wrong value, no crash | Off-by-one, stale cache, wrong unit | Boundary indices; `repr()` of inputs; last writer of the variable |
| Crash with TypeError/None | Missing guard, optional chain, changed signature | Traceback's deepest frame; recent signature changes |
| Hang | Deadlock, unawaited coroutine, blocking I/O in event loop | py-spy dump; thread states; missing `await` |
| Slow | O(n^2) loop, N+1 queries, sync I/O | cProfile cumulative top 10; query count |
| Memory grows | Unclosed handles, growing global cache, reference cycle | tracemalloc snapshots; len() of caches over time |
| Intermittent/flaky | Race, unordered set/dict iteration, time/locale dependence, shared fixture state | Loop harness with seeds; freeze time; run solo vs parallel |
| Works locally, fails in CI | Env/version/data drift, timezone, path separators | `pip freeze` diff; print platform paths; fixture data differences |
| Only in production | Config, scale, real data shapes, permissions | Compare config; reproduce with prod-shaped sample data |
| Broke after deploy | Recent change | `git log -p <file>`; bisect the tag range |

## Python toolbelt

```bash
python -m pdb script.py                 # interactive debug
python -m cProfile -o prof.out script.py && python -m pstats prof.out
py-spy dump --pid <PID>                 # what is a hung process doing right now
py-spy top --pid <PID>                  # live sampling profile
python -X faulthandler script.py        # traceback on hard crash
python -m trace --trace script.py | head -100   # line-level execution
pytest --lf -x                          # rerun only last failures
```

Inside code prefer `breakpoint()` (honors PYTHONBREAKPOINT) over scattered prints; remove it before committing.

## Bisect a regression

```bash
git bisect start HEAD <known-good-sha>
git bisect run pytest tests/test_regression.py -x -q     # exit 0 = good
git bisect reset                                          # ALWAYS afterwards
```

Requires atomic history - one more reason for clean commits.

## Anti-patterns

| Failure mode | Why it hurts | Do instead |
|--------------|--------------|------------|
| Shotgun editing ("tried changing X, Y, Z") | Adds bugs; destroys the signal you need | One hypothesis per experiment, revert between runs |
| Fixing the symptom (catch-and-swallow at the crash site) | Bug resurfaces elsewhere, silently | Fix the mechanism; add the regression test |
| Debugging without reproduction | Cannot verify anything | Invest in the repro harness FIRST |
| Print-spam without hypotheses | Noise drowns signal | Targeted probes at isolation boundaries |
| Declaring victory on "it seems to work" | Intermittents recur in prod | Repro command x N iterations, all green |
| Ignoring a flake by retrying | Hides a real defect | Quarantine with `@pytest.mark.xfail(reason=...)` + file the issue |

Prompt triage companion (maps described symptoms to suspect categories): [scripts/debugging_harness.md](scripts/debugging_harness.md)
