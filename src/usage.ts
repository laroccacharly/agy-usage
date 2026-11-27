// The quota report: what the server answers, the CLI prints and the plugin shows.

import { Schema } from "effect"
import { UsageError } from "./errors.ts"

// An ISO timestamp; anything Date.parse cannot read is rejected, so the times computed from it are numbers.
export const Timestamp = Schema.String.check(Schema.makeFilter((text: string) => !Number.isNaN(Date.parse(text)) || "not a timestamp"))

export const WindowKind = Schema.Literals(["weekly", "fiveHour"])
export type WindowKind = typeof WindowKind.Type

export const UsageWindow = Schema.Struct({
  // As agy names it, e.g. "Gemini Models" or "Claude and GPT models".
  group: Schema.String,
  window: WindowKind,
  remainingPercent: Schema.Finite,
  // null while the window is unused.
  resetsAt: Schema.NullOr(Timestamp),
})
export type UsageWindow = typeof UsageWindow.Type

// One successful `agy -p /usage`.
export const Snapshot = Schema.Struct({
  checkedAt: Timestamp,
  windows: Schema.Array(UsageWindow),
})
export type Snapshot = typeof Snapshot.Type

// The last good snapshot, if any, with the error of the latest run when it failed.
export const UsageReport = Schema.Struct({
  checkedAt: Schema.NullOr(Timestamp),
  windows: Schema.Array(UsageWindow),
  error: Schema.NullOr(UsageError),
})
export type UsageReport = typeof UsageReport.Type
