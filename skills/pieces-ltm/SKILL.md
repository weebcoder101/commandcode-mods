---
name: pieces-ltm
description: 'Pieces Long-Term Memory integration — persists skill-chain results and
  retrieves past context via the Pieces MCP server (SSE at localhost:39302). Auto-persist
  after every non-trivial operation (4+ skills fired or 1+ files modified); query
  LTM before starting work that may have history (past bugs, prior decisions, meeting
  context). Triggers: remember this, save to memory, what did we do before, pieces,
  LTM, persist decision, recall.'
metadata:
  version: 2.0
---

# Pieces LTM Skill

## Purpose

Persist every non-trivial chain result to Pieces Long-Term Memory, and retrieve prior context before repeating solved problems.

```
Chain output → classify → create_pieces_memory (MCP over SSE) → LTM
Future prompts → ask_pieces_ltm / full-text search → enriched context
```

## Codex Connectivity

Codex is configured to launch Pieces through `mcp-remote` as a stdio MCP server:

```toml
[mcp_servers.pieces-ltm]
command = "mcp-remote"
args = ["http://localhost:39302/model_context_protocol/2024-11-05/sse", "--allow-http", "--transport", "sse-only"]
```

There is no `enabled_tools` or `disabled_tools` allowlist, so every tool exposed by the Pieces MCP server is available. The Pieces app must be running on `localhost:39302` before a Codex session can initialize the server.

## MCP over SSE (Fallback And Direct Clients)

Endpoint: `http://localhost:39302/model_context_protocol/2024-11-05/sse`

The server requires an initialize handshake per session:

1. `GET .../sse` — hold the stream open; the first `event:` on it carries a `/messages?sessionId=...&token=...` URL
2. POST all JSON-RPC messages to THAT sessioned URL (never back to `/sse`)
3. Responses arrive asynchronously on the open SSE stream

```bash
# Health probe (server up?)
curl -s -N --max-time 3 http://localhost:39302/model_context_protocol/2024-11-05/sse | head -5
# Expect a data: line containing /messages?sessionId=...&token=...
```

Handshake sequence: POST `initialize` (protocolVersion `2024-11-05`) → read result on SSE → then `tools/call`. The bundled harness implements all of this:

```bash
python3 ~/.codex/skills/pieces-ltm/scripts/pieces_persist.py stats      # no-op if Pieces down
echo '{"task":"test write","outcome":"success"}' | python3 ~/.codex/skills/pieces-ltm/scripts/run.py --prompt-file /dev/stdin
```

## MCP Tools

| Tool | Purpose | Key args |
|------|---------|----------|
| `ask_pieces_ltm` | Query LTM in natural language | `question` |
| `ask_memory` / `search_memory` | Primary long-term/work-history recall | question / filters |
| `create_pieces_memory` | Persist a memory | `summary_description` (one-liner), `summary` (markdown body), `project` (abs path), `files` (abs paths), `externalLinks` |
| Full-text and vector search tools (all `*_full_text_search` and `*_vector_search` tools) | Search events, summaries, annotations, people, conversations, materials, websites, tags, hints | query + filters |
| Snapshot/batch tools (all `*_snapshot` and `*_batch_snapshot` tools) | Fetch stored records by ID | IDs |
| Auxiliary tools | Calendar, browser history/activity, filesystem search/read, temporal extraction | provider / path / query |

The live Pieces server exposes 69 tools as of 2026-09-02. Use the exact tool schema exposed by the live Codex MCP connection rather than assuming the table above is exhaustive.

## Auto-Persistence Rules (MANDATORY)

Every non-trivial run (chain of 4+ skills OR ≥1 file modified) MUST end with one `create_pieces_memory` call. If Pieces is unreachable, log the miss to the repo's evolution log and continue — never silently skip and never fabricate a success.

| Type | When to Persist | Retention |
|------|----------------|-----------|
| `standup` | Daily progress summary | 30 days |
| `decision` | Architecture/design choice with rationale | Permanent |
| `breakthrough` | Novel solution found after search failed | Permanent |
| `bugfix` | Bug resolved after real debugging effort | 90 days |
| `learn` | Pattern discovered worth reusing | Permanent |
| `incident` | Production issue + root cause + fix | Permanent |

Classification rule (auto-classify unless user says otherwise): text mentions fix/bug/error → `bugfix`; decided/chose/architecture → `decision`; novel/first-time → `breakthrough`; learned/pattern/discovered → `learn`; incident/outage/production → `incident`; else `standup`.

### Memory shape

- `summary_description`: `"[BUGFIX] <task> — <outcome>"` (searchable one-liner)
- `summary` markdown body: task, outcome, timestamp UTC, files changed, key decisions, metrics
- `project`: absolute repo path; `files`: absolute paths of touched files
- `externalLinks`: URLs referenced during work (PRs, docs, tickets)

## Retrieval Patterns

| Pattern | Query example | Use when |
|---------|--------------|----------|
| Recent context | "work summary this week" | Session start, standup prep |
| Topic deep-dive | "Monte Carlo implementation" | Re-entering an old subsystem |
| Decision history | "Flask FastAPI decision" | Relitigating an old choice |
| Bug history | "numpy bool_ serialization error" | Seeing an error you may have seen before |

Before any bug fix: search the exact error message first. Before any architecture change: search `<thing> decision`.

## Failure Modes

| Failure | Action |
|---------|--------|
| SSE endpoint refuses connection | Pieces app not running — report, log miss, continue without persistence |
| Handshake returns no session event | Server version mismatch — verify URL year/month segment matches installed Pieces |
| Write succeeds but unverified | Treat as NOT persisted; check for confirmation in MCP result before claiming success |
| Search returns irrelevant hits | Tighten query with type filter + exact error strings, not paraphrases |

## References

- Effect-TS service variant: [references/effect-service.md](references/effect-service.md)
- Pieces: https://pieces.app — MCP spec: https://modelcontextprotocol.io
