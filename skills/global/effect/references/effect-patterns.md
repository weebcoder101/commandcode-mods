# Effect Patterns Cookbook

Copy-paste implementations backing `../SKILL.md`. Verify combinator signatures against the repo's installed `effect` version before pasting.

## Retry With Backoff + Timeout

```ts
import { Effect, Schedule, Duration } from "effect";

export const fetchWithRetry = (url: string) =>
  Http.get(url).pipe(
    Effect.timeout(Duration.seconds(5)),
    Effect.retry(
      Schedule.exponential(Duration.millis(100), 2.0).pipe(
        Schedule.compose(Schedule.recurs(3)),          // max 3 retries
        Schedule.jittered(0.5),                        // avoid thundering herd
      ),
    ),
    Effect.catch("TimeoutException", () =>
      Effect.fail(new UpstreamUnavailable({ url }))),
  );
```

Retry only transient failures: inspect the error in schedule decisions or catch non-retryable tags BEFORE `Effect.retry`.

## Queue Worker Pool

```ts
export const makeWorker = Effect.gen(function* () {
  const scope = yield* Scope.make();
  const queue = yield* Queue.bounded<string>(1000);

  yield* Effect.addFinalizer(() => Queue.shutdown(queue));   // drain on shutdown
  yield* Effect.forEach(
    [1, 2, 3, 4],
    () =>
      Effect.gen(function* () {
        while (true) {
          const job = yield* Queue.take(queue);
          yield* handler(job).pipe(
            Effect.catch("_", (e) => Effect.logError("job failed", e)), // jobs never kill the worker
          );
        }
      }).pipe(Effect.forkIn(scope)),                          // workers die with the scope
    { concurrency: "unbounded", discard: true },
  );

  return queue;
}).pipe(Effect.scoped);
```

## Streaming Large Collections

```ts
import { Stream } from "effect";

Stream.fromIterable(rows)
  .pipe(
    Stream.mapEffect(toDto, { concurrency: 8 }),     // bounded parallel transform
    Stream.batchN(500),                              // chunk writes
    Stream.runForEach((batch) => Db.insertBatch(batch)),
    Effect.scoped,                                    // stream resources need a scope
  );
```

Streams for unbounded/large input; plain `Effect.forEach` when the collection already fits in memory.

## Config Layer

```ts
import { Config, Effect, Layer } from "effect";

export const ConfigLive = Layer.effect(
  AppConfig,
  Effect.all({
    port: Config.integer("PORT"),                                  // required: app refuses to start if unset
    dbUrl: Config.string("DATABASE_URL"),
    logLevel: Config.logLevel("LOG_LEVEL").pipe(Config.withDefault(LogLevel.Info)),
  }),
);
```

Config comes from the environment through `Config.*` — never `process.env` sprinkled through business code.

## HTTP Client Wrapper (typed errors at the edge)

```ts
export const HttpLive = Layer.effect(Http, Http.make({
  get: Effect.fn("Http.get")(function* (url: string) {
    const res = yield* Effect.tryPromise({
      try: (signal) => fetch(url, { signal }),
      catch: (cause) => new HttpError({ url, cause }),
    });
    if (!res.ok) return yield* Effect.fail(new HttpError({ url, status: res.status }));
    return yield* Effect.tryPromise({ try: () => res.json(), catch: (e) => new HttpError({ url, cause: e }) });
  }),
}));
```

Transport details (fetch, status mapping) live HERE and nowhere else; services depend on `Http`, not fetch.

## Graceful Shutdown Skeleton

```ts
const main = Effect.gen(function* () {
  yield* Effect.logInfo("starting");
  yield* serve();                                     // long-running, scoped
});

await Effect.runPromise(main.pipe(
  Effect.provide(AppLive),
  Effect.scoped,
  Effect.onExit((exit) =>
    Effect.logInfo("shutdown", { ok: Exit.isSuccess(exit) })),
));
// Container sends SIGTERM → runtime interrupts fibers → finalizers release in reverse acquisition order.
```
