# Command Code Mods

Community-shared mods, skills, and workflow configs for [Command Code](https://commandcode.ai) — a coding agent platform.

## What's Inside

```
.commandcode/
  AGENTS.md          — Full agent harness config (CMDC port of DreamCode AGENTS.md)
  skills/            — 34 skill modules (each with SKILL.md + optional scripts/workflows)
  taste/             — Transparent per-project taste preferences

AGENTS.md            — Root-level agent config (branch policy, Dream Gate, Kaggle rules, Effect patterns)
settings.json        — CMDC permission defaults
dreamcode.jsonc      — Provider configs (Command Code Anthropic, OmniRoute with 100+ models)
```

## Skills (34)

| Skill | Description |
|-------|-------------|
| `api` | API design patterns, REST conventions |
| `architecture` | System design and architectural patterns |
| `automation` | Trigger-driven automation pipelines |
| `automated-learning` | Sensor violation logging |
| `breakthrough-overdrive-innovation` | Innovation harness |
| `chain-orchestrator` | Sensor gate, classifier, enforcer, orchestrator |
| `code-hardener` | Two-pass neuro chain, logic filter, implementation gate |
| `communication` | Communication harness |
| `context-compactor` | Compaction protocol and harness |
| `data` | Data science and statistical analysis |
| `debugging` | Debugging harness and protocol |
| `devops` | Docker, CI/CD, deployment |
| `effect` | Effect v4 / effect-smol patterns |
| `exhaustive-crosscheck` | Crosscheck protocol, self-evolution, cursor decomposition |
| `frontend` | React, TailwindCSS, Vite standards |
| `git` | Git workflow patterns |
| `guardian-ai` | Guardian AI harness |
| `lint-fixer` | Lint fixer harness |
| `model-router` | Model routing and registry |
| `neuro` | Neuro harness and chain |
| `onboarding` | Project onboarding and orientation |
| `performance` | Performance optimization |
| `pieces-ltm` | Pieces LTM persistence |
| `planning` | Planning harness |
| `product` | Product harness |
| `python` | Python harness |
| `quantum` | Quantum computing POC standards |
| `quantum-smart` | Smart quantum patterns |
| `refactoring` | Refactoring harness |
| `research` | Research methodology |
| `security` | Security patterns |
| `testing` | Testing harness |
| `token-predictor` | Token prediction |
| `youtube-transcript` | YouTube transcript extraction |

## Provider Configs

### Command Code (Anthropic)
- Models: Claude Sonnet 5, Opus 5, Haiku 4.5, and more
- API: `https://api.commandcode.ai/provider`

### OmniRoute
- 100+ models including free tiers (DeepSeek V4 Flash, MiMo V2.5, Hy3)
- Auto-routing pools: coding, fast, cheap, reasoning, chat
- Local endpoint: `http://localhost:20128/v1`

## Installation

Copy the relevant files into your Command Code config directory:

```bash
# Skills
cp -r skills/* ~/.commandcode/skills/

# Taste
cp -r taste/* ~/.commandcode/taste/

# Agent config
cp AGENTS.md ~/.commandcode/AGENTS.md

# Provider config (merge into your dreamcode.jsonc)
cp dreamcode.jsonc ~/.opencode/dreamcode.jsonc
```

## License

MIT
