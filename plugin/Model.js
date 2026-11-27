// Pure helpers for the agy-usage widget: read the server's report and format what the bar and the popup show.
// No QML here, so the tests load it in a plain JS context.

var MINUTE = 60000

// The report `GET /usage` answers, or null when the text is not one.
function parseReport(text) {
  var raw
  try {
    raw = JSON.parse(String(text || ""))
  } catch (e) {
    return null
  }
  if (!raw || typeof raw !== "object" || !(raw.windows instanceof Array)) return null
  var windows = []
  for (var i = 0; i < raw.windows.length; i++) {
    var w = raw.windows[i] || {}
    windows.push({
      group: String(w.group || ""),
      window: String(w.window || ""),
      remainingPercent: Number(w.remainingPercent) || 0,
      resetsAt: typeof w.resetsAt === "string" ? w.resetsAt : null,
    })
  }
  var error = raw.error && typeof raw.error === "object" ? { tag: String(raw.error._tag || ""), message: String(raw.error.message || "") } : null
  return {
    checkedAt: typeof raw.checkedAt === "string" ? raw.checkedAt : null,
    windows: windows,
    error: error,
  }
}

function isGemini(group) {
  return /^gemini/i.test(group)
}

function isClaudeGpt(group) {
  return /claude|gpt/i.test(group)
}

// The window of the family (`isGemini` or `isClaudeGpt`) and kind ("fiveHour" or "weekly"), or null. The lowest when
// agy reports several groups of one family, so the popup shows the window the bar warns about.
function findWindow(windows, family, kind) {
  var found = null
  for (var i = 0; i < windows.length; i++) {
    var w = windows[i]
    if (!family(w.group) || w.window !== kind) continue
    if (found === null || w.remainingPercent < found.remainingPercent) found = w
  }
  return found
}

// The lowest remaining percentage among the Gemini windows, or -1 when there is none.
function lowestGemini(windows) {
  var lowest = -1
  for (var i = 0; i < windows.length; i++) {
    if (!isGemini(windows[i].group)) continue
    if (lowest < 0 || windows[i].remainingPercent < lowest) lowest = windows[i].remainingPercent
  }
  return lowest
}

// "G 93%"; stacked as "G" over "93" on a vertical bar, which is too narrow for the line.
function barLabel(report, vertical) {
  var lowest = report ? lowestGemini(report.windows) : -1
  var value = lowest < 0 ? "--" : String(Math.round(lowest))
  return vertical ? "G\n" + value : "G " + value + (lowest < 0 ? "" : "%")
}

// "critical" below `critical` percent, "warn" below `warn`, else "ok".
function level(percent, warn, critical) {
  if (percent < 0) return "ok"
  if (percent < critical) return "critical"
  if (percent < warn) return "warn"
  return "ok"
}

// "2d 3h", "4h 12m", "7m"; at least a minute.
function formatSpan(millis) {
  var minutes = Math.max(1, Math.round(millis / MINUTE))
  var days = Math.floor(minutes / 1440)
  var hours = Math.floor((minutes % 1440) / 60)
  if (days > 0) return days + "d " + hours + "h"
  if (hours > 0) return hours + "h " + (minutes % 60) + "m"
  return minutes + "m"
}

function resetText(resetsAt, now) {
  if (!resetsAt) return "unused"
  var at = Date.parse(resetsAt)
  if (isNaN(at)) return ""
  if (at <= now) return "reset since the last check"
  return "resets in " + formatSpan(at - now)
}

function checkedText(checkedAt, now) {
  if (!checkedAt) return "Not checked yet"
  var at = Date.parse(checkedAt)
  if (isNaN(at)) return ""
  var minutes = Math.floor(Math.max(0, now - at) / MINUTE)
  if (minutes < 1) return "Checked just now"
  if (minutes < 60) return "Checked " + minutes + " min ago"
  return "Checked " + formatSpan(now - at) + " ago"
}

// The bar's tooltip; `unreachable` is why the server could not be asked, or "".
function tooltip(report, unreachable, now) {
  if (unreachable !== "") return "Antigravity usage: " + unreachable
  if (!report) return "Antigravity usage: no data yet"
  var lines = ["Antigravity usage"]
  for (var i = 0; i < report.windows.length; i++) {
    var w = report.windows[i]
    lines.push(w.group + " " + windowName(w.window) + ": " + Math.round(w.remainingPercent) + "% · " + resetText(w.resetsAt, now))
  }
  lines.push(checkedText(report.checkedAt, now))
  if (report.error) lines.push(report.error.message)
  return lines.join("\n")
}

function windowName(kind) {
  return kind === "fiveHour" ? "5-hour" : kind === "weekly" ? "weekly" : kind
}
