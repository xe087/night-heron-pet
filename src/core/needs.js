// 需求系统：饱腹 / 精力 / 心情（0..100）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else { root.NH = root.NH || {}; root.NH.Needs = factory(root.NH.Util); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (U) {
  'use strict';

  const DEFAULT = { satiety: 68, energy: 82, mood: 62 };

  function createNeeds(cfg, init) {
    const c = Object.assign({
      satietyDecayAwake: 5.5, satietyDecaySleep: 2.2,
      energyDecayAwake: 4.6, energyGainSleep: 30,
      moodDecayAwake: 2.4, moodGainSleep: 4,
      sleepEnterEnergy: 28, wakeEnergy: 86,
    }, cfg || {});
    const st = Object.assign({}, DEFAULT, init || {});

    function clampAll() {
      st.satiety = U.clamp(st.satiety, 0, 100);
      st.energy = U.clamp(st.energy, 0, 100);
      st.mood = U.clamp(st.mood, 0, 100);
    }

    return {
      cfg: c,
      state: st,
      // dtHours: 经过的游戏小时
      tick(dtHours, { sleeping }) {
        if (dtHours <= 0) return;
        st.satiety -= (sleeping ? c.satietyDecaySleep : c.satietyDecayAwake) * dtHours;
        if (sleeping) st.energy += c.energyGainSleep * dtHours;
        else st.energy -= c.energyDecayAwake * dtHours;
        st.mood += (sleeping ? c.moodGainSleep : -c.moodDecayAwake) * dtHours;
        if (st.satiety <= 12) st.mood -= 3 * dtHours;       // 饿过头心情变差
        if (st.satiety <= 0) st.energy -= 2 * dtHours;      // 饿到没力气
        if (st.energy <= 8) st.mood -= 2 * dtHours;
        clampAll();
      },
      adjust(key, delta) { st[key] = U.clamp((st[key] || 0) + delta, 0, 100); },
      feed(amount) {
        const before = st.satiety;
        st.satiety = U.clamp(st.satiety + amount, 0, 100);
        st.mood = U.clamp(st.mood + 4, 0, 100);
        return st.satiety - before; // 实际吃进去的量（满了会少）
      },
      isHungry() { return st.satiety < 45; },
      isStarving() { return st.satiety < 15; },
      isTired() { return st.energy < c.sleepEnterEnergy; },
      isRested() { return st.energy >= c.wakeEnergy; },
      get full() { return st.satiety >= 96; },
      serialize() { return { satiety: st.satiety, energy: st.energy, mood: st.mood }; },
      restore(s) { if (s) { for (const k of Object.keys(DEFAULT)) if (typeof s[k] === 'number') st[k] = U.clamp(s[k], 0, 100); } },
    };
  }

  return { createNeeds };
});
