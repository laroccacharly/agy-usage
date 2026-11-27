import QtQuick
import QtQuick.Shapes

// The Antigravity arch, drawn as a path rather than an image so it takes the bar's color, warn and critical included.
Item {
  id: root

  property color color: "white"
  property real size: 12

  readonly property real viewBox: 16

  implicitWidth: size
  implicitHeight: size

  Shape {
    width: root.viewBox
    height: root.viewBox
    scale: root.size / root.viewBox
    transformOrigin: Item.TopLeft
    preferredRendererType: Shape.CurveRenderer

    ShapePath {
      fillColor: root.color
      strokeColor: "transparent"
      PathSvg {
        path: "M14.1452 14.6818C14.9937 15.3182 16.2664 14.894 15.0997 13.7273C11.5998 10.3333 12.3421 1 7.99366 1C3.64518 1 4.3876 10.3333 0.887603 13.7273C-0.385123 15 0.993664 15.3182 1.84215 14.6818C5.13002 12.4545 4.9179 8.5303 7.99366 8.5303C11.0694 8.5303 10.8573 12.4545 14.1452 14.6818Z"
      }
    }
  }
}
