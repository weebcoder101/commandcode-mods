# Effect-TS Service Variant

For TypeScript codebases already using Effect, wrap the MCP client as a service instead of shelling out to the Python harness. Same wire protocol, typed surface.

## Service interface

```typescript
import { Context, Effect, Layer } from "effect"

class PiecesLTM extends Context.Tag("PiecesLTM")<PiecesLTM, {
  readonly persist: (input: PersistInput) => Effect.Effect<PersistResult, PiecesError>
  readonly query: (question: string) => Effect.Effect<SearchResult, PiecesError>
  readonly health: () => Effect.Effect<boolean, PiecesError>
}>() {}

interface PersistInput {
  readonly memoryType: "standup" | "decision" | "breakthrough" | "bugfix" | "learn" | "incident"
  readonly taskDescription: string
  readonly outcome: "success" | "failed" | "partial"
  readonly filesChanged: readonly string[]
  readonly keyDecisions: readonly string[]
}
```

## Implementation requirements

- Transport: SSE GET to `http://localhost:39302/model_context_protocol/2024-11-05/sse`, capture the `/messages?sessionId=...&token=...` endpoint from the stream's first event, POST JSON-RPC there
- Retry: exponential backoff, 500ms base, 2 attempts, only on connection errors (never retry after a successful `create_pieces_memory` — duplicates)
- Timeout: 30s per request
- Degradation: on persistent failure return `PiecesError`; callers log-and-continue, never crash the chain

## Usage in a chain epilogue

```typescript
yield* PiecesLTM.persist({
  memoryType: "bugfix",
  taskDescription: "Fixed numpy bool_ serialization",
  outcome: "success",
  filesChanged: ["src/monte_carlo.py"],
  keyDecisions: ["Custom JSON encoder for numpy types"],
})
```

Keep the Python harness (`scripts/pieces_persist.py`) as the canonical reference for the handshake details — port from it rather than re-deriving.
