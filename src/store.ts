// Holds the usage state and runs agy when a run is due; one run at a time, so concurrent refreshes share it.

import { Context, type Duration, Effect, Fiber, FileSystem, Layer, Ref, Semaphore } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { readAgyUsage } from "./agy.ts"
import { type CacheFile, readCache, writeCache } from "./cache.ts"
import type { ServerConfig } from "./config.ts"
import { afterRun, initialState, isDue, toCache, toReport, type UsageState } from "./state.ts"
import type { UsageReport } from "./usage.ts"

export class UsageStore extends Context.Service<
  UsageStore,
  {
    readonly report: Effect.Effect<UsageReport>
    // Runs agy unless the previous run was less than `minGap` ago; either way answers the report after.
    readonly refreshIfDue: (minGap: Duration.Duration) => Effect.Effect<UsageReport>
  }
>()("agy-usage/UsageStore") {}

const runAgy = Effect.fnUntraced(function* runAgy(config: ServerConfig, state: UsageState) {
  const result = yield* readAgyUsage(config.agyBin, config.timeout).pipe(
    Effect.tapError((error) => Effect.logWarning(`agy /usage failed: ${error.message}`)),
    Effect.result
  )
  const finishedAt = Date.now()
  return { next: afterRun(state, result, finishedAt), finishedAt }
})

// A cache that cannot be written only costs the data after a restart.
const persist = (config: ServerConfig, cache: CacheFile) =>
  writeCache(config.cacheFile, cache).pipe(Effect.catch((cause) => Effect.logWarning(`Could not write ${config.cacheFile}: ${cause.message}`)))

export const layer = (config: ServerConfig) =>
  Layer.effect(
    UsageStore,
    Effect.gen(function* () {
      // Captured so a refresh needs nothing from the HTTP handler that calls it.
      const services = yield* Effect.context<FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner>()
      const scope = yield* Effect.scope
      const state = yield* Ref.make(initialState(yield* readCache(config.cacheFile)))
      const oneRun = yield* Semaphore.make(1)
      const refresh = (minGap: Duration.Duration) =>
        oneRun.withPermits(1)(
          Effect.gen(function* () {
            const current = yield* Ref.get(state)
            const now = Date.now()
            if (!isDue(current, now, minGap)) {
              return toReport(current)
            }
            // Recorded before agy starts, so a server killed mid-run still keeps to the gap after a restart.
            yield* persist(config, toCache(current, now))
            const { next, finishedAt } = yield* runAgy(config, current)
            yield* persist(config, toCache(next, finishedAt))
            yield* Ref.set(state, next)
            return toReport(next)
          })
        )
      // Forked into the server's scope, so a client that hangs up stops waiting without killing the run others share.
      const refreshIfDue = (minGap: Duration.Duration) => refresh(minGap).pipe(Effect.provideContext(services), Effect.forkIn(scope), Effect.flatMap(Fiber.join))
      return UsageStore.of({ report: Ref.get(state).pipe(Effect.map(toReport)), refreshIfDue })
    })
  )
