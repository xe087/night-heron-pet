// 捕食结算：按食谱权重抽猎物 + 按技巧/猎物难度算成功率。
// v1 是「自动等鱼」；以后接入小游戏时，只要替换 roll() 的判定来源即可。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else { root.NH = root.NH || {}; root.NH.Hunting = factory(root.NH.Util); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (U) {
  'use strict';

  function createHunting(foods, opts) {
    const o = Object.assign({ baseChance: 0.5, skillBonus: 0.045, difficultyPenalty: 0.06, min: 0.15, max: 0.95 }, opts || {});
    const prey = (foods || []).filter((f) => f.huntWeight > 0);

    function chance(preyItem, skill) {
      if (!preyItem) return 0;
      const p = o.baseChance + (skill || 1) * o.skillBonus - (preyItem.difficulty || 0) * o.difficultyPenalty;
      return U.clamp(p, o.min, o.max);
    }

    function pick() {
      return U.weightedPick(prey.map(f => ({ f, weight: f.huntWeight })))?.f || null;
    }

    function plan(fish) {
      const item = pick();
      const candidates = fish.filter(f => f.kind === item?.id && f.visible && !f.airborne);
      const target = candidates[Math.floor(Math.random() * candidates.length)];
      const size = target?.size || item?.size || 1;
      const active = target?.activity >= .65;
      const slippery = item?.id === 'loach';
      return { prey: item, fishId: target?.id, size, activity: target?.activity,
        watch: slippery || active ? 'stalk' : 'wait',
        strike: slippery || size > 1 ? 'dive' : active ? 'skim' : 'pick' };
    }

    // 仅表现：奖励仍由捕获或喂食入口结算一次。
    function meal(food, size = food?.size, gulpAt = 1150) {
      if (!food?.aquatic) return [];
      const steps = [];
      if (food.id === 'loach') steps.push({ at: gulpAt - 650, phase: 'shake' });
      if (size > 1) steps.push({ at: gulpAt - 320, phase: 'gulp', part: 1 });
      steps.push({ at: gulpAt, phase: 'gulp', part: size > 1 ? 2 : 1 },
        { at: gulpAt + 350, phase: 'satisfied' });
      return steps.map(step => ({ ...step, food, size }));
    }

    return {
      prey, plan, meal,
      chance,
      // 抽出猎物并判定。返回 { caught, prey, chance }
      roll({ skill = 1, rng = Math.random, bonus = 0, item = pick() } = {}) {
        if (!item) return { caught: false, prey: null, chance: 0 };
        const c = U.clamp(chance(item, skill) + (bonus || 0), o.min, o.max);
        return { caught: rng() < c, prey: item, chance: c };
      },
    };
  }

  return { createHunting };
});
