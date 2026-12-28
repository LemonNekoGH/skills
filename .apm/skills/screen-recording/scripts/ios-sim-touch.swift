import AppKit
import CoreGraphics
import Foundation
import Vision

// Lightweight macOS helper for iOS Simulator (Device Hub / Simulator.app) automation:
//   ios-sim-touch ocr <image.png>               -> JSON array of OCR text boxes in native image pixels
//   ios-sim-touch tap <screenX> <screenY>       -> single left-click touch in macOS logical screen points
//   ios-sim-touch long-press <screenX> <screenY> [ms] -> stationary press without drag events (default 800 ms)
//   ios-sim-touch right-click <screenX> <screenY> -> secondary click (iPadOS Trackpad/Mouse mode)
//   ios-sim-touch drag <x1> <y1> <x2> <y2> <ms> -> 60 Hz cubic ease-in-out drag in logical screen points
//   ios-sim-touch park <screenX> <screenY>      -> move host pointer out of the capture rect
//   ios-sim-touch activate                      -> bring DeviceHub.app / Simulator.app to front
//   ios-sim-touch windows                       -> JSON list of Simulator/DeviceHub windows & screen scales

let args = CommandLine.arguments
guard args.count >= 2 else {
  fputs("Usage: ios-sim-touch <ocr|tap|right-click|drag|park|activate|windows> ...\n", stderr)
  exit(1)
}

func postMouse(_ type: CGEventType, _ x: Double, _ y: Double, button: CGMouseButton = .left) {
  let pt = CGPoint(x: x, y: y)
  if let ev = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: pt, mouseButton: button) {
    ev.post(tap: .cghidEventTap)
  }
}

func easeInOutCubic(_ t: Double) -> Double {
  return t < 0.5 ? 4 * t * t * t : 1 - pow(-2 * t + 2, 3) / 2
}

func activateSimulator() -> String? {
  let bundleIds = ["com.apple.dt.Devices", "com.apple.iphonesimulator"]
  for bid in bundleIds {
    let apps = NSRunningApplication.runningApplications(withBundleIdentifier: bid)
    if let app = apps.first {
      app.activate(options: [.activateIgnoringOtherApps])
      return bid
    }
  }
  return nil
}

switch args[1] {
case "ocr":
  guard args.count == 3 else {
    fputs("Usage: ios-sim-touch ocr <image.png>\n", stderr)
    exit(2)
  }
  let path = args[2]
  guard let img = NSImage(contentsOfFile: path),
        let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fputs("Failed to load image: \(path)\n", stderr)
    exit(3)
  }
  let w = Double(cg.width)
  let h = Double(cg.height)
  let req = VNRecognizeTextRequest()
  req.recognitionLevel = .accurate
  do {
    try VNImageRequestHandler(cgImage: cg).perform([req])
  } catch {
    fputs("Vision OCR failed: \(error)\n", stderr)
    exit(4)
  }
  var items: [[String: Any]] = []
  for obs in req.results ?? [] {
    let text = obs.topCandidates(1).first?.string ?? ""
    let b = obs.boundingBox
    let x = Int(round(b.origin.x * w))
    let y = Int(round((1.0 - b.origin.y - b.size.height) * h))
    let bw = Int(round(b.size.width * w))
    let bh = Int(round(b.size.height * h))
    items.append([
      "text": text,
      "x": x,
      "y": y,
      "width": bw,
      "height": bh,
      "cx": x + bw / 2,
      "cy": y + bh / 2,
    ])
  }
  let payload: [String: Any] = ["width": Int(w), "height": Int(h), "items": items]
  if let data = try? JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted]),
     let json = String(data: data, encoding: .utf8) {
    print(json)
  }

case "activate":
  if let bid = activateSimulator() {
    print("{\"activated\":\"\(bid)\"}")
  } else {
    fputs("Neither DeviceHub (com.apple.dt.Devices) nor Simulator (com.apple.iphonesimulator) is running.\n", stderr)
    exit(3)
  }

case "park":
  guard args.count == 4, let x = Double(args[2]), let y = Double(args[3]) else {
    fputs("Usage: ios-sim-touch park <screenX> <screenY>\n", stderr)
    exit(2)
  }
  postMouse(.mouseMoved, x, y)

case "tap":
  guard args.count == 4, let x = Double(args[2]), let y = Double(args[3]) else {
    fputs("Usage: ios-sim-touch tap <screenX> <screenY>\n", stderr)
    exit(2)
  }
  postMouse(.mouseMoved, x, y)
  usleep(20_000)
  postMouse(.leftMouseDown, x, y)
  usleep(50_000)
  postMouse(.leftMouseUp, x, y)

case "long-press":
  guard (args.count == 4 || args.count == 5),
        let x = Double(args[2]), let y = Double(args[3]) else {
    fputs("Usage: ios-sim-touch long-press <screenX> <screenY> [durationMs]\n", stderr)
    exit(2)
  }
  let holdMs = args.count == 5 ? (Double(args[4]) ?? 800) : 800
  guard holdMs > 0 else {
    fputs("durationMs must be positive\n", stderr)
    exit(2)
  }
  postMouse(.mouseMoved, x, y)
  usleep(20_000)
  postMouse(.leftMouseDown, x, y)
  usleep(useconds_t(holdMs * 1000))
  postMouse(.leftMouseUp, x, y)

case "right-click":
  guard args.count == 4, let x = Double(args[2]), let y = Double(args[3]) else {
    fputs("Usage: ios-sim-touch right-click <screenX> <screenY>\n", stderr)
    exit(2)
  }
  postMouse(.mouseMoved, x, y)
  usleep(20_000)
  postMouse(.rightMouseDown, x, y, button: .right)
  usleep(50_000)
  postMouse(.rightMouseUp, x, y, button: .right)

case "drag":
  guard args.count == 7,
        let x1 = Double(args[2]), let y1 = Double(args[3]),
        let x2 = Double(args[4]), let y2 = Double(args[5]),
        let durMs = Double(args[6]), durMs > 0 else {
    fputs("Usage: ios-sim-touch drag <x1> <y1> <x2> <y2> <durationMs>\n", stderr)
    exit(2)
  }
  let steps = max(12, Int(round(durMs / 16.6667)))
  postMouse(.mouseMoved, x1, y1)
  usleep(16_000)
  postMouse(.leftMouseDown, x1, y1)
  let t0 = CFAbsoluteTimeGetCurrent()
  let durS = durMs / 1000.0
  for i in 1...steps {
    let target = t0 + (Double(i) / Double(steps)) * durS
    let now = CFAbsoluteTimeGetCurrent()
    if target > now {
      usleep(useconds_t((target - now) * 1_000_000))
    }
    let u = easeInOutCubic(Double(i) / Double(steps))
    postMouse(.leftMouseDragged, x1 + (x2 - x1) * u, y1 + (y2 - y1) * u)
  }
  usleep(25_000)
  postMouse(.leftMouseUp, x2, y2)

case "windows":
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
  var wins: [[String: Any]] = []
  for w in list {
    let owner = w[kCGWindowOwnerName as String] as? String ?? ""
    let layer = w[kCGWindowLayer as String] as? Int ?? -1
    if layer != 0 { continue }
    let low = owner.lowercased()
    if !(low.contains("device") || low.contains("simulator") || low.contains("emulator")) { continue }
    let id = w[kCGWindowNumber as String] as? Int ?? 0
    let name = w[kCGWindowName as String] as? String ?? ""
    let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
    wins.append([
      "id": id,
      "owner": owner,
      "name": name,
      "x": b["X"] ?? 0,
      "y": b["Y"] ?? 0,
      "width": b["Width"] ?? 0,
      "height": b["Height"] ?? 0,
    ])
  }
  var screens: [[String: Any]] = []
  for s in NSScreen.screens {
    screens.append([
      "x": s.frame.origin.x,
      "y": s.frame.origin.y,
      "width": s.frame.size.width,
      "height": s.frame.size.height,
      "scale": s.backingScaleFactor,
    ])
  }
  let payload: [String: Any] = ["windows": wins, "screens": screens]
  if let data = try? JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted]),
     let json = String(data: data, encoding: .utf8) {
    print(json)
  }

default:
  fputs("Unknown subcommand: \(args[1])\n", stderr)
  exit(2)
}
