// Reads the tab-separated table `agy -p /usage` prints, one line per quota window:
// group, window, remaining percent, reset time.

import { Array, Effect, Option } from "effect"
import { AgyUsageUnparsable } from "./errors.ts"
import type { UsageWindow, WindowKind } from "./usage.ts"

const WINDOW_LABELS: ReadonlyMap<string, WindowKind> = new Map([
  ["Weekly Limit Remaining", "weekly"],
  ["Five Hour Limit Remaining", "fiveHour"],
])

const PERCENT = /^(\d+(?:\.\d+)?)%$/u

const unparsable = (line: string, reason: string) => new AgyUsageUnparsable({ message: `agy /usage printed ${JSON.stringify(line)}: ${reason}` })

// agy prints the Unix epoch for a window that has not been used yet: null.
const parseReset = (line: string, text: string) => {
  const time = Date.parse(text)
  if (Number.isNaN(time)) {
    return Effect.fail(unparsable(line, "the reset time is not a date"))
  }
  if (time <= 0) {
    return Effect.succeed(null)
  }
  return Effect.succeed(new Date(time).toISOString())
}

const isPercentage = (value: number) => value >= 0 && value <= 100

const parsePercent = (line: string, text: string) =>
  Option.fromNullishOr(PERCENT.exec(text)?.[1]).pipe(
    Option.map(Number),
    Option.filter(isPercentage),
    Effect.fromOption(() => unparsable(line, "the remaining quota is not a percentage from 0 to 100"))
  )

const parseRow = Effect.fnUntraced(function* parseRow(line: string, group: string, window: WindowKind, percent: string, reset: string) {
  const remainingPercent = yield* parsePercent(line, percent)
  const resetsAt = yield* parseReset(line, reset)
  return Option.some<UsageWindow>({ group, window, remainingPercent, resetsAt })
})

// None for a line that is not a quota row, like a banner, or a row for a window this version does not know.
// A known window's row must be whole: skipping it could hide the lowest quota.
const parseLine = (line: string): Effect.Effect<Option.Option<UsageWindow>, AgyUsageUnparsable> => {
  const fields = line.split("\t").map((field) => field.trim())
  const [group = "", label = "", percent = "", reset = ""] = fields
  const window = WINDOW_LABELS.get(label)
  if (window === undefined) {
    return Effect.succeedNone
  }
  if (fields.length !== 4) {
    return Effect.fail(unparsable(line, "a quota row has four tab-separated fields"))
  }
  return parseRow(line, group, window, percent, reset)
}

export const parseUsage = Effect.fnUntraced(function* parseUsage(stdout: string) {
  const lines = stdout.split("\n").filter((line) => line.trim() !== "")
  const windows = Array.getSomes(yield* Effect.forEach(lines, parseLine))
  if (windows.length === 0) {
    return yield* new AgyUsageUnparsable({ message: `agy /usage printed no quota windows: ${JSON.stringify(stdout.slice(0, 200))}` })
  }
  return windows
})
