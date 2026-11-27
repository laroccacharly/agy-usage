// The Omarchy widget's parsing and formatting (plugin/Model.js), loaded the way QML imports it: a plain script.
import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createContext, runInContext } from "node:vm"

interface Window {
  readonly group: string
  readonly window: string
  readonly remainingPercent: number
  readonly resetsAt: string | null
}
interface Report {
  readonly checkedAt: string | null
  readonly windows: ReadonlyArray<Window>
  readonly error: { readonly tag: string; readonly message: string } | null
}
interface Model {
  parseReport(text: string): Report | null
  lowestGemini(windows: ReadonlyArray<Window>): number
  barLabel(report: Report | null, vertical: boolean): string
  level(percent: number, warn: number, critical: number): string
  resetText(resetsAt: string | null, now: number): string
  checkedText(checkedAt: string | null, now: number): string
  findWindow(windows: ReadonlyArray<Window>, family: (group: string) => boolean, kind: string): Window | null
  readonly isClaudeGpt: (group: string) => boolean
  tooltip(report: Report | null, unreachable: string, now: number): string
}

const context = {}
createContext(context)
runInContext(readFileSync(join(import.meta.dir, "..", "plugin", "Model.js"), "utf8"), context)
const model: Model = runInContext("({ parseReport, lowestGemini, barLabel, level, resetText, checkedText, findWindow, isClaudeGpt, tooltip })", context)

const NOW = Date.parse("2026-11-27T16:00:00Z")

// What GET /usage answers.
const answer = JSON.stringify({
  checkedAt: "2026-11-27T15:57:00.000Z",
  windows: [
    { group: "Gemini Models", window: "weekly", remainingPercent: 93, resetsAt: "2026-12-03T15:17:07.000Z" },
    { group: "Gemini Models", window: "fiveHour", remainingPercent: 18, resetsAt: "2026-11-27T18:36:46.000Z" },
    { group: "Claude and GPT models", window: "weekly", remainingPercent: 100, resetsAt: null },
    { group: "Claude and GPT models", window: "fiveHour", remainingPercent: 100, resetsAt: null },
  ],
  error: { _tag: "AgyNotSignedIn", message: "sign in" },
})

test("reads the server's report and labels the bar with the lowest Gemini window", () => {
  const report = model.parseReport(answer)
  expect(report?.error).toEqual({ tag: "AgyNotSignedIn", message: "sign in" })
  expect(model.barLabel(report, false)).toBe("G 18%")
  expect(model.barLabel(report, true)).toBe("G\n18")
  expect(model.barLabel(null, false)).toBe("G --")
  expect(model.parseReport("not json")).toBeNull()
})

test("colors below the warning and critical thresholds", () => {
  expect(model.level(18, 20, 5)).toBe("warn")
  expect(model.level(4, 20, 5)).toBe("critical")
  expect(model.level(50, 20, 5)).toBe("ok")
  expect(model.level(-1, 20, 5)).toBe("ok")
})

test("formats reset and check times", () => {
  const report = model.parseReport(answer)
  const claudeWeekly = model.findWindow(report?.windows ?? [], model.isClaudeGpt, "weekly")
  expect(model.resetText(claudeWeekly?.resetsAt ?? null, NOW)).toBe("unused")
  expect(model.resetText("2026-11-27T18:36:46.000Z", NOW)).toBe("resets in 2h 37m")
  expect(model.resetText("2026-12-03T15:17:07.000Z", NOW)).toBe("resets in 5d 23h")
  expect(model.checkedText(report?.checkedAt ?? null, NOW)).toBe("Checked 3 min ago")
  expect(model.tooltip(null, "the agy-usage server is not running", NOW)).toContain("not running")
})
