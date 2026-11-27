import QtQuick
import Quickshell
import Quickshell.Io
import "Model.js" as Model

// Reads the agy-usage server over its Unix socket with curl. Never runs agy: the server alone does, at most every few
// minutes, so polling here only reads its cache.
Item {
  id: root

  property var settings: ({})

  // "" without XDG_RUNTIME_DIR, which a graphical session always has.
  readonly property string socketPath: {
    var base = Quickshell.env("XDG_RUNTIME_DIR")
    return base ? base + "/agy-usage/server.sock" : ""
  }
  readonly property int refreshIntervalSec: Math.max(10, Number(setting("refreshIntervalSec", 60)) || 60)
  readonly property int warnPercent: Number(setting("warnPercent", 20))
  readonly property int criticalPercent: Number(setting("criticalPercent", 5))

  // The last report the server answered, or null.
  property var report: null
  // Why the server could not be asked, or "" when the last ask worked.
  property string unreachable: ""
  readonly property bool refreshing: refreshProcess.running
  readonly property bool healthy: unreachable === "" && report !== null && report.error === null
  readonly property real lowest: report ? Model.lowestGemini(report.windows) : -1
  readonly property string level: Model.level(lowest, warnPercent, criticalPercent)
  // When the outstanding GET started and the latest refresh ended, so a GET that read the cache before a refresh
  // cannot overwrite the refresh's newer answer.
  property double getStartedAt: 0
  property double refreshedAt: 0
  // Bumped every refresh interval so "checked N min ago" and reset times stay current.
  property double now: Date.now()

  function setting(name, fallback) {
    var value = settings ? settings[name] : undefined
    return value === undefined || value === null ? fallback : value
  }

  function curl(method) {
    // -q first: a ~/.curlrc (e.g. write-out) must not change the answer.
    return ["curl", "-q", "-sS", "-f", "--max-time", method === "POST" ? "120" : "5", "--unix-socket", socketPath, "-X", method,
      "http://agy-usage/" + (method === "POST" ? "refresh" : "usage")]
  }

  function load() {
    now = Date.now()
    if (socketPath === "") {
      unreachable = "XDG_RUNTIME_DIR is not set, so the agy-usage socket cannot be found"
      return
    }
    if (usageProcess.running || refreshProcess.running) return
    getStartedAt = Date.now()
    usageProcess.running = true
  }

  // Asks the server to run agy; it does at most once a minute and answers the report either way.
  function refresh() {
    if (refreshProcess.running || socketPath === "") return
    refreshProcess.running = true
  }

  function apply(exitCode, out, err) {
    now = Date.now()
    if (exitCode !== 0) {
      unreachable = exitCode === 7 ? "the agy-usage server is not running (agy-usage service install, or systemctl --user start agy-usage)" : (String(err || "").trim() || "curl exited with " + exitCode)
      return
    }
    var parsed = Model.parseReport(out)
    if (parsed === null) {
      unreachable = "the agy-usage server gave an unreadable answer"
      return
    }
    unreachable = ""
    report = parsed
  }

  Timer {
    interval: root.refreshIntervalSec * 1000
    repeat: true
    running: true
    triggeredOnStart: true
    onTriggered: root.load()
  }

  Process {
    id: usageProcess
    command: root.curl("GET")
    stdout: StdioCollector { id: usageStdout; waitForEnd: true }
    stderr: StdioCollector { id: usageStderr; waitForEnd: true }
    onExited: function(exitCode) {
      if (refreshProcess.running || root.getStartedAt < root.refreshedAt) return
      root.apply(exitCode, usageStdout.text, usageStderr.text)
    }
  }

  Process {
    id: refreshProcess
    command: root.curl("POST")
    stdout: StdioCollector { id: refreshStdout; waitForEnd: true }
    stderr: StdioCollector { id: refreshStderr; waitForEnd: true }
    onExited: function(exitCode) {
      root.refreshedAt = Date.now()
      root.apply(exitCode, refreshStdout.text, refreshStderr.text)
    }
  }
}
