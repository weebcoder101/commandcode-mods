# debugging_harness.py - Prompt Triage Companion

`scripts/debugging_harness.py` is kept as a lightweight triage aid: it keyword-scans a prompt file and maps described symptoms to suspect bug categories (race condition, memory leak, null reference, error handling, type safety, off-by-one, state management) with a first strategy for each.

## Usage

```bash
python3 scripts/debugging_harness.py --prompt-file prompt.txt
```

Output: JSON with matched categories and suggested strategies. Treat it as hypothesis generation ONLY - it names suspects, the SKILL.md loop (reproduce -> isolate -> root cause) is what convicts them. It reads text patterns; it does not execute or analyze real code.
