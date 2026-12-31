// 成长系统：经验、等级、捕食技巧（skill 影响捕食成功率，为以后 RPG 要素留的钩子）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.NH = root.NH || {}; root.NH.Progression = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_LEVEL = 20;
  const expToNext = (level) => 30 + level * 20;

  function createProgression(init) {
    const s = Object.assign({ level: 1, exp: 0, skill: 1, stats: { huntsWon: 0, huntsLost: 0, meals: 0, pettings: 0, cleanings: 0, caughtKinds: {} } }, init || {});
    if (!s.stats) s.stats = { huntsWon: 0, huntsLost: 0, meals: 0, pettings: 0, cleanings: 0, caughtKinds: {} };
    if (s.stats.cleanings == null) s.stats.cleanings = 0;
    if (!s.stats.caughtKinds || typeof s.stats.caughtKinds !== 'object') s.stats.caughtKinds = {};

    function refreshSkill() {
      s.skill = Math.min(10, 1 + Math.floor((s.level - 1) / 2));
    }
    refreshSkill();

    return {
      state: s,
      MAX_LEVEL,
      expToNext: () => (s.level >= MAX_LEVEL ? Infinity : expToNext(s.level)),
      // 返回 { gained, levels, level }
      addExp(n) {
        if (!(n > 0) || s.level >= MAX_LEVEL) return { gained: 0, levels: 0, level: s.level };
        s.exp += n;
        let levels = 0;
        while (s.level < MAX_LEVEL && s.exp >= expToNext(s.level)) {
          s.exp -= expToNext(s.level);
          s.level++;
          levels++;
        }
        if (s.level >= MAX_LEVEL) s.exp = 0;
        refreshSkill();
        return { gained: n, levels, level: s.level };
      },
      bump(key, n) { if (s.stats[key] != null) s.stats[key] += (n == null ? 1 : n); },
      // 图鉴式收集：第一次捕到某种猎物返回 true
      recordCatch(preyId) {
        if (!preyId) return false;
        if (s.stats.caughtKinds[preyId]) return false;
        s.stats.caughtKinds[preyId] = 1;
        return true;
      },
      caughtCount() { return Object.keys(s.stats.caughtKinds).length; },
      serialize() { return { level: s.level, exp: s.exp, skill: s.skill, stats: Object.assign({}, s.stats, { caughtKinds: Object.assign({}, s.stats.caughtKinds) }) }; },
      restore(x) {
        if (!x) return;
        if (typeof x.level === 'number') s.level = Math.max(1, Math.min(MAX_LEVEL, Math.floor(x.level)));
        if (typeof x.exp === 'number') s.exp = Math.max(0, x.exp);
        if (x.stats) { Object.assign(s.stats, x.stats); s.stats.caughtKinds = Object.assign({}, x.stats.caughtKinds || {}); }
        refreshSkill();
      },
    };
  }

  return { createProgression, expToNext, MAX_LEVEL };
});
