// 大脑：效用打分选择下一个行为（上下文相关：饥饿/精力/心情/时段/无聊度/鼠标距离与速度/最近做过什么）
// 想加新行为 → 往 ACTIVITIES 里加一项并在 pet.js 里给它的时长/时间线。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else { root.NH = root.NH || {}; root.NH.Brain = factory(root.NH.Util); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (U) {
  'use strict';

  // ctx = {
  //   needs:{satiety,energy,mood}, period, active,
  //   cooldowns:{forage,fly,courtship,...}, lastId, recent:[最近做过的 id...],
  //   bored: 0..1（多久没搭理它了）, pointer:{visible, dist, speed, close}
  // }
  const ACTIVITIES = [
    {
      id: 'sleep', anim: 'sleep',
      score(ctx) {
        const e = ctx.needs.energy;
        if (e < 26) return 14;                     // 真的困了，无视冷却
        if ((ctx.cooldowns.sleep || 0) > 0) return 0;   // 刚睡醒：至少玩 45 秒再考虑睡
        if (ctx.period === 'day') return Math.max(0, 82 - e) / 11;
        return Math.max(0, 34 - e) / 4;
      },
    },
    {
      id: 'forage', anim: 'hunt',
      score(ctx) {
        if (ctx.cooldowns.forage > 0) return 0;
        if (ctx.pondHidden) return 0;          // 水池收起时不去捕鱼
        if (ctx.needs.energy < 18) return 0;
        const hunger = Math.max(0, 58 - ctx.needs.satiety);
        if (hunger <= 0) return 0;
        let s = hunger / 9 + ctx.active * 2.4;
        if (ctx.needs.satiety < 25) s += 3.2;
        if (ctx.needs.satiety < 12) s += 3;
        return s;
      },
    },
    {
      id: 'beg', anim: 'beg',
      score(ctx) {
        if (ctx.affinity < 20 || ctx.needs.satiety >= 45) return 0;
        if (!ctx.pointer.visible || ctx.pointer.dist > 360) return 0;
        let s = 1.3 + (45 - ctx.needs.satiety) / 10;
        if (ctx.pointer.dist < 190) s += 0.6;      // 你凑近它就盯着你要饭
        s += ctx.bored * 0.3;
        return s;
      },
    },
    {
      id: 'courtship', anim: 'courtship',
      score(ctx) {
        // 求偶展示：黎明/黄昏、状态好、心情高、刚换过羽毛似的精神
        if (ctx.cooldowns.courtship > 0) return 0;
        if (ctx.needs.energy < 45 || ctx.needs.mood < 70) return 0;
        if (ctx.period !== 'dusk' && ctx.period !== 'dawn') return 0;
        return 2.4;
      },
    },
    {
      id: 'climb', anim: 'climb',
      score(ctx) {
        // 靠近屏幕左右边缘时才会想去爬墙：抓住屏幕边一步步往上/下爬
        if ((ctx.cooldowns.climb || 0) > 0) return 0;
        if (ctx.needs.energy < 28 || ctx.needs.satiety < 20) return 0;
        if (!ctx.place || !ctx.place.edge) return 0;
        return 0.9 + ctx.active * 0.55 + ctx.bored * 0.5;
      },
    },
    {
      id: 'fly', anim: 'fly',
      score(ctx) {
        if (ctx.cooldowns.fly > 0) return 0;
        if (ctx.needs.energy < 32 || ctx.needs.satiety < 15) return 0;
        let s = ctx.active * 0.62 - 0.22 + ctx.bored * 0.32;
        if (ctx.period === 'dusk' || ctx.period === 'dawn') s += 0.18;
        return Math.max(0, s);
      },
    },
    {
      id: 'follow', anim: 'follow',
      score(ctx) {
        // 无聊时会跟着你的鼠标走一会儿
        if (ctx.affinity < 20 || !ctx.pointer.visible) return 0;
        if (ctx.pointer.dist < 170 || ctx.pointer.dist > 760) return 0;
        if (ctx.pointer.speed > 500) return 0;
        if (ctx.needs.energy < 30 || ctx.needs.satiety < 22) return 0;
        if (ctx.active < 0.4) return 0;
        const trust = ctx.affinity >= 60 ? 1.7 : 1;
        return (0.25 + ctx.active * 0.4 + ctx.bored * 0.6) * trust;
      },
    },
    {
      id: 'poop', anim: 'poop',
      score(ctx) {
        // 只有吃过东西（待排便的「便意」> 0）才会拉，绝不凭空拉
        if ((ctx.cooldowns.poop || 0) > 0) return 0;
        if (ctx.needs.energy < 20) return 0;
        if ((ctx.poopUrge || 0) <= 0) return 0;
        return 2.3 + ctx.bored * 0.2;
      },
    },
    { id: 'idle',    anim: 'idle',    score(ctx) { return 1.8 + (1 - ctx.active) * 2.5 - ctx.bored * 0.3; } },
    {
      id: 'look', anim: 'look',
      score(ctx) {
        const p = ctx.pointer;
        const nearby = p && p.visible && p.dist < 360 && p.speed < 500;
        return 1.4 + ctx.active * 1.4 + (nearby ? 1.6 : 0);
      },
    },
    // —— 原地小动作：夜鹭大部分时间不挪窝，只是这些细碎的小动作轮流来 ——
    ...['wingReach', 'peerDown', 'skyWatch', 'nodOff', 'shoulderPreen'].map(id => ({
      id, anim:id, score(ctx) {
        if (ctx.recent?.includes(id) || ctx.needs.satiety<20 || ctx.needs.energy<12) return 0;
        if (id==='nodOff') return ctx.period==='day' || ctx.needs.energy<45 ? .68 : .12;
        return id==='wingReach' ? .24+.22*ctx.active : .43;
      }
    })),
    { id: 'tilt',      anim: 'tilt',      score(ctx) { return 0.85 + ctx.active * 0.25; } },
    { id: 'shift',     anim: 'shift',     score(ctx) { return 0.75; } },
    { id: 'ruffle',    anim: 'ruffle',    score(ctx) { return 0.5 + (ctx.needs.mood < 60 ? 0.25 : 0); } },
    { id: 'peck',      anim: 'peck',      score(ctx) { return 0.45 + ctx.active * 0.3; } },
    { id:'oneFoot', anim:'oneFoot', score(ctx) { return ctx.needs.energy < 65 ? .86 : .42; } },
    { id:'billTap', anim:'billTap', score(ctx) { return .65; } },
    { id:'billWipe', anim:'billWipe', score(ctx) { return .18; } },
    { id: 'tailFlick', anim: 'tailFlick', score(ctx) { return 0.42 + ctx.active * 0.2; } },
    { id: 'headShake', anim: 'headShake', score(ctx) { return 0.36 + ctx.active * 0.15; } },
    { id: 'yawn',      anim: 'yawn',      score(ctx) { return 0.3 + (ctx.needs.energy < 60 ? 0.3 : 0) + (ctx.period === 'day' ? 0.2 : 0); } },
    { id: 'preen',   anim: 'preen',   score(ctx) { return 0.55 + (ctx.needs.mood < 55 ? 0.85 : 0) + ctx.bored * 0.25; } },
    { id: 'stretch', anim: 'stretch', score(ctx) { return 0.3 + (ctx.needs.energy < 55 ? 0.35 : 0); } },
    { id: 'call',    anim: 'call',    score(ctx) { return 0.06 + ctx.active * 0.16 + ctx.bored * 0.06; } },
    { id: 'walk',    anim: 'walk',    score(ctx) { return 0.14 + ctx.active * 0.42 + ctx.bored * 0.34; } },
  ];

  // 大动作后先站稳，避免连续移动、叫唤或追着鼠标不放。
  const MOVING = new Set(['walk', 'follow', 'fly', 'climb', 'courtship']);
  const SETTLE = new Set([...MOVING, 'fall', 'alert', 'wake', 'play', 'forage', 'eat_fed']);
  const NOTICE = new Set(['call', 'beg', 'follow']);

  // 软衔接：每一步重新评估需求和冷却，中断后不会继续过期的动作队列。
  const LINKS = {
    wake: { stretch: 28 }, stretch: { ruffle: 12, look: 2 },
    ruffle: { preen: 10 }, preen: { tailFlick: 12, shift: 4 },
    eat_fed: { billWipe: 75, headShake: 12, preen: 6 }, forage: { billWipe: 42, headShake: 14, preen: 7 },
    walk: { look: 2, peck: 8 }, look: { tilt: 4, forage: 2 },
    tilt: { peck: 6 }, peck: { headShake: 9 },
    yawn: { sleep: 5 }, alert: { look: 3 },
  };

  function transition(id, ctx, recent, repeatPenalty) {
    const last = recent[0];
    // 饥困时不因最近做过而压低进食、睡眠；基础分仍负责冷却和体力门槛。
    if (id === 'sleep' && ctx.needs.energy < 26) return 1;
    if (id === 'forage' && ctx.needs.satiety < 25) return 1;
    if (NOTICE.has(id) && recent.some(prev => NOTICE.has(prev))) return 0;
    if (SETTLE.has(last) && (MOVING.has(id) || NOTICE.has(id))) return 0;

    const idx = recent.indexOf(id);
    const quiet = id === 'idle' || id === 'look';
    let factor = 1;
    if (idx === 0) factor = repeatPenalty;
    else if (idx === 1) factor = quiet ? 0.55 : 0.18; // 打散 A-B-A
    else if (idx >= 2) factor = idx === 2 ? 0.65 : 0.85;
    if (quiet && SETTLE.has(last)) factor *= 2;
    const link = LINKS[last] && LINKS[last][id];
    // 已经走过一段软衔接时，减弱下一段，给其他小动作留机会。
    if (idx < 0 && link && ctx.needs.energy >= 26 && ctx.needs.satiety >= 25) {
      const chained = LINKS[recent[1]] && LINKS[recent[1]][last];
      factor *= chained && id !== 'forage' && id !== 'sleep' ? Math.sqrt(link) : link;
    }
    if (quiet && idx === 1 && recent[2] === last) factor *= 0.35; // idle ↔ look
    if (ctx.period === 'day') {
      if (MOVING.has(id) || id === 'call') factor *= 0.22;
      if (id === 'sleep' || id === 'yawn' || id === 'preen') factor *= 2;
      if (id === 'forage') factor *= 0.55;
    } else if (id === 'forage' || id === 'walk' || id === 'fly') {
      factor *= ctx.period === 'dusk' ? 2.4 : 1.65;
    }
    if (ctx.period === 'dawn' && (id === 'preen' || id === 'yawn')) factor *= 1.8;
    if (ctx.period === 'dusk' && id === 'stretch') factor *= 2;
    if (ctx.period === 'night' && id === 'peck') factor *= 1.5;
    return factor;
  }

  function createBrain(species, opts) {
    const o = Object.assign({ repeatPenalty: 0.08, activities: ACTIVITIES.slice() }, opts || {});
    function candidates(ctx) {
      const recent = ctx.recent && ctx.recent.length ? ctx.recent : (ctx.lastId ? [ctx.lastId] : []);
      const result = [];
      for (const a of o.activities) {
        let score;
        try { score = a.score(ctx); } catch (e) { continue; }
        if (!(score > 0)) continue;
        const weight = score * transition(a.id, ctx, recent, o.repeatPenalty);
        if (weight > 0) result.push({ id: a.id, weight });
      }
      return result;
    }

    return {
      activities: o.activities,
      register(activity) { o.activities.push(activity); },
      candidates,
      choose(ctx) {
        const picked = U.weightedPick(candidates(ctx));
        return picked ? picked.id : 'idle';
      },
    };
  }

  return { createBrain, ACTIVITIES };
});
