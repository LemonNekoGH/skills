import AppKit
import CoreGraphics
import Foundation
import Vision

// Lightweight macOS helper for iOS Simulator (Device Hub / Simulator.app) automation:
//   ios-sim-touch ocr <image.png>               -> JSON array of OCR text boxes in native image pixels
//   ios-sim-touch tap <screenX> <screenY>       -> single left-click touch in macOS logical screen points
//   ios-sim-touch drag <x1> <y1> <x2> <y2> <ms> -> 60 Hz cubic ease-in-out drag in logical screen points

let args = CommandLine.arguments
guard args.count >= 2 else {
  fputs("Usage: ios-sim-touch <ocr|tap|drag> ...\n", stderr)
  exit(1)
}

func postMouse(_ type: CGEventType, _ x: Double, _ y: Double) {
  let pt = CGPoint(x: x, y: y)
  if let ev = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: pt, mouseButton: .left) {
    ev.post(tap: .cghidEventTap)
  }
}

func easeInOutCubic(_ t: Double) -> Double {
  return t < 0.5 ? 4 * t * t * t : 1 - pow(-2 * t + 2, 3) / 2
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

default:
  fputs("Unknown subcommand: \(args[1])\n", stderr)
  exit(2)
}
