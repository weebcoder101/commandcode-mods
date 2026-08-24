---
name: effect
description: "Write and review Effect-TS v4 TypeScript: Effect.gen workflows, typed errors with Schema.TaggedErrorClass, services via Context tags and Layer.provide, scoped resources with forkIn(scope), Schema.Class domain models, concurrency, retries, and test layers. Use when creating or modifying Effect-based code, designing service layers or dependency injection, modeling typed errors/schemas, debugging fiber/scope/layer issues, or migrating from Effect v2/v3 patterns."
chains_with:
  - architecture
  - testing
metadata:
  version: 2.0.0
---

# Effect-TS v4

Rules for typed, composable TypeScript services. Verify APIs against the installed `effect` package version in the target repo (`node_modules/effect`, its d.ts files, or the official docs for that version) before introducing unfamiliar combinators — do not answer from memory of older versions.

## API Migration — v2/v3 → v4

| Don't write (v2/v3 habit) | Write instead (v4) |
|---|---|
| `Effect.catchAll(...)` | `Effect.catch(...)` |
| Anonymous inline effects everywhere | `Effect.fn("Tag.method")(function* () { ... })` for named service methods |
| `Effect.fork` (unmanaged fire-and-forget) | `Effect.forkIn(scope)` — lifetime tied to a scope |
| `Schema.Struct` + manual classes | `Schema.Class` / `Schema.TaggedErrorClass` |
| Ad hoc layer wiring per module | Explicit `Layer.provide` composition at one entrypoint |
| `Context.GenericTag` everywhere | `Context.Service` class-based tag for real services |
| `runPromise` at every call site | One runtime built once; effects stay values until the edge |

## Core Patterns

### Workflows — Effect.gen

```ts
import { Effect } from "effect";

export const processOrder = (id: string) =>
  Effect.gen(function* () {
    const order = yield* Orders.getById(id);          // service from context
    const validated = yield* validate(order);         // typed error E
    yield* Repo.save(validated);
    return validated;
  });
```

- `yield*` composes; each step's error channel unions automatically.
- Pure transforms stay pure functions; reach for Effect when there is async, failure, context, or resource management.

### Named Service Methods — Effect.fn + Context.Service

```ts
export class Orders extends Context.Service<Orders>()("Orders", {
  shape: { getById: Effect.fn<(id: string) => Order> },
}) {}

export const layer = Layer.effect(Orders, Orders.make({
  getById: Effect.fn("Orders.getById")(function* (id: string) {
    const row = yield* Db.query("SELECT * FROM orders WHERE id = $1", [id]);
    if (!row) return yield* Effect.fail(new OrderNotFound({ id }));
    return toOrder(row);
  }),
}));
```

- Name every reusable effect with `Effect.fn("Tag.method")` — it appears in traces/logs.
- `Effect.fnUntraced(...)` when the method must not capture the current span context.

### Typed Errors — Schema.Class / Schema.TaggedErrorClass

```ts
import { Schema } from "effect";

export class OrderNotFound extends Schema.TaggedErrorClass<OrderNotFound>()("OrderNotFound", {
  id: Schema.String,
}) {}
export class PaymentDeclined extends Schema.TaggedErrorClass<PaymentDeclined>()("PaymentDeclined", {
  orderId: Schema.String,
  reason: Schema.String,
}) {}
// Domain models with validation/codec needs: Schema.Class<Foo>()("Foo", { field: Schema.String })
```

- Domain errors are data: `_tag` discriminates, fields carry context, they serialize across boundaries.
- Catch precisely by tag:

```ts
processOrder(id).pipe(
  Effect.catch("OrderNotFound", () => Effect.succeed(null)),        // recover
  Effect.catch("PaymentDeclined", (e) => notifyAndFail(e.reason)),  // handle & re-fail
);
```

- Defects (bugs, broken invariants) are NOT errors: use `Effect.die` / let them crash. Never model programmer error in `E`.

### Scopes & Forking

```ts
const program = Effect.gen(function* () {
  const scope = yield* Scope.make();
  yield* Effect.addFinalizer(() => Log.info("scope closed"));
  const fiber = yield* workerLoop.pipe(Effect.forkIn(scope));   // killed WITH the scope
  yield* supervisor.watch(fiber);
});
```

- Every fork has an owner scope; no orphan fibers. Background work outliving the request is a design smell — make it a queue/job instead.
- Acquire resources with `Effect.acquireRelease` / `acquireUseRelease`; never open a connection without a finalizer.

### Layers — Explicit Composition

```ts
// entrypoint/main.ts — the ONLY place wiring is visible
const AppLive = ApiLive.pipe(Layer.provide(Layer.merge(DbLive, HttpLive, ConfigLive)));
```

- One composition root. Services never provide their own dependencies internally.
- No ambient/global default layers — hidden provisioning hides missing deps until runtime.
- Tests override at the seam: `program.pipe(Effect.provide(TestEnv))`.

### Concurrency

| Need | Combinator |
|---|---|
| Fixed parallelism over collection | `Effect.forEach(items, fn, { concurrency: 10 })` |
| All succeed or first failure | `Effect.all(effects, { concurrency: "unbounded" })` |
| First success wins | `Effect.race` |
| Bounded queue feeding workers | `Queue.bounded` + N consumers via `forkIn(scope)` |
| Time-bounded operation | `Effect.timeout` → fails with catchable timeout error |

Never `Promise.all` inside Effect code — it escapes the fiber runtime (no interruption, no tracing).

## Testing

- Build explicit test layers per test file; keep provisioning visible:

```ts
const TestEnv = Layer.provide(ProgramLive, Layer.merge(InMemoryDb, StubHttp));

it("recovers from missing order", async () => {
  const result = await Effect.runPromise(program.pipe(Effect.provide(TestEnv)));
  expect(result).toEqual(null);
});
```

- Time-dependent logic uses the test clock (advance explicitly), never sleeps.
- Live integrations (filesystem, child processes, sockets) run against real resources with scoped fixtures + finalizers — clean up everything acquired.

## Failure Modes

| Symptom | Root cause | Fix |
|---|---|---|
| `catchAll` type error / doesn't exist | v4 renamed it | Use `Effect.catch` (+ `Effect.catchTag` for union narrowing) |
| Fiber keeps running after request ends | `Effect.fork` without scope | `forkIn(scope)` owned by request/session scope |
| Resource leak warnings on shutdown | Acquired without finalizer | `acquireRelease` for every resource |
| "Service not found" at runtime | Layer provided in wrong order / not merged | Compose at one root; read missing tag name from die message |
| Error channel swallowed into defect | `Effect.orDie` used to silence typing | Model the error properly with TaggedErrorClass |
| Test hangs forever | Real timer awaited under test clock | Advance the clock; never mix real sleep with test clock |
| Unhandled rejection at the edge | `runPromise` without handler | `.catch` at boundary or `runFork` + observe exit |
| Types explode after adding a step | Inline anonymous error unions | Named tagged error types; explicit signatures |

## Verification

```bash
npx tsc --noEmit                                   # error channels are checked here
npx vitest run <package-dir>/test                  # package-local tests, never from repo root
grep -rn "catchAll\|Effect\.fork(" src/            # expect NO matches (v2/v3 leftovers)
grep -rnE "as any|[^!]![.,)]|@ts-ignore" src/      # no unchecked casts/assertions
```

Deep dives: `references/effect-patterns.md` — retry policies, queue workers, streaming, config layer, HTTP client wrapper, shutdown skeleton.
