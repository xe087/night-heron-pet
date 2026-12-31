// Build: xcrun swiftc -O -parse-as-library native/perches.swift -o native/perches
import Foundation
import CoreGraphics
import ScreenCaptureKit

struct Box: Codable, Equatable {
    let id, pid, layer: Int
    let x, y, w, h: Double
}
struct Edge: Codable { let x1, x2, y: Double }
struct Frame: Encodable {
    var boxes: [Box]
    var edges: [Edge] = []
    var status = "tops"
}

// Keep small windows and floating panels as occluders, not just landing targets.
func windows(_ own: Int, _ bounds: CGRect) -> [Box] {
    let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
    return (info as? [[String: Any]] ?? []).compactMap { item in
        guard let pid = item[kCGWindowOwnerPID as String] as? Int, pid != own,
              let id = item[kCGWindowNumber as String] as? Int,
              let layer = item[kCGWindowLayer as String] as? Int, layer >= 0,
              (item[kCGWindowAlpha as String] as? Double ?? 1) > 0.05,
              let dict = item[kCGWindowBounds as String] as? NSDictionary,
              let r = CGRect(dictionaryRepresentation: dict), r.intersects(bounds) else { return nil }
        // Cursor sprites, Dock backdrop and BetterDisplay dimming are not opaque windows.
        let owner = item[kCGWindowOwnerName as String] as? String
        if layer >= 2147483630 && r.width <= 64 && r.height <= 64 { return nil }
        if r.contains(bounds) && (layer == CGWindowLevelForKey(.dockWindow) || (layer == 2147483629 && owner == "BetterDisplay")) { return nil }
        return Box(id: id, pid: pid, layer: layer, x: r.minX, y: r.minY, w: r.width, h: r.height)
    }
}

// Compare adjacent rows, permitting tiny breaks but rejecting text runs and noisy textures.
// The bitmap is drawn to display points first, so Retina pixels never reach the renderer.
func scan(_ image: CGImage, _ rect: CGRect) -> [Edge] {
    let w = Int(rect.width), h = Int(rect.height)
    guard w >= 96, h >= 2, w <= 16384, h <= 16384, w*h <= 24000000,
          let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w*4,
              space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue),
          let storage = context.data else { return [] }
    context.interpolationQuality = .medium
    context.draw(image, in: CGRect(origin: .zero, size: rect.size))
    let pixels = storage.assumingMemoryBound(to: UInt8.self)
    var edges: [Edge] = []
    for y in 1..<h {
        var start = 0, last = -1, count = 0, polarity = 0, strong = 0
        func flush() {
            let length = last-start+1
            // Long uniform separators survive Retina downsampling at very low contrast.
            let faint = strong * 2 < count
            if length >= (faint ? 128 : 96) && count*100 >= length*(faint ? 90 : 78) {
                edges.append(Edge(x1: rect.minX+Double(start), x2: rect.minX+Double(last+1), y: rect.minY+Double(y)))
            }
            count = 0; strong = 0
        }
        for x in 0..<w {
            let i = (y*w+x)*4, j = i-w*4
            let r = Int(pixels[i])-Int(pixels[j])
            let g = Int(pixels[i+1])-Int(pixels[j+1])
            let b = Int(pixels[i+2])-Int(pixels[j+2])
            let d = abs(r) > abs(g) ? r : g
            let delta = abs(d) > abs(b) ? d : b
            if abs(delta) < 4 { continue }
            let sign = delta > 0 ? 1 : -1
            if count > 0 && (x-last > 9 || sign != polarity) { flush() }
            if count == 0 { start = x; polarity = sign }
            last = x; count += 1
            if abs(delta) >= 8 { strong += 1 }
        }
        flush()
        if edges.count >= 2048 { break }
    }
    return edges
}

@available(macOS 14.0, *)
func capture(_ pid: Int, _ id: CGDirectDisplayID, _ rect: CGRect) async throws -> CGImage? {
    let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
    guard let display = content.displays.first(where: { $0.displayID == id }) else { return nil }
    let own = content.windows.filter { $0.owningApplication?.processID == Int32(pid) }
    let filter = SCContentFilter(display: display, excludingWindows: own)
    let config = SCStreamConfiguration()
    config.width = Int(rect.width); config.height = Int(rect.height)
    config.showsCursor = false; config.capturesAudio = false
    return try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
}

@main struct Perches {
    static func main() async throws {
        let args = CommandLine.arguments
        if args.contains("--request-access") {
            // Explicit user action only. Never prompt in a sampling loop.
            _ = CGRequestScreenCaptureAccess()
            return
        }
        if args.contains("--test") {
            for scale in [1, 2] {
                let ctx = CGContext(data: nil, width: 400*scale, height: 300*scale, bitsPerComponent: 8, bytesPerRow: 0,
                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
                ctx.scaleBy(x: CGFloat(scale), y: CGFloat(scale))
                ctx.setFillColor(gray: 1, alpha: 1)
                ctx.fill(CGRect(x: 20, y: 108, width: 250, height: 2))
                ctx.fill(CGRect(x: 20, y: 50, width: 80, height: 2))
                ctx.setFillColor(red: 0.024, green: 0.024, blue: 0.024, alpha: 1)
                ctx.fill(CGRect(x: 30, y: 20, width: 300, height: 1))
                ctx.setFillColor(gray: 1, alpha: 1)
                for x in stride(from: 30, through: 270, by: 30) {
                    ctx.fill(CGRect(x: x, y: 75, width: 25, height: 1))
                }
                let lines = scan(ctx.makeImage()!, CGRect(x: -20, y: 10, width: 400, height: 300))
                precondition(lines.contains { $0.x1 == 0 && $0.x2 == 250 && $0.y == 200 })
                precondition(lines.contains { $0.y == 289 && $0.x2-$0.x1 >= 290 })
                precondition(lines.contains { $0.y == 234 && $0.x2-$0.x1 >= 260 })
                precondition(!lines.contains { $0.y == 258 })
            }
            print("1x/2x scan OK"); return
        }
        guard args.count > 1, let pid = Int(args[1]) else { return }
        let id = CGMainDisplayID(), bounds = CGDisplayBounds(id)
        var frame = Frame(boxes: windows(pid, bounds))
        if args.contains("--lines") {
            if #available(macOS 14.0, *) {
                if !CGPreflightScreenCaptureAccess() { frame.status = "denied" }
                else if let image = try? await capture(pid, id, bounds) {
                    let after = windows(pid, bounds)
                    if after.filter({ $0.layer == 0 }) == frame.boxes.filter({ $0.layer == 0 }) && bounds == CGDisplayBounds(id) {
                        frame.boxes = after
                        frame.edges = scan(image, bounds); frame.status = "ok"
                    } else { frame = Frame(boxes: after, status: "moving") }
                } else { frame.status = "unavailable" }
            } else { frame.status = "unsupported" }
        }
        FileHandle.standardOutput.write(try JSONEncoder().encode(frame))
    }
}
