// 通用小工具（UMD：Electron 渲染层和 Node 测试都能加载）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.NH = root.NH || {}; root.NH.Util = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const chance = (p) => Math.random() < p;

  // 带权随机：items = [{weight, ...}]
  function weightedPick(items) {
    let total = 0;
    for (const it of items) total += Math.max(0, it.weight || 0);
    if (total <= 0) return items[0] || null;
    let r = Math.random() * total;
    for (const it of items) {
      r -= Math.max(0, it.weight || 0);
      if (r <= 0) return it;
    }
    return items[items.length - 1];
  }

  // 可复现随机数（测试用）
  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  // 缓动
  const ease = {
    linear: (t) => t,
    inOut: (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
    out: (t) => 1 - Math.pow(1 - t, 3),
    outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    inQuad: (t) => t * t,
  };

  return { clamp, lerp, rand, randInt, pick, chance, weightedPick, makeRng, ease };
});
