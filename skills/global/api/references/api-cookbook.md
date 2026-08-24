# API Cookbook

Copy-paste implementations backing `../SKILL.md`. Adapt names; keep the contracts.

## Cursor Pagination (SQL + TypeScript)

Keyset pagination — stable under concurrent inserts, constant-time pages:

```sql
-- cursor encodes (created_at, id) of the last row of the previous page
SELECT id, name, created_at FROM widgets
WHERE (created_at, id) < ($1, $2)   -- cursor tuple
ORDER BY created_at DESC, id DESC   -- tiebreaker REQUIRED for total order
LIMIT $3 + 1;                       -- fetch one extra to detect exhaustion
```

```ts
import { z } from "zod";

const Cursor = z.object({ ca: z.string(), id: z.string() });
const encode = (c: z.infer<typeof Cursor>) => Buffer.from(JSON.stringify(c)).toString("base64url");
const decode = (s?: string) => (s ? Cursor.parse(Buffer.from(s, "base64url").toString()) : null);

export async function listWidgets(cursor?: string, limit = 20) {
  const c = decode(cursor);
  const rows = await db.query(
    `SELECT id, name, created_at FROM widgets
     WHERE ($1::timestamptz IS NULL OR (created_at, id) < ($1, $2))
     ORDER BY created_at DESC, id DESC LIMIT $3`,
    [c?.ca ?? null, c?.id ?? null, limit + 1],
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return {
    data: page,
    meta: {
      ...(hasMore && page.length > 0
        ? { nextCursor: encode({ ca: page[page.length - 1].created_at.toISOString(), id: page[page.length - 1].id }) }
        : {}),
    },
  };
}
```

Rules: sort column must be indexed and monotonic; ALWAYS add a unique tiebreaker column; never expose internal cursor bytes as API contract.

## Idempotency Middleware (Express/Hono-style)

```ts
const idempotency = new Map<string, { status: number; body: unknown }>(); // use Redis in prod

export function idempotent(handler: (req: Request) => Promise<{ status: number; body: unknown }>) {
  return async (req: Request) => {
    if (req.method !== "POST") return handler(req);
    const key = req.header("idempotency-key");
    if (!key) return handler(req);
    const cached = idempotency.get(key);
    if (cached) {
      // Replay EXACT stored response — never re-execute side effects
      return Response.json(cached.body, { status: cached.status, headers: { "idempotent-replay": "true" } });
    }
    const result = await handler(req);
    idempotency.set(key, result);            // set AFTER success; failures should be retryable
    return Response.json(result.body, { status: result.status });
  };
}
```

Retention: keep keys ≥24h. Scope keys per API key/resource type, not globally.

## Sliding-Window Rate Limiter (Redis)

```python
import time, redis

r = redis.Redis()

def allow(key: str, limit: int, window_s: int) -> tuple[bool, int]:
    """Returns (allowed, retry_after_seconds)."""
    now = time.time()
    pipe = r.pipeline()
    pipe.zremrangebyscore(key, 0, now - window_s)      # drop expired hits
    pipe.zcard(key)                                     # count current window
    pipe.execute()
    count = r.zcard(key)
    if count >= limit:
        oldest = float(r.zrange(key, 0, 0, withscores=True)[0][1])
        return False, int(oldest + window_s - now) + 1
    r.zadd(key, {str(now): now})
    r.expire(key, window_s)
    return True, 0

# On reject respond: 429 + Retry-After: retry_after + X-RateLimit-Limit/Remaining headers
```

## ETag Helper

```ts
import { createHash } from "crypto";

export function withETag(data: unknown) {
  const body = JSON.stringify(data);
  const etag = `"${createHash("sha256").update(body).digest("base64url")}"`;
  return (req: Request) =>
    req.headers.get("if-none-match") === etag
      ? new Response(null, { status: 304, headers: { etag } })
      : new Response(body, { status: 200, headers: { etag, "content-type": "application/json" } });
}
```

FastAPI equivalent: compute hash of serialized DTO, compare `request.headers["if-none-match"]`, return `Response(status_code=304, headers={"ETag": etag})`.

## FastAPI Envelope Router

One dependency guarantees the envelope everywhere:

```python
from fastapi import Request
from fastapi.responses import JSONResponse

async def envelope(request: Request, call_next):
    response = await call_next(request)
    rid = getattr(request.state, "request_id", None) or new_request_id()
    response.headers["x-request-id"] = rid
    return response

# Errors: register exception handlers per code so shapes never drift
def domain_error_handler(request: Request, exc: DomainError):
    return JSONResponse(status_code=exc.status, content={
        "error": {"code": exc.code, "message": exc.message,
                  "details": exc.details, "requestId": request.state.request_id}})
```

## OpenAPI Conventions

- Spec-first OR code-first — never both editing freely. Pick one; generate the other in CI.
- CI gate: `npx @redocly/cli lint openapi.yaml` must pass with zero errors; fail PR on new breaking changes (`@redocly/cli diff` against released spec).
- Every operation documents: success envelope, each 4xx `code` it can return, auth scheme, pagination params.
- Examples in the spec ARE the fixtures for contract tests — generate them from one source.
