// The report as the CLI prints it.

import type { UsageReport, UsageWindow, WindowKind } from "./usage.ts"

const WINDOW_NAMES: Readonly<Record<WindowKind, string>> = { fiveHour: "5-hour", weekly: "weekly" }

const MINUTE = 60_000

// "2d 3h", "4h 12m", "7m"; at least a minute.
export const formatSpan = (millis: number) => {
  const minutes = Math.max(1, Math.round(millis / MINUTE))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days > 0) {
    return `${days}d ${hours}h`
  }
  if (hours > 0) {
    return `${hours}h ${minutes % 60}m`
  }
  return `${minutes}m`
}

const resetText = (resetsAt: string | null, now: number) => {
  if (resetsAt === null) {
    return "unused"
  }
  const left = Date.parse(resetsAt) - now
  if (left <= 0) {
    return "reset since the last check"
  }
  return `resets in ${formatSpan(left)}`
}

const row = (window: UsageWindow, groupWidth: number, now: number) =>
  [window.group.padEnd(groupWidth), WINDOW_NAMES[window.window].padEnd(6), `${window.remainingPercent}%`.padStart(4), resetText(window.resetsAt, now)].join("  ")

const checkedLine = (checkedAt: string | null, now: number) => {
  if (checkedAt === null) {
    return "not checked yet"
  }
  return `checked ${formatSpan(now - Date.parse(checkedAt))} ago`
}

export const formatReport = (report: UsageReport, now: number) => {
  const groupWidth = Math.max(0, ...report.windows.map((window) => window.group.length))
  const lines = [...report.windows.map((window) => row(window, groupWidth, now)), checkedLine(report.checkedAt, now)]
  if (report.error !== null) {
    lines.push(`error: ${report.error.message}`)
  }
  return lines.join("\n")
}
