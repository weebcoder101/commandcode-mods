---
name: api
description: "Design and build HTTP APIs: REST resource modeling, status codes, response envelopes, error shapes, pagination, versioning, idempotency, and auth boundaries. Use when creating or modifying API endpoints, route handlers, or controllers, writing API clients, choosing REST vs GraphQL vs gRPC, designing error/pagination/versioning schemes, or reviewing service-layer contracts."
chains_with:
  - security
metadata:
  version: 2.0.0
---

# API Design — Contracts First

Framework-agnostic rules. Examples in TypeScript (Express/Hono-style) and Python (FastAPI).

## Resource Modeling

1. URLs name resources: nouns, plural, kebab-case. The HTTP verb carries the action.
2. No verbs in paths. `GET /users` ✓, `/getUser?id=1` ✗. Exception: non-CRUD state transitions → `POST /orders/{id}/cancel`.
3. Nest max 2 levels. Deeper → top-level resource keyed by ID: `/users/{uid}/orders/{oid}/items` ✗ → `GET /order-items?order_id={oid}`.
4. Attributes in camelCase (JSON bodies) or snake_case — pick ONE per API, enforce with a serializer test.

| Operation | Method + Path | Success | Rules |
|---|---|---|---|
| List | `GET /resources` | 200 | Always paginated + filterable |
| Read | `GET /resources/{id}` | 200 | 404 when absent |
| Create | `POST /resources` | 201 + `Location` | Return the created body |
| Replace | `PUT /resources/{id}` | 200 | Idempotent; client sends ALL fields |
| Partial update | `PATCH /resources/{id}` | 200 | Merge semantics; validate merged result |
| Delete | `DELETE /resources/{id}` | 204 | Repeat → 404; still idempotent |
| Action | `POST /resources/{id}/{action}` | 200 / 202 | Only for verbs CRUD can't express |

## Status Codes — Decision Table

4xx = caller can fix it. 5xx = caller cannot. NEVER return 200 with an `error` field.

| Situation | Code | Common wrong choice |
|---|---|---|
| Success with body | 200 | |
| Created | 201 | 200 |
| Accepted, async processing started | 202 | 200 |
| Success, no body | 204 | 200 + `{}` |
| Malformed JSON / wrong param type | 400 | 422 |
| Well-formed but violates domain rules | 422 | 400 |
| Missing, invalid, or expired credentials | 401 | 403 |
| Authenticated, not permitted | 403 | 401 (leaks existence) |
| Absent resource | 404 | 403 |
| Verb unsupported on this path | 405 + `Allow` | 404 |
| Concurrent modification (`If-Match` mismatch) | 412 | 409 |
| Conflict with current state (duplicate email) | 409 | 400 |
| Rate exceeded | 429 + `Retry-After` | 503 |
| Server bug | 500 (logged, sanitized) | 4xx |
| Dependency timed out | 504 | 500 |

## Response Envelope

One shape for every response, success and error alike:

```json
{
  "data": { "id": "w_123", "name": "example" },
  "meta": { "requestId": "req_01HZX...", "page": 1, "total": 248 }
}
```

Error shape — `code` is stable UPPER_SNAKE; clients branch on `code`, never on `message`:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Request body failed validation",
    "details": [
      { "field": "email", "reason": "must be a valid address" },
      { "field": "quantity", "reason": "must be >= 1" }
    ],
    "requestId": "req_01HZX..."
  }
}
```

Rules:
- `requestId` on EVERY error; log it server-side. It is the support correlation key.
- Validation returns ALL failing fields at once, not just the first.
- Never emit stack traces, SQL, class names, or internal hostnames in any response.
- List responses carry pagination state in `meta`, never as bare arrays (you will need `meta` later and bare arrays are a breaking change to retrofit).

## Pagination

| Dataset | Strategy | Params |
|---|---|---|
| Small, stable (<10k rows) | Offset | `?page=2&per_page=20` |
| Large or live feeds | Cursor | `?cursor=<opaque>&limit=20` |
| Exports / sync jobs | Keyset | `?after_id=100&limit=1000` |

- Cursor values are opaque base64 of `(sort_key, id)` — never raw offsets or user-guessable IDs.
- Exhausted page: OMIT `meta.nextCursor` (do not send `null`).
- Offset pagination silently duplicates/skips rows under concurrent inserts. If that matters, use cursors.

## Versioning

- Internal-only API: no version prefix until the first external consumer exists.
- Additive changes (new optional field, new endpoint, new enum value documented as non-exhaustive) = same version.
- Breaking changes (remove/rename field, change type or semantics, new required input) = new prefix (`/v2`) + `Deprecation` + `Sunset` headers on `/v1` + ≥90-day window.

## Caching

- Reads: support `ETag` / `If-None-Match` → 304. User-scoped data: `Cache-Control: private, max-age=30`. Public data: `public, max-age=300`.
- Expensive compute: memoize in-process with TTL, keyed by normalized params — see `references/api-cookbook.md` for FastAPI and TS implementations.

## Handler Skeleton

FastAPI — parse, validate, delegate, map errors. No business logic in the handler:

```python
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

router = APIRouter(prefix="/v1")

class WidgetIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    quantity: int = Field(ge=1)

@router.post("/widgets", status_code=201)
async def create_widget(body: WidgetIn, request: Request):
    widget = await widgets.create(**body.model_dump())   # raises DomainError
    return {"data": widget.to_dto(), "meta": {"requestId": request.state.request_id}}
```

TypeScript client that makes the envelope impossible to misuse:

```ts
type ApiResult<T> =
  | { ok: true; data: T; meta?: { requestId: string; nextCursor?: string } }
  | { ok: false; error: { code: string; message: string; details?: unknown[] } };

export async function api<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  const body = await res.json();
  return res.ok ? body : { ok: false, error: body.error };
}
// Call sites exhaustively narrow: if (result.ok) {...} else switch (result.error.code) {...}
```

## Failure Modes

| Symptom | Root cause | Fix |
|---|---|---|
| Clients break after a deploy | Field renamed/removed without version bump | Restore field marked deprecated; cut `/v2` |
| 500 spikes: "cannot read properties of undefined" | Handler trusts request shape | Validate at boundary (zod/pydantic) → 422 |
| Duplicate charges on client retry | POST lacks idempotency | Honor `Idempotency-Key`: store key → response, replay on repeat |
| One endpoint returns a different envelope | Ad-hoc `res.json()` in a handler | Route all responses through one helper/middleware |
| List endpoint slows linearly | Serializer queries relations per row | Batch/join; explicit `?include=` allowlist |
| 405 on a route that exists | Client used wrong verb | Log method+path on 405; fix client; add `Allow` header |
| Stale data after write | Cache TTL longer than freshness requirement | Invalidate by key on write; or version cache keys |

## Verification

```bash
# Success envelope intact
curl -sf localhost:3000/v1/widgets/w_123 | jq -e '.data.id and .meta.requestId'
# 404 + stable error code
curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/v1/widgets/nope          # 404
curl -s localhost:3000/v1/widgets/nope | jq -e '.error.code == "NOT_FOUND"'
# Validation reports ALL fields
curl -s -XPOST localhost:3000/v1/widgets -H 'content-type: application/json' \
  -d '{}' | jq '.error.details | length'                                          # >= 2
# Spec stays honest (spec-first repos)
npx @redocly/cli lint openapi.yaml
```

Deep dives: `references/api-cookbook.md` — cursor pagination (SQL + TS), idempotency middleware, sliding-window rate limiter, ETag helper, OpenAPI conventions.
