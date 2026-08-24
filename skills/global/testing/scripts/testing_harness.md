# testing_harness.py - Test Gap Scanner

`scripts/testing_harness.py` is kept as a lightweight gap scanner: given a prompt/code file, it lists function/class definitions and emits suggested test-case names per function (happy path, edge case, error handling), plus counts of error-path and edge-case signals.

## Usage

```bash
python3 scripts/testing_harness.py --prompt-file candidate_code.py
```

Output: JSON with `test_suggestions`. Use it to draft a coverage checklist, then write real tests per SKILL.md (one behavior per test, AAA, parametrize over cases). Regex-based - it suggests, it does not verify; actual coverage comes from `pytest --cov`.
