(function (root) {
  'use strict';
  // 被遮挡后只允许重认同一扇窗的同一条线。
  function resolve(lines, old, x) {
    if (!old) return null;
    const choices = lines.filter(s => s.winId === old.winId && s.lineId === old.lineId &&
      (old.pid == null || s.pid === old.pid));
    const contains = s => s.source === "wall" ? x >= s.y1 && x <= s.y2 : x >= s.x1 && x <= s.x2;
    const exact = choices.find(s => s.id === old.id);
    if (exact && (choices.length === 1 || contains(exact))) return exact;
    return choices.find(contains) || null;
  }
  function ratio(s, x) { return Math.max(0, Math.min(1, (x-s.x1)/Math.max(1,s.x2-s.x1))); }
  function anchor(s, r) { return Math.max(s.x1+8, Math.min(s.x2-8, s.x1+r*(s.x2-s.x1))); }
  // 接触点使用覆盖层逻辑坐标，不对窗口边缘加像素补偿。
  function contact(s, r = 0.5) {
    if (s.source === "wall") return { x: s.x, y: anchor({ x1: s.y1, x2: s.y2 }, r) };
    return { x: anchor(s, r), y: s.y };
  }
  function crossing(lines, x, from, to) {
    let best = null;
    for (const s of lines) {
      if (s.source === "wall" || x < s.x1 || x > s.x2 || s.y < from-.6 || s.y > to+.6) continue;
      if (!best || s.y < best.y) best = s;
    }
    return best;
  }
  function nearby(lines, x, y, speed) {
    if (speed >= 380) return null;
    let best = null, distance = 22;
    for (const s of lines) {
      const d = Math.abs(s.y-y);
      if (x < s.x1 || x > s.x2 || d > distance || (best && d === distance)) continue;
      best = s;
      distance = d;
    }
    return best;
  }
  const api = { nearby, resolve, ratio, anchor, contact, crossing };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NH.Perch = api;
})(globalThis);
