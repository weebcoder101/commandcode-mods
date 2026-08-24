# Neuro Skill Context

## Configuration

| Variable | Value | Source |
|----------|-------|--------|
| `NEURO_API_KEY` | *(set via environment variable)* | `.env.neuro` or shell env |
| `NEURO_API_BASE_URL` | *(unset — required)* | Any OpenAI-compatible /v1 endpoint |
| Model | *(unset — required)* | Any real catalog id via NEURO_MODEL |

## Harness Location
- `~/.commandcode/skills/neuro/scripts/neuro_harness.py` (single call)
- `~/.commandcode/skills/neuro/scripts/neuro_chain.py` (10-iteration chain)

## Usage

### Prerequisite
```bash
# .env.neuro next to the current repo root (DO NOT COMMIT); chmod 600
echo "NEURO_API_KEY=your_key_here" >> "$HOME/.commandcode/.env.neuro"
chmod 600 "$HOME/.commandcode/.env.neuro"
```

The harness auto-loads `.env.neuro`, refusing world-readable/world-writable files.

### Run
```bash
python3 ~/.commandcode/skills/neuro/scripts/neuro_chain.py \
    --task "review monte carlo output" \
    --file target.py --phase pre_patch
```

## Caveats
- API key via environment only — never hardcode in any file, log, or committed artifact.
- No default model; set `NEURO_MODEL` to a real catalog id.
- Artifacts land in `.neuro/chains/latest/` under the current repo.
