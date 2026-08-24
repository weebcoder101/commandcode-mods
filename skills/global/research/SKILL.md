---
name: research
description: "Evidence-first research protocol for any question: scope the question, choose the cheapest sufficient source (local code via grep/glob/read_file, web via web_search/web_fetch, or long-term memory via Pieces LTM MCP), gather before concluding, and synthesize with cited sources and confidence levels. Use when investigating unknown topics, APIs, libraries, error messages, unfamiliar code, or answering 'how does X work / what should we use'. Triggers: research, look up, find out, investigate, compare options, best library, how does this work, docs, benchmark."
metadata:
  version: "2.0.0"
chains_with:
  - onboarding
  - planning
---

# Research - Evidence Before Conclusions

Answer from sources you can cite. No source, no claim.

## The loop

1. **Scope**: write the question as one sentence plus a "done" test ("I can pick between httpx and requests and justify it"). Note the minimum needed to proceed.
2. **Triage** the source tier (table below) - cheapest sufficient first.
3. **Gather**: collect ALL relevant evidence before forming a conclusion; note contradictions instead of skipping them.
4. **Synthesize**: direct answer, key findings, confidence, gaps.
5. **Cite**: every finding carries its source (file path + line, URL + access date).

## Source triage

| Question type | First tool | Then |
|---------------|-----------|------|
| "Where is X in this codebase?" | `grep` / `glob` | `read_file` on hits |
| "How does this module behave?" | tests + `read_file` entry point | git log/blame for why |
| "What does this stdlib/installed API do?" | local `.venv/**/site-packages` source or stubs | official docs via `web_fetch` |
| "What's the current best library for X?" | `web_search` | `web_fetch` docs + changelog; check maintenance signals |
| "Why is this failing?" (error text) | `grep` codebase; then `web_search` exact message in quotes | issue trackers via `web_fetch` |
| "Did we decide this before?" | Pieces LTM (MCP) | git log; then ask |

## Codebase research (CMDC tools)

```
grep  pattern="def compute_"  glob="**/*.py"     -> locate definitions
grep  pattern="compute_price" output_mode=content -n
glob  pattern="src/**/pricing*.py"               -> map module files
read_file path=<hit> offset=<line>               -> read around matches, not whole files
grep  pattern="def test_" path=tests/            -> usage examples = ground truth
```

Order: definitions -> call sites -> tests -> history (`git log -p <file>` explains WHY). Read signatures first, bodies second, only what the question needs.

## Web research

- `web_search`: specific queries beat broad ones - `"libraryname" migration guide 2026`, not "python http". Multiple focused searches over one vague one. Include the year for anything version-sensitive.
- `web_fetch` the primary source: official docs, changelogs, RFCs, PEPs. Never conclude from search snippets alone - snippets are lossy and stale.
- Prefer: official docs > project changelog/release notes > high-signal issues > blog posts. Check publication dates; rank recency for fast-moving ecosystems.
- GitHub without leaving the shell: `gh api repos/{owner}/{repo}` / `gh search code` when available; else `web_fetch` the repo page.

## Long-term memory (Pieces LTM via MCP)

For prior decisions, past discussions, earlier work on these files. Pieces LTM runs as a local MCP server over SSE at `http://localhost:39302/model_context_protocol/2024-11-05/sse`; it requires an `initialize` handshake before tool calls, and tools are invoked as `ask_pieces_ltm`. Full handshake transcript and call examples: [references/ltm-mcp.md](references/ltm-mcp.md). Treat recalled context as a lead to verify against code/git, never as proof.

## Synthesis format

```markdown
**Answer**: <one sentence, directly responsive>
**Evidence**:
1. <finding> - <source: path:line or URL, date>
2. <finding> - <source>
3. <contradiction found and how resolved> - <sources both sides>
**Confidence**: high (2+ independent primary sources agree) | medium (single source or inference) | low (snippet-level only)
**Gaps**: <what remains unknown; what would close it>
```

## Exploration patterns

**Trace a data flow**: find the entry point (route handler, CLI command) -> read it -> follow calls inward with grep -> note each transformation -> find where data persists. Write the chain down: `input -> validate() -> transform() -> persist()`.

**Understand an unfamiliar module**: `__init__.py` public API -> class/function signatures -> one representative test -> core logic of the path you care about -> call sites. Skip the rest until needed.

**Compare N options**: fixed criteria table (maintenance, license, perf, API fit, removal cost) filled per option from primary sources; recommendation follows from the table, not vibes.

## Rules

- Cite everything; never fabricate a source, quote, or API. If you cannot verify it, say so.
- Separate fact (cited), inference (labeled), and speculation (avoid or label).
- Say "the sources don't answer this" when they don't - with what you tried.
- Recency matters: a 2026 answer needs 2025+ sources for anything ecosystem-dependent.
- Stop at "sufficient to act": research ends when the decision can be made, not when the topic is exhausted.

Worked example (library comparison, fully filled in): [references/comparison-example.md](references/comparison-example.md)
