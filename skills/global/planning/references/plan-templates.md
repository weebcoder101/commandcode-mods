# Worked Plan Example

Task: "Add CSV export of past orders to the orders API." Assumed stack: FastAPI + SQLAlchemy + pytest. This shows all 5 planning steps filled in - copy the shape, not the content.

## Step 1: Clarified requirements

Understanding: users need order history downloadable for spreadsheet analysis; endpoint returns a CSV attachment of the requesting user's orders within a date range.
Requirements: R1 `GET /orders/export?from=&to=` returns text/csv with Content-Disposition attachment; R2 scoped to authenticated user's own orders; R3 columns match the list view (id, created_at, total, status); R4 empty range returns valid CSV header only.
Assumptions: A1 volumes fit streaming response (<1M rows); A2 auth middleware already exists and injects `current_user`.
Success test: integration test hits endpoint, asserts headers, row count, and column order.

## Step 2: Impact analysis

| Category | Items | Found via |
|----------|-------|-----------|
| Read | `src/myapp/orders/routes.py`, `repositories.py`, existing export util if any | grep "export\|csv" src/ |
| Create | `src/myapp/orders/export.py` (CSV serialization) | - |
| Modify | `routes.py` (new route), `tests/integration/test_orders_api.py` | call-site grep |
| Delete | none | - |
| Config/docs | README API table row | - |
| Risk surface | New public API endpoint (authz wired?), date parsing | - |

## Step 3: Phased plan

### Phase 1: Serialization core
1. Create `export.py` with `orders_to_csv(rows: Iterable[OrderRow]) -> Iterator[str]`; header + RFC4180 quoting -> unit-testable pure function.
Verify: `pytest tests/unit/test_orders_export.py -q`

### Phase 2: Endpoint wiring
2. Add route with date-range validation (422 on malformed dates), scope query by `current_user.id`.
Verify: `pytest tests/integration/test_orders_api.py -q`

### Phase 3: Polish
3. Streaming response for large ranges; register route in OpenAPI docs; README row.
Verify: `ruff check . && mypy --strict src/ && pytest -q`

## Step 4: Risks

| Risk | L | I | Mitigation | Rollback |
|------|---|---|------------|----------|
| Users can export others' orders (authz miss) | M | H | Integration test asserting cross-user isolation; reuse existing scoped repository method | `git revert <sha>` |
| Memory blowup on huge range | M | M | Stream rows; cap range at 1 year with clear 400 message | same revert |
| CSV injection (=cmd cells) | L | M | Escape leading =,+,-,@ in string fields; unit test covers it | same revert |

## Step 5: Gate

Presented to requester with open question: "Confirm 1-year max range assumption A1?" Execution starts on approval; divergence rule applies (verification failing twice => replan).
