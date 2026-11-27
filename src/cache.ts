// The last good snapshot and the time and error of the latest agy run on disk, so a restarted server serves data at once
// and keeps to the gap between runs.

import { dirname } from "node:path"
import { Effect, FileSystem, Schema } from "effect"
import { UsageError } from "./errors.ts"
import { Snapshot, Timestamp } from "./usage.ts"

export const CacheFile = Schema.Struct({
  lastRunAt: Timestamp,
  snapshot: Schema.NullOr(Snapshot),
  // The latest run's error, so a restart within the gap still reports it.
  error: Schema.NullOr(UsageError),
})
export type CacheFile = typeof CacheFile.Type

const CacheJson = Schema.fromJsonString(CacheFile)

// null when there is no cache yet or it cannot be read; the next agy run rewrites it.
export const readCache = Effect.fnUntraced(function* readCache(path: string) {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.readFileString(path).pipe(
    Effect.flatMap(Schema.decodeEffect(CacheJson)),
    Effect.map((cache): CacheFile | null => cache),
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(null)),
    Effect.catch((cause) => Effect.logWarning(`Ignoring the unreadable cache ${path}: ${cause.message}`).pipe(Effect.as(null)))
  )
})

// Written to a temporary file first, so a crash never leaves half a cache behind; readable by this user only, like the socket.
export const writeCache = Effect.fnUntraced(function* writeCache(path: string, cache: CacheFile) {
  const fs = yield* FileSystem.FileSystem
  const json = yield* Schema.encodeEffect(CacheJson)(cache)
  const temporary = `${path}.tmp`
  yield* fs.makeDirectory(dirname(path), { recursive: true, mode: 0o700 })
  yield* fs.writeFileString(temporary, json, { mode: 0o600 })
  // The mode above only applies to a new file, and a crash may have left the temporary one behind.
  yield* fs.chmod(temporary, 0o600)
  yield* fs.rename(temporary, path)
})
