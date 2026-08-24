---
name: onboarding
description: "Repo-orientation protocol for any unfamiliar codebase: README, package manifest, entry points, tests, git log, then environment setup and a running verification. Produces an architecture map in minutes. Use when entering a new repository, resuming after a long break, exploring an unfamiliar module, or answering 'how does this project work / where do I start'. Triggers: onboarding, new repo, new project, first time, get oriented, understand this codebase, how does this work, where is, set up dev environment."
metadata:
  version: "2.0.0"
chains_with:
  - planning
  - research
---

# Onboarding - Orient in Any Repo in 15 Minutes

Fixed protocol, strict order - each stage tells you how to read the next. Never start by opening random files.

## The protocol

| # | Stage | Commands | You learn |
|---|-------|----------|-----------|
| 1 | README + docs | `read_file README.md`; then CONTRIBUTING.md, ARCHITECTURE.md if present | Stated purpose, claimed setup |
| 2 | Package manifest | `read_file pyproject.toml` (or package.json / Cargo.toml) | Real deps, entry points, task runner, tool config |
| 3 | Layout | `glob "**/*.py"` top levels; `ls` src/ | Where things plausibly live |
| 4 | Entry points | grep for `if __name__`, console scripts, app factories | Where execution starts |
| 5 | Tests | `glob tests/**/*.py`; read one test of the core module | Ground truth for behavior |
| 6 | Git history | `git log --oneline -20`; `git log --stat -5` | Active areas, conventions, recent direction |
| 7 | Config/CI | `.github/workflows/`, Makefile, docker-compose | How the project builds and gates itself |
| 8 | Run it | Setup commands from stages 1-2 | The only proof that matters |

## Stage notes

**1. README** - read fully, skeptically. READMEs rot; note every claim to verify later ("run `make dev`" - does `make dev` exist?). AGENTS.md/CLAUDE.md, if present, read next: agent-specific conventions override defaults.

**2. Manifest is the contract.** Python: `[project]` gives name, deps, `[project.scripts]` gives CLI entry points; `[tool.pytest.ini_options]`, `[tool.ruff]`, `[tool.mypy]` show the quality gates and how to run them. The install command lives here too: `pip install -e ".[dev]"` vs `uv sync`. Node: `scripts` block IS the command list.

**3. Layout heuristics**

| Seeing | Inference |
|--------|-----------|
| `src/<pkg>/` + `tests/` | src-layout app/library; package code under src |
| `cmd/` + `internal/` (Go-style) or `app/`, `lib/` | Layered app; entry in cmd, logic in lib |
| `notebooks/` beside `src/` | Research + product split; product logic should be in src |
| Flat scripts | Prototype; treat everything as read-only exploration |

**4. Entry points**

```bash
grep -rn "if __name__ == .__main__.:" --include="*.py" . | head -20
grep -n "scripts\|console_scripts" pyproject.toml setup.cfg 2>/dev/null
grep -rn "Flask(__name__)\|FastAPI(\|app = " --include="*.py" src/ | head
```

Start reading at the entry point and follow calls inward - never start from utils.

**5. Tests as documentation.** Pick the test file for the most central module; it shows real usage of the API better than any docstring. `pytest --collect-only -q | head -30` maps the behavioral surface in seconds.

**6. Git history**

```bash
git log --oneline -20                  # conventions: conventional commits? scope style?
git log --format= --name-only -200 | sort | uniq -c | sort -rn | head   # hot files
git shortlog -sn | head                # who owns what (for questions)
```

**7. Run it (verification gate)**

```bash
pip install -e ".[dev]"      # or whatever stage 2 actually specifies
pytest -x -q                 # green suite = working checkout
ruff check . && mypy src/    # match the project's own gates, not your defaults
```

If setup fails, THAT is your first task - and your first contribution opportunity. Record every deviation between documented and actual commands.

## Produce the orientation note

End every onboarding with a short written map (memory or doc, per audience):

```markdown
# <project> orientation (<date> @ <commit>)
Purpose: <one line>
Entry points: <main module / CLI / server>
Layout: src/<pkg>/core = <...>; tests/ mirrors src
Build/test: <install> | <test cmd> | <lint cmd>
Conventions observed: <commit style, typing strictness, test style>
Hot files: <top 3 by churn>
Open questions: <claims that did not verify>
```

## Long-term memory (Pieces LTM via MCP)

Before asking a human, query prior context. Pieces LTM runs as a local MCP server over **SSE at `http://localhost:39302/model_context_protocol/2024-11-05/sse`** and requires an `initialize` handshake before any tool call. Full handshake + call transcript: [references/ltm-mcp.md](references/ltm-mcp.md). Use for: past decisions and their reasons, prior work on these files, known pitfalls. Treat recalled context as a lead, then verify against the code.

## Rules

- Read before write; run before trusting; verify every doc claim against the manifest and CI config.
- Timebox exploration: 15 minutes to a working map, then start real work. Depth comes from tasks, not from reading everything first.
- Never treat one file as the architecture - triangulate README, manifest, entry points, and tests.
- Do not "improve" anything during onboarding. Note findings; change code only when a task asks for it.
