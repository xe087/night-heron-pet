(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.NH = root.NH || {}; root.NH.FieldJournal = factory(); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const KEY = 'nh_field_journal_v1';
  const events = ['fish', 'pet', 'feed', 'flight', 'sleep', 'play'];
  const milestones = [
    ['fish', 1, '初探浅滩', '捕获'],
    ['pet', 5, '梳羽好友', '抚摸'],
    ['feed', 5, '河畔食客', '喂食'],
    ['flight', 3, '掠水飞羽', '飞行'],
    ['sleep', 3, '芦间好梦', '小憩'],
    ['play', 5, '嬉水搭档', '玩耍'],
    ['species', 3, '浅滩博物家', '收集种类'],
    ['perfect', 5, '凝神一击', '完美捕获'],
    ['fish', 30, '夜钓大师', '捕获']
  ];
  const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
  const clean = (s, limit) => typeof s === 'string'
    ? s.slice(0, limit).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').trim() : '';

  function create(storage) {
    let saved;
    try {
      const raw = storage.getItem(KEY);
      if (typeof raw === 'string' && raw.length <= 65536) saved = JSON.parse(raw);
    } catch (_) { /* 存储不可读时仅保留本次会话 */ }
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {};
    const stats = Object.fromEntries(events.map(k => [k, count(saved[k])]));
    const ids = new Set(Array.isArray(saved.ids) ? saved.ids.slice(0, 128)
      .map(id => clean(id, 64)).filter(Boolean) : []);
    stats.species = ids.size;
    stats.fish = Math.max(stats.fish, ids.size);
    stats.perfect = Math.min(stats.fish, count(saved.perfect));
    let last = stats.fish ? clean(saved.last, 12) : '';
    const reached = ([key, goal]) => stats[key] >= goal;
    let title = milestones.find(m => reached(m) && m[2] === saved.title)?.[2]
      || milestones.filter(reached).pop()?.[2] || '岸边见习生';

    function record(event, detail) {
      if (!events.includes(event)) return '';
      const before = milestones.map(reached);
      if (event === 'fish') {
        const id = Number.isSafeInteger(detail?.id) ? String(detail.id) : clean(detail?.id, 64);
        if (!id) return '';
        if (ids.size < 128) ids.add(id);
        stats.species = ids.size;
        last = clean(detail.name, 12) || '未知猎物';
        if (detail.perfect === true && stats.perfect < Number.MAX_SAFE_INTEGER) stats.perfect++;
      }
      if (stats[event] < Number.MAX_SAFE_INTEGER) stats[event]++;
      // 同次命中多个里程碑时只弹出表中优先级最高的称号。
      const unlocked = milestones.filter((m, i) => !before[i] && reached(m)).pop()?.[2] || '';
      if (unlocked) title = unlocked;
      try {
        storage.setItem(KEY, JSON.stringify({ ...stats, ids: [...ids], last, title }));
      } catch (_) { /* 配额不足不影响观察 */ }
      return unlocked;
    }

    function draw(ctx, x, y, now, affinity = 0) {
      const ink = '#244c48', moss = '#466d60', paper = '#fff9e9';
      const box = (left, top, w, h, r, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(left, top, w, h, r);
        else ctx.rect(left, top, w, h);
        ctx.fill();
      };
      const text = (value, left, top, width, size = 12, color = ink) => {
        ctx.fillStyle = color;
        ctx.font = `600 ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
        ctx.fillText(value, left, top, width);
      };
      ctx.save();
      try {
        ctx.translate(x, y);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        box(0, 0, 260, 190, 16, ink);
        box(1, 1, 258, 188, 15, paper);
        box(9, 9, 242, 38, 11, ink);
        // 月轮与随时间舒展的水纹。
        const wave = Math.sin((Number.isFinite(now) ? now : 0) / 950) * 2;
        box(26, 16, 15, 15, 8, '#ffcf7c');
        box(20 - wave, 33, 27 + wave * 2, 2, 1, '#a4d8c2');
        box(26 + wave, 37, 15, 2, 1, '#a4d8c2');
        text('夜鹭观察手记', 56, 28, 104, 15, paper);
        text(title, 170, 28, 73, 12, '#ffdc99');
        text(`捕获 ${stats.fish} 次`, 16, 66, 76, 13);
        text(`图鉴 ${ids.size} 种`, 98, 66, 72, 13);
        text(`完美 ${stats.perfect} 次`, 177, 66, 68, 13);
        text(last ? `最近捕获 · ${last}` : '浅滩还很安静，等一次捕获吧。', 16, 88, 228, 12, moss);
        box(14, 103, 232, 1, 0, '#d9dec9');
        text(`抚摸 ${stats.pet}　喂食 ${stats.feed}　玩耍 ${stats.play}`, 16, 119, 228);
        text(`飞行 ${stats.flight}　小憩 ${stats.sleep}`, 16, 139, 105);
        const relation = affinity >= 60 ? '亲密' : affinity >= 20 ? '熟悉' : '初识';
        text(`好感 ${affinity}/100 · ${relation}`, 125, 139, 120, 12, moss);
        const next = milestones.find(m => !reached(m));
        box(10, 153, 240, 28, 9, '#e2eddb');
        if (next) {
          const [key, goal, name, action] = next;
          text(`${name} · ${action} ${stats[key]}/${goal}`, 18, 167, 163, 11, moss);
          box(187, 165, 54, 4, 2, '#bfcebd');
          if (stats[key]) box(187, 165, 54 * stats[key] / goal, 4, 2, moss);
        } else text('观察里程碑全部达成', 18, 167, 222, 12, moss);
      } finally { ctx.restore(); }
    }
    return { record, draw };
  }
  return { create };
});
