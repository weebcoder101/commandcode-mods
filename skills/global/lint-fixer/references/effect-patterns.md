# Effect-TS Type Error Families & Automated Fixes

Consult only for repos using Effect. Ordered by frequency in practice.

| Error Family | Detection Pattern | Automated Fix |
|---|---|---|
| `Context.Tag` unsatisfied | `Effect<A, E, R>` where R includes missing service | Add `Layer.provide(Missing.layer)` to composition |
| `Schema.decodeUnknown` mismatch | `Schema.decodeUnknown(MyClass)` type arg ≠ passed value | Wrap in `Schema.decodeUnknownSync` with `try/catch` |
| `Effect.gen` inference failure | `yield* service.method()` — type not inferred | Explicit annotation: `yield* service.method() as Effect<ReturnType>` |
| ManagedRuntime provider mismatch | `ManagedRuntime.make(layer)` fails | Check layer composition order; ensure all deps provided |
| v4: no `Effect.catchAll` | `Effect.catchAll(...)` absent in v4 | Use `Effect.catch(...)` (all errors incl. defects) or `Effect.catchTag("Tag", h)` |
| v4: `Effect.fork` needs Scope | `Effect.fork(...)` unavailable standalone | `const scope = yield* Scope.Scope; yield* Effect.forkIn(effect, scope)` |
| Multi-field schema verbosity | `Schema.Struct({...})` many fields | Prefer `Schema.Class` for multi-field shapes |
| Missing return type on `Effect.fn` | `Effect.fn("name")(function*(){...})` unannotated | Add type params: `Effect.fn("name")(function*(input: Input): Effect.Effect<Output>)` |
| `any` propagation | `: any` in type position | `unknown` + narrow with type guard |
| Tag identity | `SomeService.toString()` (v4) | Use `SomeService.key` |

## Bun-built Binary Patterns

```typescript
// Bun 1.3.x compiled binaries: replace ChildProcess + Stream with Bun.spawn
// ❌ old (breaks in compiled binary)
const child = yield* ChildProcess.make({ command: "python3", args, stdin: Stream.make(bytes) })
// ✅ new
const proc = Bun.spawn(["python3", ...args], { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
const writer = proc.stdin.getWriter()
await writer.write(bytes); await writer.close()
const text = await proc.stdout.text()
await proc.exited
```

## Layer Dependency Missing — Worked Example

```typescript
// ❌ MissingFoo not provided — R includes it unsatisfied
const layer = Layer.effect(Service, Effect.gen(function* () {
  const foo = yield* MissingFoo
}))
// ✅ provide it at composition
const layer = Layer.effect(Service, Effect.gen(function* () {
  const foo = yield* MissingFoo
})).pipe(Layer.provide(MissingFoo.defaultLayer))
```
