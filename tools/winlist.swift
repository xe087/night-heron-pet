// 列出屏幕上「可见的窗口顶边」线段（前面 → 后面），给桌宠当可站立的水平面。
// 被前面窗口挡住的顶边不输出；不需要辅助功能/录屏权限（CGWindowList 可读 bounds 与层级）。
import CoreGraphics
import Foundation

let myPid = CommandLine.arguments.count > 1 ? Int(CommandLine.arguments[1]) ?? -1 : -1
struct R { let id: Int; let x: CGFloat; let y: CGFloat; let w: CGFloat; let h: CGFloat; let pid: Int }
var wins: [R] = []
if let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] {
    for w in list {
        guard let b = w[kCGWindowBounds as String] as? [String: Any],
              let x = b["X"] as? CGFloat, let y = b["Y"] as? CGFloat,
              let width = b["Width"] as? CGFloat, let height = b["Height"] as? CGFloat else { continue }
        let layer = (w[kCGWindowLayer as String] as? Int) ?? 0
        let alpha = (w[kCGWindowAlpha as String] as? CGFloat) ?? 1
        let pid = (w[kCGWindowOwnerPID as String] as? Int) ?? -1
        let wid = (w[kCGWindowNumber as String] as? Int) ?? -1
        if layer != 0 || alpha < 0.3 || pid == myPid { continue }
        if width < 120 || height < 90 { continue }
        wins.append(R(id: wid, x: x, y: y, w: width, h: height, pid: pid))
        if wins.count >= 16 { break }
    }
}
func subtract(_ segs: [(CGFloat, CGFloat)], _ a: CGFloat, _ b: CGFloat) -> [(CGFloat, CGFloat)] {
    var out: [(CGFloat, CGFloat)] = []
    for s in segs {
        if b <= s.0 || a >= s.1 { out.append(s); continue }
        if a > s.0 { out.append((s.0, a)) }
        if b < s.1 { out.append((b, s.1)) }
    }
    return out
}
var result: [[String: Any]] = []
for (i, r) in wins.enumerated() {
    var segs: [(CGFloat, CGFloat)] = [(r.x, r.x + r.w)]
    let yTop = r.y
    for j in 0..<i {
        let o = wins[j]
        // 前面窗口的矩形盖住了这条顶边所在的水平线 → 这段顶边看不见
        if o.y <= yTop + 3 && o.y + o.h >= yTop - 2 {
            segs = subtract(segs, o.x, o.x + o.w)
        }
    }
    var segIdx = 0
    for s in segs where s.1 - s.0 >= 96 {
        result.append(["id": r.id, "seg": segIdx, "x1": Double(s.0), "x2": Double(s.1), "y": Double(yTop), "pid": r.pid])
        segIdx += 1
        if result.count >= 24 { break }
    }
    if result.count >= 24 { break }
}
if let data = try? JSONSerialization.data(withJSONObject: result), let s = String(data: data, encoding: .utf8) { print(s) }
