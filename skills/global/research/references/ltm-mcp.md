# Pieces LTM via MCP - Quick Reference

Pieces Long-Term Memory runs locally as an MCP server. Transport: **SSE**. Endpoint: `http://localhost:39302/model_context_protocol/2024-11-05/sse`. Protocol version: 2024-11-05. An `initialize` handshake is REQUIRED before any tool call.

## Handshake sequence

1. **Open the SSE stream** (GET on the endpoint). The server emits an `endpoint` event containing the session's POST URL.
2. **POST `initialize`** to that URL; read the response from the SSE stream.
3. **POST `notifications/initialized`** (no response expected).
4. Call tools via POST; results arrive on the SSE stream.

## Minimal curl check

```bash
# terminal 1: hold the stream open, note the endpoint event URL
curl -N http://localhost:39302/model_context_protocol/2024-11-05/sse

# terminal 2 (SESSION_URL = the url from the endpoint event):
curl -X POST "$SESSION_URL" -H "Content-Type: application/json" -d '{
  "jsonrpc": "2.0", "id": 1, "method": "initialize",
  "params": {"protocolVersion": "2024-11-05",
             "capabilities": {},
             "clientInfo": {"name": "cmdc", "version": "1.0"}}}'
curl -X POST "$SESSION_URL" -H "Content-Type: application/json" \
  -d '{"jsonrpc": "2.0", "method": "notifications/initialized"}'
curl -X POST "$SESSION_URL" -H "Content-Type: application/json" -d '{
  "jsonrpc": "2.0", "id": 2, "method": "tools/call",
  "params": {"name": "ask_pieces_ltm",
             "arguments": {"query": "decisions about <current project> authentication"}}}'
```

In an MCP-capable client, connect once per session and then call `ask_pieces_ltm` directly.

## Failure modes

| Symptom | Cause | Fix |
|---------|-------|-----|
| Connection refused on :39302 | Pieces OS/app not running | Start it, retry |
| Tool call errors with "not initialized" | Skipped handshake | Reconnect; complete initialize + initialized notification |
| Empty/irrelevant recall | Query too narrow or memory cold | Broaden query; fall back to git log + asking the user |
