// What the server knows between agy runs, and the pure rules that update it.

import { Duration, Result } from "effect"
import type { CacheFile } from "./cache.ts"
import type { UsageError } from "./errors.ts"
import type { Snapshot, UsageReport, UsageWindow } from "./usage.ts"

export interface UsageState {
  readonly snapshot: Snapshot | null
  readonly error: UsageError | null
  // Epoch millis of the latest agy run, successful or not: its start while it runs, then its end.
  readonly lastRunAt: number | null
}

export const initialState = (cached: CacheFile | null): UsageState => {
  if (cached === null) {
    return { snapshot: null, error: null, lastRunAt: null }
  }
  return { snapshot: cached.snapshot, error: cached.error, lastRunAt: Date.parse(cached.lastRunAt) }
}

// Whether a new agy run is allowed, `minGap` after the previous one. A previous run in the future means the clock went back.
export const isDue = (state: UsageState, now: number, minGap: Duration.Duration) =>
  state.lastRunAt === null || state.lastRunAt > now || now - state.lastRunAt >= Duration.toMillis(minGap)

export const withSuccess = (windows: ReadonlyArray<UsageWindow>, now: number): UsageState => ({
  snapshot: { checkedAt: new Date(now).toISOString(), windows },
  error: null,
  lastRunAt: now,
})

// The last good snapshot stays.
export const withFailure = (state: UsageState, error: UsageError, now: number): UsageState => ({ ...state, error, lastRunAt: now })

export const toCache = (state: UsageState, lastRunAt: number): CacheFile => ({ lastRunAt: new Date(lastRunAt).toISOString(), snapshot: state.snapshot, error: state.error })

// A run counts from its end too, so refreshes queued behind a long run share its result instead of starting another.
export const afterRun = (state: UsageState, result: Result.Result<ReadonlyArray<UsageWindow>, UsageError>, now: number) =>
  Result.match(result, {
    onSuccess: (windows) => withSuccess(windows, now),
    onFailure: (error) => withFailure(state, error, now),
  })

export const toReport = (state: UsageState): UsageReport => ({
  checkedAt: state.snapshot?.checkedAt ?? null,
  windows: state.snapshot?.windows ?? [],
  error: state.error,
})
