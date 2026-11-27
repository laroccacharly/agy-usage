// The server end to end: a fake agy, the real socket, the cache file and the CLI.
import { afterEach, expect, test } from "bun:test"
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { Duration, Effect, Fiber, Layer } from "effect"
import type { ServerConfig } from "../src/config.ts"
import { usageServer } from "../src/server.ts"

type Mode = "ok" | "delayed" | "signed-out" | "slow"

const HOUR = 3_600_000

// Reset times relative to now, so the output reads the same whenever the tests run.
const fiveHourReset = new Date(Date.now() + 3 * HOUR).toISOString().replace(/\.\d+Z$/u, "Z")
const weeklyReset = new Date(Date.now() + 140 * HOUR).toISOString().replace(/\.\d+Z$/u, "Z")

const OUTPUT = [
  `Gemini Models\\tWeekly Limit Remaining\\t93%%\\t${weeklyReset}`,
  `Gemini Models\\tFive Hour Limit Remaining\\t98%%\\t${fiveHourReset}`,
  "Claude and GPT models\\tWeekly Limit Remaining\\t100%%\\t1970-01-01T00:00:00Z",
  "Claude and GPT models\\tFive Hour Limit Remaining\\t100%%\\t1970-01-01T00:00:00Z",
].join("\\n")

const iso = (text: string) => new Date(text).toISOString()

// Logs each run, then behaves as the mode file says.
const fakeAgy = (dir: string) => `#!/bin/sh
echo run >> "${dir}/runs"
case "$(cat "${dir}/mode")" in
  ok) printf '${OUTPUT}\\n' ;;
  delayed) sleep 0.3; printf '${OUTPUT}\\n' ;;
  signed-out) echo "Quota is not available with an API key" >&2; exit 2 ;;
  slow) exec sleep 30 ;;
esac
`

const CACHED_WINDOWS = [{ group: "Gemini Models", window: "weekly", remainingPercent: 42, resetsAt: "2026-12-03T15:17:07.000Z" }]

// What a previous server that ran agy `ago` leaves; "invalid" for a corrupt time.
const cacheJson = (ago: Duration.Input | "invalid") => {
  if (ago === "invalid") {
    return JSON.stringify({ lastRunAt: "not-a-timestamp", snapshot: { checkedAt: "not-a-timestamp", windows: CACHED_WINDOWS }, error: null })
  }
  const at = new Date(Date.now() - Duration.toMillis(Duration.fromInputUnsafe(ago))).toISOString()
  return JSON.stringify({ lastRunAt: at, snapshot: { checkedAt: at, windows: CACHED_WINDOWS }, error: null })
}

interface Server {
  readonly config: ServerConfig
  readonly dir: string
  readonly socket: string
  readonly cacheFile: string
  readonly runs: () => number
  readonly get: () => Promise<Report>
  readonly refresh: () => Promise<Report>
  readonly stop: () => Promise<void>
}

interface Report {
  readonly checkedAt: string | null
  readonly windows: ReadonlyArray<{ readonly group: string; readonly remainingPercent: number; readonly resetsAt: string | null }>
  readonly error: { readonly _tag: string; readonly message: string } | null
}

const servers: Array<Server> = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map(async (server) => await server.stop()))
})

const ask = async (socket: string, path: string, method = "GET") => {
  const response = await fetch(`http://agy-usage${path}`, { method, unix: socket })
  const report: Report = await response.json()
  return report
}

const waitFor = async (check: () => Promise<boolean>, timeoutMs = 5000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) {
      return
    }
    await Bun.sleep(25)
  }
  throw new Error("timed out waiting")
}

const countRuns = (dir: string) => {
  try {
    return readFileSync(join(dir, "runs"), "utf8").trim().split("\n").length
  } catch {
    return 0
  }
}

// cache: the cache file a previous server left.
const startServer = async (mode: Mode, cache?: string) => {
  const dir = mkdtempSync(join(tmpdir(), "agy-usage-test-"))
  const bin = join(dir, "agy")
  writeFileSync(bin, fakeAgy(dir))
  chmodSync(bin, 0o755)
  writeFileSync(join(dir, "mode"), mode)
  const cacheFile = join(dir, "cache", "last.json")
  if (cache !== undefined) {
    mkdirSync(dirname(cacheFile), { recursive: true })
    writeFileSync(cacheFile, cache)
  }
  const config: ServerConfig = {
    socket: join(dir, "run", "agy-usage", "server.sock"),
    cacheFile,
    agyBin: bin,
    timeout: Duration.millis(500),
    pollEvery: Duration.minutes(10),
    pollCheckEvery: Duration.minutes(10),
    minRunGap: Duration.minutes(5),
    minRefreshGap: Duration.minutes(1),
  }
  const fiber = Effect.runFork(Layer.launch(usageServer(config)).pipe(Effect.provide(BunServices.layer)))
  await waitFor(async () => (await fetch("http://agy-usage/usage", { unix: config.socket })).ok)
  const server: Server = {
    config,
    dir,
    socket: config.socket,
    cacheFile,
    runs: () => countRuns(dir),
    get: async () => await ask(config.socket, "/usage"),
    refresh: async () => await ask(config.socket, "/refresh", "POST"),
    stop: async () => {
      await Effect.runPromise(Fiber.interrupt(fiber))
      rmSync(dir, { recursive: true, force: true })
    },
  }
  servers.push(server)
  return server
}

test("serves the windows agy reports and caches them", async () => {
  const server = await startServer("ok")
  await waitFor(async () => (await server.get()).checkedAt !== null)
  const report = await server.get()
  expect(report.error).toBeNull()
  expect(report.windows.map((window) => [window.group, window.remainingPercent, window.resetsAt])).toEqual([
    ["Gemini Models", 93, iso(weeklyReset)],
    ["Gemini Models", 98, iso(fiveHourReset)],
    ["Claude and GPT models", 100, null],
    ["Claude and GPT models", 100, null],
  ])
  expect(JSON.parse(readFileSync(server.cacheFile, "utf8")).snapshot.windows).toHaveLength(4)
  expect(server.runs()).toBe(1)
})

test("reports a login without account quota as not signed in", async () => {
  const server = await startServer("signed-out")
  await waitFor(async () => (await server.get()).error !== null)
  const report = await server.get()
  expect(report.error?._tag).toBe("AgyNotSignedIn")
  expect(report.windows).toEqual([])
})

test("kills a hanging agy and reports the timeout", async () => {
  const server = await startServer("slow")
  await waitFor(async () => (await server.get()).error !== null)
  expect((await server.get()).error?._tag).toBe("AgyUsageTimedOut")
})

test("serves a recent cache at once, shares one agy run between concurrent refreshes and rate-limits the next", async () => {
  const server = await startServer("ok", cacheJson("2 minutes"))
  const cached = await server.get()
  expect(cached.windows.map((window) => window.remainingPercent)).toEqual([42])
  expect(server.runs()).toBe(0)
  const reports = await Promise.all([server.refresh(), server.refresh(), server.refresh()])
  expect(reports.map((report) => report.windows.length)).toEqual([4, 4, 4])
  expect(server.runs()).toBe(1)
  await server.refresh()
  expect(server.runs()).toBe(1)
})

test("keeps the last good snapshot, in memory and on disk, when agy fails", async () => {
  const server = await startServer("signed-out", cacheJson("20 minutes"))
  await waitFor(async () => (await server.get()).error !== null)
  const report = await server.get()
  expect(report.error?._tag).toBe("AgyNotSignedIn")
  expect(report.windows.map((window) => window.remainingPercent)).toEqual([42])
  const cache = JSON.parse(readFileSync(server.cacheFile, "utf8"))
  expect(cache.snapshot.windows[0].remainingPercent).toBe(42)
  // The failed run counts, so a restart waits out the gap instead of running agy again.
  expect(Date.now() - Date.parse(cache.lastRunAt)).toBeLessThan(5000)
})

test("a server restarted soon after a failed run still reports its error, without running agy", async () => {
  const first = await startServer("signed-out", cacheJson("20 minutes"))
  await waitFor(async () => (await first.get()).error !== null)
  const restarted = await startServer("ok", readFileSync(first.cacheFile, "utf8"))
  const report = await restarted.get()
  expect(report.error?._tag).toBe("AgyNotSignedIn")
  expect(report.windows.map((window) => window.remainingPercent)).toEqual([42])
  expect(restarted.runs()).toBe(0)
})

test("a client that hangs up mid-refresh does not cancel the run the next one shares", async () => {
  const server = await startServer("delayed", cacheJson("2 minutes"))
  await fetch("http://agy-usage/refresh", { method: "POST", unix: server.socket, signal: AbortSignal.timeout(50) }).catch(() => null)
  const report = await server.refresh()
  expect(report.windows).toHaveLength(4)
  expect(server.runs()).toBe(1)
})

test("ignores a cache with an unreadable time and runs agy at once", async () => {
  const server = await startServer("ok", cacheJson("invalid"))
  await waitFor(async () => (await server.get()).checkedAt !== null)
  expect((await server.get()).windows).toHaveLength(4)
  expect(server.runs()).toBe(1)
})

// Async, as the server it asks runs in this process.
test("a second server on the same socket fails and leaves the first serving", async () => {
  const server = await startServer("ok")
  await waitFor(async () => (await server.get()).checkedAt !== null)
  const error = await Effect.runPromise(Effect.flip(Layer.launch(usageServer(server.config)).pipe(Effect.provide(BunServices.layer))))
  expect(error._tag).toBe("ServerAlreadyRunning")
  expect((await server.get()).windows).toHaveLength(4)
  expect(server.runs()).toBe(1)
})

const runCli = async (runtimeDir: string, args: ReadonlyArray<string> = []) => {
  const child = Bun.spawn(["bun", join(import.meta.dir, "..", "src", "main.ts"), ...args], { env: { ...process.env, XDG_RUNTIME_DIR: runtimeDir }, stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  return { code, out: `${stdout}${stderr}` }
}

test("the CLI prints the server's report as a table", async () => {
  const server = await startServer("ok")
  await waitFor(async () => (await server.get()).checkedAt !== null)
  const { code, out } = await runCli(join(server.dir, "run"))
  expect(code).toBe(0)
  expect(out).toMatch(/Gemini Models {10}5-hour {3}98% {2}resets in (3h 0m|2h 59m)/u)
  expect(out).toMatch(/Gemini Models {10}weekly {3}93% {2}resets in (5d 20h|5d 19h)/u)
  expect(out).toContain("Claude and GPT models  weekly  100%  unused")
  expect(out).toContain("checked 1m ago")
})

test("the CLI says when no server is running", async () => {
  const dir = mkdtempSync(join(tmpdir(), "agy-usage-test-"))
  const { code, out } = await runCli(dir)
  rmSync(dir, { recursive: true, force: true })
  expect(code).not.toBe(0)
  expect(out).toContain("agy-usage is not serving")
})
