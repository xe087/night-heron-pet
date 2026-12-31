'use strict';

// Quartz 与 Electron 均用逻辑点；先在全局坐标裁剪，再转覆盖层坐标。
function visible(boxes, index, display, pos, start, end, vertical = false) {
  const { bounds: b, workArea: a } = display;
  const bottom = b.y + (b.height ?? (a.y + a.height - b.y));
  if (vertical ? pos < b.x || pos > b.x + b.width : pos < b.y + 138 || pos > bottom) return [];
  const min = vertical ? 48 : 96;
  let spans = [[Math.max(start, vertical ? b.y : b.x), Math.min(end, vertical ? bottom : b.x + b.width)]];
  for (let i = 0; i < index && spans.length; ++i) {
    const o = boxes[i];
    const across = vertical ? o.x : o.y;
    if (pos < across || pos > across + (vertical ? o.w : o.h)) continue;
    const lo = vertical ? o.y : o.x, hi = lo + (vertical ? o.h : o.w);
    spans = spans.flatMap(([l, r]) => [[l, Math.min(r, lo)], [Math.max(l, hi), r]])
      .filter(([l, r]) => r - l >= min);
  }
  return spans.filter(([l, r]) => r - l >= min);
}

function createTracker() {
  let cache = new Map(), serial = 0;
  function update({ boxes, edges = [], status }, display) {
    const walls = [], bottoms = [];
    const tops = [], lines = [], next = new Map();
    const b = display.bounds, now = Date.now();
    for (const [index, w] of boxes.entries()) {
      if (w.layer !== 0 || !(w.w > 0 && w.h > 0)) continue;
      const key = `${w.pid}:${w.id}`;
      const prior = cache.get(key);
      let rows = new Map();
      if (status === "ok") {
        for (const e of edges) {
          const dy = e.y - w.y;
          if (dy < 8 || dy > w.h - 2 || e.y > display.workArea.y + display.workArea.height) continue;
          const spans = visible(boxes, index, display, e.y, Math.max(w.x, e.x1), Math.min(w.x + w.w, e.x2));
          if (!spans.length) continue;
          if (!rows.has(dy)) rows.set(dy, []);
          for (const [l, r] of spans) rows.get(dy).push([l - w.x, r - w.x]);
        }
        // Merge the two sides of a thin rule without merging disjoint columns.
        let previous = -Infinity;
        for (const dy of [...rows.keys()].sort((a,b) => a-b)) {
          if (dy - previous <= 4) {
            // 同一行附近的两栏可能各有一条独立的线。
            const kept = rows.get(dy).filter(([l,r]) =>
              !rows.get(previous).some(([a,b]) => Math.min(r,b)-Math.max(l,a) >= .8*(r-l)));
            if (kept.length) rows.set(dy,kept);
            else rows.delete(dy);
          }
          else previous = dy;
        }
      } else if (["tops", "moving"].includes(status) && prior?.width === w.w && prior.height === w.h && now - prior.sampled < 3000) {
        rows = prior.rows;
      }
      const ids = new Map(), used = new Set();
      const segments = new Map();
      next.set(key, { rows, width: w.w, height: w.h, ids, segments, sampled: status === "ok" ? now : prior?.sampled });
      // 每条边按窗口局部重叠量匹配，拆分时最大重叠段优先继承旧 ID。
      function emit(lineId, source, pos, spans, facing = 0) {
        const vertical = facing !== 0, origin = vertical ? w.y : w.x;
        const current = spans.flatMap(([left, right]) =>
          visible(boxes, index, display, pos, origin + left, origin + right, vertical)
            .map(([l, r]) => ({ start: l - origin, end: r - origin })));
        segments.set(lineId, current);
        const matches = [];
        for (const old of prior?.segments.get(lineId) || []) {
          for (const part of current) {
            const overlap = Math.min(old.end, part.end) - Math.max(old.start, part.start);
            if (overlap > 0) matches.push({ old, part, overlap });
          }
        }
        const taken = new Set();
        for (const { old, part } of matches.sort((a,b) => b.overlap - a.overlap)) {
          if (part.id || taken.has(old.id)) continue;
          part.id = old.id; taken.add(old.id);
        }
        for (const part of current) {
          part.id ??= `${w.id}_${lineId}_${++serial}`;
          const base = { id: part.id, lineId, source, winId: w.id, pid: w.pid };
          if (vertical) {
            const x = pos - b.x, y1 = w.y + part.start - b.y, y2 = w.y + part.end - b.y;
            walls.push({ ...base, x, y1, y2, facing, anchor: { x, y: (y1 + y2) / 2 } });
          } else {
            const target = source === "line" ? lines : source === "top" ? tops : bottoms;
            target.push({ ...base, x1: w.x + part.start - b.x, x2: w.x + part.end - b.x, y: pos - b.y });
          }
        }
      }
      emit("top", "top", w.y, [[0, w.w]]);
      emit("bottom", "bottom", w.y + w.h, [[0, w.w]]);
      emit("left", "wall", w.x, [[0, w.h]], 1);
      emit("right", "wall", w.x + w.w, [[0, w.h]], -1);
      for (const [dy, spans] of rows) {
        const nearby = [...(prior?.ids || [])].filter(([old, id]) => Math.abs(old - dy) <= 2 && !used.has(id));
        nearby.sort(([a],[c]) => Math.abs(a - dy) - Math.abs(c - dy));
        const lineId = nearby[0]?.[1] || `l${++serial}`;
        ids.set(dy, lineId); used.add(lineId);
        emit(lineId, "line", w.y + dy, spans);
      }
    }
    cache = next;
    update.walls = walls;
    // Dense lists must not discard the last rows just because they came last.
    if(lines.length>128) {
      const spaced=Array.from({length:128},(_,i)=>lines[Math.round(i*(lines.length-1)/127)]);
      return tops.concat(bottoms,spaced);
    }
    return tops.concat(bottoms,lines);
  }
  update.walls = [];
  return update;
}

// macOS may move the transparent window below the menu bar. All exported
// points, including the work-area floor, must share the canvas origin.
function overlayDisplay(display, content) {
  const {bounds:b,workArea:a}=display;
  const width=Math.min(content.width,b.x+b.width-content.x);
  const height=Math.min(content.height,b.y+b.height-content.y);
  return {bounds:{x:content.x,y:content.y,width,height},workArea:a,
    bottom:Math.min(height,a.y+a.height-content.y)};
}
module.exports = { createTracker, overlayDisplay };
