import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Ui
import "Model.js" as Model

Panel {
  id: root
  moduleName: "agy-usage"
  ipcTarget: "agy-usage"
  manageIpc: false

  readonly property color foreground: bar ? bar.foreground : Color.foreground
  readonly property color urgent: bar ? bar.urgent : Color.urgent
  readonly property color warning: "#e0a050"
  readonly property color dim: Qt.darker(foreground, 1.55)
  readonly property string fontFamily: bar ? bar.fontFamily : Style.font.family

  readonly property var rows: [
    { label: "Gemini · 5-hour", family: Model.isGemini, kind: "fiveHour" },
    { label: "Gemini · weekly", family: Model.isGemini, kind: "weekly" },
    { label: "Claude + GPT · 5-hour", family: Model.isClaudeGpt, kind: "fiveHour" },
    { label: "Claude + GPT · weekly", family: Model.isClaudeGpt, kind: "weekly" }
  ]

  function levelColor(level, fallback) {
    if (level === "critical") return urgent
    if (level === "warn") return warning
    return fallback
  }

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  onOpenedChanged: if (opened) {
    usage.load()
    Qt.callLater(function() { keyCatcher.forceActiveFocus() })
  }

  Service {
    id: usage
    settings: root.settings
  }

  IpcHandler {
    target: root.ipcTarget
    function open(): void { root.open() }
    function close(): void { root.close() }
    function show(): void { root.open() }
    function hide(): void { root.close() }
    function toggle(): void { root.toggle() }
    function refresh(): string { usage.refresh(); return "ok" }
    function status(): string { return Model.tooltip(usage.report, usage.unreachable, Date.now()) }
  }

  // The button keeps the click, hover, tooltip and dimming; its own label is hidden so the glyph can sit beside the number.
  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: Model.barLabel(usage.report, button.vertical)
    labelVisible: false
    fixedWidth: button.vertical ? -1 : barContent.implicitWidth + button.scaledHorizontalMargin * 2
    fixedHeight: button.vertical ? barContent.implicitHeight + button.scaledVerticalPadding * 2 : -1
    foreground: root.levelColor(usage.level, root.bar ? root.bar.barForeground : Color.foreground)
    dimmed: !usage.healthy
    tooltipText: Model.tooltip(usage.report, usage.unreachable, usage.now)
    onPressed: function(buttonCode) {
      if (buttonCode === Qt.RightButton) usage.refresh()
      else root.toggle()
    }

    Grid {
      id: barContent
      anchors.centerIn: parent
      columns: button.vertical ? 1 : 2
      spacing: Style.spaceReal(button.vertical ? 3 : 5)
      horizontalItemAlignment: Grid.AlignHCenter
      verticalItemAlignment: Grid.AlignVCenter
      scale: button.pressScale

      AntigravityGlyph {
        size: Style.bar.iconSize
        color: button.foreground
      }

      Text {
        text: button.text
        color: button.foreground
        font.family: button.fontFamily
        font.pixelSize: button.fontSize
        renderType: Text.NativeRendering
        horizontalAlignment: Text.AlignHCenter
      }
    }
  }

  KeyboardPanel {
    id: panel
    anchorItem: button
    owner: root
    bar: root.bar
    open: root.opened
    focusTarget: keyCatcher
    contentWidth: panel.fittedContentWidth(Style.space(360))
    contentHeight: panel.fittedContentHeight(column.implicitHeight, Style.space(600))

    PanelKeyCatcher {
      id: keyCatcher
      anchors.fill: parent
      onCloseRequested: root.close()
      onActivateRequested: usage.refresh()
      onTabRequested: function(direction) { root.switchPanel(direction) }
      onTextKey: function(t) { if (t.toLowerCase() === "r") usage.refresh() }

      Column {
        id: column
        width: parent.width
        spacing: Style.space(12)

        Text {
          text: "Antigravity usage"
          color: root.foreground
          font.family: root.fontFamily
          font.pixelSize: Style.font.title
        }

        Text {
          textFormat: Text.PlainText
          visible: text !== ""
          width: parent.width
          text: usage.unreachable !== "" ? usage.unreachable : (usage.report && usage.report.error ? usage.report.error.message : "")
          color: root.urgent
          font.family: root.fontFamily
          font.pixelSize: Style.font.bodySmall
          wrapMode: Text.WordWrap
        }

        Repeater {
          model: root.rows

          Column {
            id: quotaRow
            required property var modelData
            readonly property var quota: usage.report ? Model.findWindow(usage.report.windows, modelData.family, modelData.kind) : null
            readonly property real percent: quota ? quota.remainingPercent : -1
            readonly property color fill: root.levelColor(Model.level(percent, usage.warnPercent, usage.criticalPercent), root.foreground)
            width: column.width
            spacing: Style.space(4)

            RowLayout {
              width: parent.width
              spacing: Style.space(8)

              Text {
                text: quotaRow.modelData.label
                color: root.foreground
                font.family: root.fontFamily
                font.pixelSize: Style.font.body
                Layout.fillWidth: true
              }

              Text {
                text: quotaRow.quota ? Math.round(quotaRow.percent) + "%" : "--"
                color: quotaRow.fill
                font.family: root.fontFamily
                font.pixelSize: Style.font.body
              }
            }

            Rectangle {
              id: track
              width: parent.width
              height: Style.space(6)
              radius: height / 2
              color: Qt.rgba(root.foreground.r, root.foreground.g, root.foreground.b, 0.12)

              Rectangle {
                visible: quotaRow.percent > 0
                height: parent.height
                radius: parent.radius
                width: Math.max(height, track.width * Math.min(100, quotaRow.percent) / 100)
                color: quotaRow.fill
                Behavior on width { NumberAnimation { duration: 300 } }
              }
            }

            Text {
              text: quotaRow.quota ? Model.resetText(quotaRow.quota.resetsAt, usage.now) : "No data"
              color: root.dim
              font.family: root.fontFamily
              font.pixelSize: Style.font.caption
            }
          }
        }

        RowLayout {
          width: parent.width
          spacing: Style.space(8)

          Text {
            text: usage.report ? Model.checkedText(usage.report.checkedAt, usage.now) : ""
            color: root.dim
            font.family: root.fontFamily
            font.pixelSize: Style.font.bodySmall
            Layout.fillWidth: true
          }

          Button {
            text: usage.refreshing ? "Refreshing…" : "Refresh"
            iconText: "󰑐"
            iconSpinning: usage.refreshing
            foreground: root.foreground
            fontFamily: root.fontFamily
            tooltipText: "Run agy /usage now (at most once a minute)"
            onClicked: usage.refresh()
          }
        }
      }
    }
  }
}
