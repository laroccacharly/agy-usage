// Runs `agy -p /usage`, Google's own CLI, which is the only way agy-usage reads the quota.

import { Duration, Effect, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { AgyNotInstalled, AgyNotSignedIn, AgyUsageFailed, AgyUsageTimedOut } from "./errors.ts"
import { parseUsage } from "./parse.ts"

const USAGE_ARGS = ["-p", "/usage"]
const NOT_SIGNED_IN_EXIT = 2

const text = <E>(stream: Stream.Stream<Uint8Array, E>) => Stream.mkString(Stream.decodeText(stream))

const runToEnd = Effect.fnUntraced(function* runToEnd(bin: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const handle = yield* spawner.spawn(ChildProcess.make(bin, USAGE_ARGS, { stdin: "ignore", stdout: "pipe", stderr: "pipe", forceKillAfter: "2 seconds" }))
  const [stdout, stderr, code] = yield* Effect.all([text(handle.stdout), text(handle.stderr), handle.exitCode], { concurrency: 3 })
  return { stdout, stderr, code: Number(code) }
}, Effect.scoped)

const spawnFailed = (bin: string) => (cause: { readonly message: string }) => Effect.fail(new AgyUsageFailed({ message: `could not run ${bin}: ${cause.message}` }))

const lastLines = (output: string) => output.trim().split("\n").slice(-3).join(" ")

const exitFailure = (bin: string, code: number, output: string) => {
  if (code === NOT_SIGNED_IN_EXIT) {
    return new AgyNotSignedIn({ message: `agy has no account quota to report; sign in to Antigravity with a Google account (${lastLines(output) || "exit 2"})` })
  }
  return new AgyUsageFailed({ message: `${bin} ${USAGE_ARGS.join(" ")} exited with ${code}: ${lastLines(output)}` })
}

// The quota windows agy reports; killed after `timeout`.
export const readAgyUsage = Effect.fnUntraced(function* readAgyUsage(bin: string, timeout: Duration.Duration) {
  const { stdout, stderr, code } = yield* runToEnd(bin).pipe(
    Effect.catchReason("PlatformError", "NotFound", () => Effect.fail(new AgyNotInstalled({ message: `${bin} is not installed or not on PATH` }))),
    Effect.catchTag("PlatformError", spawnFailed(bin)),
    Effect.timeoutOrElse({
      duration: timeout,
      orElse: () => Effect.fail(new AgyUsageTimedOut({ message: `agy /usage did not finish within ${Duration.format(timeout)}` })),
    })
  )
  if (code !== 0) {
    return yield* exitFailure(bin, code, stderr || stdout)
  }
  return yield* parseUsage(stdout)
})
