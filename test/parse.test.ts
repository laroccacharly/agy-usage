import { expect, test } from "bun:test"
import { Effect } from "effect"
import { parseUsage } from "../src/parse.ts"

// Captured from `agy -p "/usage"` on a Google account login.
const REAL_OUTPUT = [
  "Gemini Models\tWeekly Limit Remaining\t93%\t2026-12-03T15:17:07Z",
  "Gemini Models\tFive Hour Limit Remaining\t98%\t2026-11-27T18:36:46Z",
  "Claude and GPT models\tWeekly Limit Remaining\t100%\t1970-01-01T00:00:00Z",
  "Claude and GPT models\tFive Hour Limit Remaining\t100%\t1970-01-01T00:00:00Z",
  "",
].join("\n")

test("parses every window of the real output, with an unused window's reset as null", () => {
  expect(Effect.runSync(parseUsage(REAL_OUTPUT))).toEqual([
    { group: "Gemini Models", window: "weekly", remainingPercent: 93, resetsAt: "2026-12-03T15:17:07.000Z" },
    { group: "Gemini Models", window: "fiveHour", remainingPercent: 98, resetsAt: "2026-11-27T18:36:46.000Z" },
    { group: "Claude and GPT models", window: "weekly", remainingPercent: 100, resetsAt: null },
    { group: "Claude and GPT models", window: "fiveHour", remainingPercent: 100, resetsAt: null },
  ])
})

test("skips lines that are not quota rows", () => {
  const windows = Effect.runSync(parseUsage(`Checking usage…\n${REAL_OUTPUT}\nGemini Models\tDaily Limit Remaining\t50%\t2026-11-28T00:00:00Z\n`))
  expect(windows).toHaveLength(4)
})

test("fails on output without quota rows", () => {
  const error = Effect.runSync(Effect.flip(parseUsage("You are using an API key.\n")))
  expect(error._tag).toBe("AgyUsageUnparsable")
})

test("fails on a quota row with a broken or out-of-range percentage", () => {
  for (const percent of ["lots", "250%", `${"9".repeat(400)}%`]) {
    const error = Effect.runSync(Effect.flip(parseUsage(`Gemini Models\tWeekly Limit Remaining\t${percent}\t2026-12-03T15:17:07Z`)))
    expect(error._tag).toBe("AgyUsageUnparsable")
  }
})

test("fails on a known window's row with a missing field", () => {
  const error = Effect.runSync(Effect.flip(parseUsage(`${REAL_OUTPUT}Gemini Models\tFive Hour Limit Remaining\t12%\n`)))
  expect(error._tag).toBe("AgyUsageUnparsable")
})
