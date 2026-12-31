// 桌宠引擎（纯逻辑，不碰 DOM）：
// 需求 × 时间 × 大脑 → 行为时间线 → 事件 / 存档。
// 渲染层只需读 pet.activity 并订阅事件；声音/画面表现都在渲染层订阅事件后完成。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./util.js'), require('./events.js'), require('./time.js'), require('./needs.js'),
      require('./progression.js'), require('./hunting.js'), require('./brain.js'), require('../data/states.js'), () => require('./leap.js'));
  } else {
    root.NH = root.NH || {};
    root.NH.Pet = factory(root.NH.Util, root.NH.EventBus, root.NH.Time, root.NH.Needs, root.NH.Progression, root.NH.Hunting, root.NH.Brain, root.NH.DATA.states, () => root.NH.Leap);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (U, EventBus, Time, Needs, Progression, Hunting, Brain, STATES, getLeap) {
  'use strict';

  const SAVE_VERSION = 1;

  // 状态时长：全部从 src/data/states.js 的 states 表派生（改表即改行为）
  // null → Infinity（自己控制结束）；[a,b] → 随机；数字 → 固定毫秒
  function tweakDur(id) {
    const g = typeof globalThis !== 'undefined' ? globalThis : null;
    const tw = g && g.NH_TWEAKS && g.NH_TWEAKS[id];
    return tw && typeof tw.dur === 'number' && tw.dur > 60 ? tw.dur : null;
  }
  function makeDuration(def, id) {
    if (!def || def.duration == null) return () => Infinity;
    if (Array.isArray(def.duration)) return () => tweakDur(id) || U.rand(def.duration[0], def.duration[1]);
    return () => tweakDur(id) || def.duration;
  }
  const DURATION = {};
  for (const id of Object.keys(STATES.states)) DURATION[id] = makeDuration(STATES.states[id], id);
  DURATION.forage = () => Infinity;

  // 捕食时间线：走到水边 → 慢慢逼近 → 等 → 出击（这里出结果）→ 吃 / 再等一次
  const FP = STATES.states.forage.phases;
  const FORAGE = {
    approach: FP.approach.duration, watch: FP.watch.duration, strike: FP.strike.duration, eat: FP.eat.duration,
    maxAttempts: STATES.states.forage.maxAttempts, cooldownSec: STATES.states.forage.cooldownSec,
  };
  const COOLDOWNS = STATES.cooldowns;

  function createPet(opts) {
    const species = opts.species;
    const foods = opts.foods || [];
    const foodMap = new Map(foods.map((f) => [f.id, f]));
    const rng = opts.rng || Math.random;
    const bus = new EventBus();
    const needs = Needs.createNeeds(species.needs, opts.needs);
    const progression = Progression.createProgression(opts.progression);
    const time = Time.createTime(Object.assign({ now: () => new Date() }, opts.timeOpts || {}, opts.now ? { now: opts.now } : {}));
    const hunting = Hunting.createHunting(foods);
    const pond = getLeap().createPond(hunting.prey.filter(f => f.aquatic).map(f => f.id),
      (name, event) => bus.emit(name, event), opts.pondRandom);
    const brain = Brain.createBrain(species, opts.brainOpts);

    const state = {
      pond,
      pondHidden: false,       // 用户收起水池时为 true：不刷鱼、不选择捕猎
      activity: { id: 'idle', anim: 'idle', phase: null, t: 0, phaseT: 0, duration: 2000, meta: {} },
      cooldowns: { forage: 0, petExp: 0, fly: 0, courtship: 0, alert: 0, shy: 0, poop: 0, climb: 0, sleep: 0, clean: 0 },
      affinity: 0, nearMs: 0, greeted: false,
      lastDaily: '',           // 每日首次互动的签到日期（YYYY-M-D）
      place: { edge: null, x: 0, y: 0, W: 0, mode: 'ground' },   // 渲染层每帧告知：是否贴近屏幕左/右边缘
      sleepLock: false,        // 「一直睡觉」模式：锁定时不自动醒，醒来/互动后也会回到睡觉
      poopUrge: 0,             // 吃完东西 +1，拉完 -1（没吃东西就不会有便意）
      digestMs: 0,             // 吃完后先消化一阵（16–36 s）才真的想拉
      history: [],             // 最近做过的行为 id（新→旧），最多 5 个
      sinceInteract: 0,        // 距离上次用户互动/投喂（毫秒）—— 越久越「无聊」
      hungryBubbleIn: 38000,
      pointer: { visible: false, x: -9999, y: -9999, petX: 0, petY: 0, dist: 9999, speed: 0, lastX: -9999, lastY: -9999, lastT: 0 },

      // 声音提示：同一个声音最短间隔，避免刷屏
      soundAt: { greet: -99999, kwak: -99999, hungry: -99999, buzz: -99999, gulp: -99999, flap: -99999, peep: -99999, squawk: -99999, rustle: -99999 },
      clockMs: 0,
    };

    // 无文字 UI：情绪只用「图标」表达（心/鱼/感叹号/音符…），不弹字
    function emitMood(kind) { bus.emit('mood', { kind }); }
    function emitSound(type, minGap) {
      const now = state.clockMs;
      if (now - (state.soundAt[type] || -99999) < (minGap || 260)) return;
      state.soundAt[type] = now;
      bus.emit('sound', { type });
    }
    function setActivity(id, meta) {
      if (id === 'forage' && state.pondHidden) id = 'idle';
      const a = {
        id, anim: id, phase: null, phaseT: 0, t: 0,
        duration: DURATION[id] ? DURATION[id]() : 2000,
        meta: meta || {},
      };
      if (id === 'sleep') a.meta.dayNap = time.period === 'day';
      if (id === 'idle' && !tweakDur(id)) a.duration *= time.rhythm.idleScale;
      if (id === 'idle' && a.meta.waiting) a.duration=gapMs;
      if (id === 'walk' && a.meta.shy) a.duration = 1150;
      if (id==='wingReach' || id==='shoulderPreen') {
        const times=id==='wingReach'?[.28]:[.4,.6];
        a.meta.sounds=times.map(k=>({at:k*a.duration,type:'rustleOne'}));
      }
      if (id === 'eat_fed') {
        a.meta.sounds = [{ at: 1450, type: 'gulp' }];
        a.meta.swallows = hunting.meal(a.meta.food, a.meta.food?.size, 1450);
      }
      if (id === 'forage') {
        // 夜鹭式捕猎：先去最低处的水池边 → 原地盯半天 → 突然冲向鱼
        a.anim = 'hunt';
        a.phase = 'approach';
        a.duration = Infinity;
        a.meta = Object.assign({ attempts: 0, approachMs: FORAGE.approach, watchMs: U.rand(FORAGE.watch[0], FORAGE.watch[1]), strikeMs: FORAGE.strike }, a.meta);
      }
      if (id === 'poop' && a.meta.screen) {
        a.anim = 'idle';
        a.duration = 2200;
        a.relief = { kind:a.meta.impact ? 'poopImpact' : 'poopScreen', at:1260 };
      } else if ((id === 'walk' || id === 'fly') && !a.meta.shy && !a.meta.escape && a.duration >= 1600) {
        a.relief = { kind:id === 'walk' ? 'poopWalk' : 'poopFly', at:a.duration*.5 };
      }
      state.activity = a;
      if (!a.meta.waiting) state.history.unshift(id);
      if (state.history.length > 5) state.history.pop();

      // 行为自带的声音 / 台词提示（无 UI 设计：声音是状态信号的一部分）
      if (id === 'call') { emitSound('kwak', 150); emitMood('note'); }
      else if (id === 'alert') emitMood('exclaim');          // 警觉只出「!」图标，不出声（咔咔声太吵已去掉）
      else if (id === 'courtship') emitMood('heart');
      else if (id === 'petted') { emitSound('peep', 200); emitMood('heart'); }
      else if (id === 'beg') { emitSound('hungry', 800); emitMood('fish'); }
      else if (id === 'play') emitMood('sparkle');
      else if (id === 'preen') emitSound('rustle', 400);
      else if (id === 'wake') emitMood('question');
      else if (id === 'held') emitSound('squawk', 400);
      else if (id === 'eat_fed') emitMood('fish');
      bus.emit('activity', { id, anim: a.anim, phase: a.phase, meta: a.meta });
      return a;
    }

    function dayKey() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
    // 每天第一次互动：额外 +5 exp、+5 心情，冒一个太阳图标
    function dailyFirst() {
      const k = dayKey();
      if (state.lastDaily === k) return false;
      state.lastDaily = k;
      progression.addExp(5);
      needs.adjust('mood', 5);
      emitMood('sun');
      return true;
    }

    function boredLevel() { return U.clamp((state.sinceInteract - 45000) / 60000, 0, 1); }

    let gapMs=0;
    function setActionGap(seconds) {
      if (!Number.isInteger(seconds) || seconds<0 || seconds>300) return false;
      gapMs=seconds*1000;
      const a=state.activity;
      if(a.id==='idle') {
        a.meta.baseDuration ??= a.duration;
        a.duration=a.meta.waiting ? gapMs : Math.max(a.meta.baseDuration,gapMs);
      }
      return true;
    }

    function chooseNext() {
      if (state.sleepLock) return setActivity('sleep');   // 一直睡模式：任何行为结束都回到睡眠
      const p = state.pointer;
      const id = brain.choose({
        needs: needs.state,
        affinity: state.affinity,
        period: time.period,
        active: species.active[time.period] != null ? species.active[time.period] : 1,
        cooldowns: state.cooldowns,
        lastId: state.history[0] || null,
        recent: state.history.slice(0, 4),
        bored: boredLevel(),
        pointer: {
          visible: p.visible && (state.clockMs - p.lastT) < 2000,
          dist: p.dist,
          speed: p.speed,
          close: p.visible && p.dist < 190,
        },
        poopUrge: state.digestMs > 0 ? 0 : state.poopUrge,
        place: state.place,
        pondHidden: state.pondHidden,
      });
      if (id === 'poop') {
        const roll = Math.random();
        return setActivity(id,{screen:roll < .7, impact:roll < .55});
      }
      return setActivity(id,{});
    }

    // 位移结算后调用，子动作只占用当前行为的时间轴。
    function updateRelief(ready) {
      const a = state.activity, r = a.relief;
      if (!r || r.sent || r.cancelled) return;
      const screen = a.id === 'poop';
      if (!r.active && a.t > r.at-200) { r.cancelled = true; return; }
      if (!screen && (state.digestMs > 0 || state.cooldowns.poop > 0 ||
          state.poopUrge <= 0 || needs.state.energy < 20)) return;
      if (a.t >= r.at - (screen ? 500 : 300)) r.active = true;
      if (a.t < r.at) return;
      if (!ready) { r.cancelled = true; return; }
      r.sent = true;
      state.cooldowns.poop = COOLDOWNS.poop;
      state.poopUrge = Math.max(0,state.poopUrge-1);
      bus.emit('poop',{kind:r.kind});
    }

    function finishActivity() {
      const cur = state.activity;
      if (cur.id === 'fly') state.cooldowns.fly = COOLDOWNS.fly;
      if (cur.id === 'courtship') state.cooldowns.courtship = COOLDOWNS.courtship;
      if (cur.id === 'climb') state.cooldowns.climb = COOLDOWNS.climb;
      if (cur.id === 'poop' && !cur.relief) {
        state.cooldowns.poop = COOLDOWNS.poop;
        state.poopUrge = Math.max(0, state.poopUrge - 1);
        bus.emit('poop', {});       // 渲染层在屁股后面画一坨落地的白便便
      }
      // 等待期间仍处理指针、喂食、休息锁和平台事件，不延长动作本身。
      if (gapMs && cur.id!=='idle' && !state.sleepLock)
        return setActivity('idle',{waiting:true});
      return chooseNext();
    }

    function bond(points) { state.affinity = Math.min(100, state.affinity + points); }

    function beginWatch(a, ms) {
      a.phase = 'watch'; a.phaseT = 0;
      // 捕猎接口的 visible 表示可锁定，水下隐藏只影响画面。
      const plan = hunting.plan(pond.fish.map(f => ({ ...f, visible: !f.airborne })));
      if (plan.strike === 'skim') ms = Math.max(2200, ms * .85);
      Object.assign(a.meta, { plan, watchMs: ms, teaseAt: U.rand(450, ms - 1550),
        tapped: false, tapBonus: 0, hitFx: false, recoil: a.meta.attempts > 0 });
      bus.emit('phase', { id: 'forage', phase: 'watch', plan, action: plan.watch });
    }

    // 提示和判定共用时间线，每轮只认第一次输入。
    function fishingCue() {
      const a = state.activity, m = a.meta;
      if (a.id !== 'forage' || m.tapped) return null;
      if (a.phase === 'strike') {
        const off = Math.abs(a.phaseT - FORAGE.strike * 0.72);
        return { kind: 'strike', bonus: off <= 120 ? 0.35 : off <= 240 ? 0.15 : 0 };
      }
      if (a.phase !== 'watch') return null;
      const left = m.watchMs - a.phaseT;
      if (left <= 900) return { kind: 'bite', bonus: left <= 600 ? 0.35 : 0.15 };
      const elapsed = a.phaseT - m.teaseAt;
      return { kind: elapsed >= 0 && elapsed < 420 ? 'tease' : 'wait', bonus: 0 };
    }

    // —— 捕食结算 ——
    function resolveStrike() {
      const a = state.activity;
      const { plan } = a.meta;
      const roll = hunting.roll({ item: plan.prey, skill: progression.state.skill, rng, bonus: a.meta.tapBonus || 0 });
      a.meta.attempts++;
      if (roll.caught) {
        const prey = roll.prey;
        if (a.meta.tapBonus > 0) bond(a.meta.tapBonus >= 0.35 ? 3 : 2);
        needs.feed(prey.satiety);
        const expMul = time.period === 'day' ? 1 : 1.5;      // 晨昏/夜晚捕食经验 ×1.5
        const res = progression.addExp(Math.round(prey.exp * expMul));
        progression.bump('huntsWon');
        // 图鉴收集：第一次捕到某种猎物 → 新猎物 +5 经验、星星图标
        if (progression.recordCatch(prey.id)) {
          progression.addExp(5);
          emitMood('star');
          bus.emit('newPrey', { prey, bonus: 5 });
        }
        a.phase = 'eat';
        a.phaseT = 0;
        a.meta.caught = prey;
        if (plan.fishId != null) pond.remove(plan.fishId);
        a.meta.swallows = hunting.meal(prey, plan.size);
        state.poopUrge = Math.min(3, state.poopUrge + 1);
        state.digestMs = Math.max(state.digestMs, U.rand(16000, 36000));
        a.meta.sounds = [{ at: a.t + 1150, type: 'gulp' }]; // 声音队列使用整段捕猎的累计时间
        bus.emit('phase', { id: 'forage', phase: 'eat', prey });
        bus.emit('catch', { prey, chance: roll.chance, plan, action: 'grab' });
        emitMood('fish');
        if (res.levels > 0) { emitMood('star'); bus.emit('levelup', { level: res.level }); }
      } else {
        progression.bump('huntsLost');
        bus.emit('miss', { prey: roll.prey, chance: roll.chance });
        emitMood('sweat');
        if (a.meta.attempts < FORAGE.maxAttempts) {
          beginWatch(a, U.rand(2200, 4200));
        } else {
          state.cooldowns.forage = FORAGE.cooldownSec;
          finishActivity();
        }
      }
    }

    function tickForage(dtMs) {
      const a = state.activity;
      a.phaseT += dtMs;
      if (a.phase === 'approach') {
        if (a.phaseT >= a.meta.approachMs) {
          beginWatch(a, U.rand(FORAGE.watch[0], FORAGE.watch[1]));
        }
      } else if (a.phase === 'watch') {
        // 盯了半天也没动 —— 最后 0.3 秒会蓄力回缩（动画层处理预备动作）
        if (a.phaseT >= a.meta.watchMs) {
          a.phase = 'strike'; a.phaseT = 0;
          const { plan } = a.meta;
          bus.emit('phase', { id: 'forage', phase: 'strike', plan, action: plan.strike });
        }
      } else if (a.phase === 'strike') {
        if (a.phaseT >= FORAGE.strike) resolveStrike();
      } else if (a.phase === 'eat') {
        if (a.phaseT >= FORAGE.eat) { state.cooldowns.forage = FORAGE.cooldownSec; finishActivity(); }
      }
    }

    // 渲染层每帧告知它现在的位置（是否贴近屏幕边缘、是否在墙上）
    function setPlace(p) {
      if (!p) return;
      state.place.edge = p.edge || null;
      state.place.x = p.x || 0; state.place.y = p.y || 0; state.place.W = p.W || 0; state.place.mode = p.mode || 'ground';
    }

    // 渲染层每帧喂鼠标位置进来（用于：跟着你走 / 讨食 / 警觉）
    function setPointer(x, y, petX, petY, nowMs) {
      const p = state.pointer;
      const t = typeof nowMs === 'number' ? nowMs : state.clockMs;
      p.visible = x > -9000;
      if (!p.visible) { p.lastX = p.lastY = -9999; p.dist = 9999; p.speed = 0; return; }
      p.x = x; p.y = y;
      p.petX = petX; p.petY = petY;
      p.dist = Math.hypot(x - petX, y - (petY - 60));
      if (p.lastT && t > p.lastT && p.lastX > -9000) {
        const dx = x - p.lastX, dy = y - p.lastY, dt = (t - p.lastT) / 1000;
        const sp = Math.hypot(dx, dy) / Math.max(dt, 0.008);
        p.speed = p.speed * 0.6 + sp * 0.4;      // 平滑一下，防止单帧抖动误触
      } else p.speed = 0;
      p.lastX = x; p.lastY = y; p.lastT = t;
    }

    function canInterruptForAlert() {
      const id = state.activity.id;
      return ['idle', 'oneFoot','billTap','billWipe','look', 'preen', 'stretch', 'call', 'walk', 'follow', 'beg', 'wake', 'play', 'wingReach', 'peerDown', 'skyWatch', 'nodOff', 'shoulderPreen'].includes(id);
    }

    function update(dtMs) {
      if (!(dtMs > 0)) return;
      dtMs = Math.min(dtMs, 2000);          // 电脑休眠唤醒后不要一口气跳太多
      state.clockMs += dtMs;
      if (state.pondHidden) {
        if (state.activity.id === 'forage') setActivity('idle');
      } else pond.tick(dtMs, state.activity.meta.plan?.fishId);
      const dtSec = dtMs / 1000;
      const dtHours = time.tick(dtSec);
      const a = state.activity;

      for (const k of Object.keys(state.cooldowns)) state.cooldowns[k] = Math.max(0, state.cooldowns[k] - dtSec);
      state.sinceInteract += dtMs;
      if (state.digestMs > 0) state.digestMs = Math.max(0, state.digestMs - dtMs);

      const sleeping = a.id === 'sleep';
      const held = a.id === 'held';
      needs.tick(dtHours * (held ? 0.4 : 1), { sleeping });

      // 平台移动时暂停动作和鼠标反应，时钟与需求继续；爬墙必须能自然结束。
      if (state.place.mode !== 'ground' && !(state.place.mode === 'wall' && a.id === 'climb')) {
        state.nearMs = 0;
        return;
      }

      a.t += dtMs;
      const steps = a.meta.swallows;
      const elapsed = a.id === 'forage' ? a.phaseT + dtMs : a.t;
      while (steps?.length && steps[0].at <= elapsed) bus.emit('swallow', steps.shift());
      if (a.meta.sounds) for (const sd of a.meta.sounds) if (!sd.done && a.t >= sd.at) { sd.done = true; emitSound(sd.type, 120); }

      // 警觉：鼠标在附近快速划过 → 吓一跳（不打断睡觉/被拎/吃饭/捕食）
      const p = state.pointer;
      if (!p.visible || p.dist >= 240) state.greeted = false;
      const calm = ['idle', 'look', 'walk', 'follow'].includes(a.id);
      const shy = state.affinity < 20;
      if (!state.sleepLock && !state.greeted && calm && p.visible && p.speed < 500 &&
          p.dist < (shy ? 165 : 190) && (!shy || state.cooldowns.shy <= 0)) {
        state.nearMs += dtMs;
        if (state.nearMs >= 450) {
          state.greeted = true; state.nearMs = 0;
          if (shy) {
            state.cooldowns.shy = 12;
            const awayDir = p.x < p.petX ? 1 : -1;
            const blocked = state.place.edge === (awayDir < 0 ? 'left' : 'right');
            setActivity(blocked ? 'tilt' : 'walk', { shy: true, awayDir });
            return;
          }
          setActivity('look');
          emitMood(state.affinity >= 60 ? 'heart' : 'note');
          if (state.affinity >= 60) emitSound('greet', 2000);
          return;
        }
      } else state.nearMs = 0;
      const alertSpeed = shy ? 1250 : state.affinity >= 60 ? 2100 : 1700;
      if (state.cooldowns.alert <= 0 && p.visible && p.speed > alertSpeed && p.dist < 260 && canInterruptForAlert()) {
        state.cooldowns.alert = COOLDOWNS.alert;
        setActivity('alert');
        return; // 不再用被打断动作的旧计时器结算
      }

      if (a.id === 'forage') { tickForage(dtMs); }
      else if (a.id === 'sleep') {
        // 白天小睡较久；黄昏后精力足够就起身。
        const rested = needs.state.energy >= needs.cfg.wakeEnergy;
        const napDone = a.t >= time.rhythm.napMs && needs.state.energy >= 52;
        const duskWake = a.meta.dayNap && time.period !== 'day' && a.t >= 4000 && needs.state.energy > 38;
        if (!state.sleepLock && (rested || napDone || duskWake)) { state.cooldowns.sleep = COOLDOWNS.sleep; setActivity('wake'); }
      } else if (a.id === 'courtship') {
        // 求偶展示：每 1.9 秒一循环，鞠躬最低点在 t≈1.15/3.05/4.95 s，此时才发嘶嘶嗡嗡声
        const k = Math.floor((a.t - 1150) / 1900);
        if (a.t >= 1150 && k !== a.meta.buzzK) { a.meta.buzzK = k; emitSound('buzz', 900); }
        if (a.t >= a.duration) finishActivity();
      } else if (a.id === 'beg') {
        if (a.meta.nextCall == null) a.meta.nextCall = U.rand(900, 1300);
        if (a.t >= a.meta.nextCall) { a.meta.nextCall = a.t + U.rand(1100, 1700); emitSound('hungry', 900); }
        // 你走远了/喂了就会结束讨食
        if (!p.visible || p.dist > 420) finishActivity();
        else if (a.t >= a.duration) finishActivity();
      } else if (a.t >= a.duration) {
        finishActivity();
      }

      // 饿了偶尔小声叫 / 冒个泡
      if (!sleeping && !held) {
        state.hungryBubbleIn -= dtMs;
        if (state.hungryBubbleIn <= 0) {
          state.hungryBubbleIn = U.rand(30000, 55000);
          if (needs.isHungry()) {
            emitSound('hungry', 1000);
            emitMood('fish');
          }
        }
      }
    }

    // —— 用户指令 ——
    // 这些状态进行中不允许被 摸头/逗玩/叫 插队（否则会瞬移落地/打断捕食与飞行）
    const LOCKED_FOR_INTERRUPT = ['held', 'fall', 'fly', 'climb', 'forage', 'poop', 'courtship'];
    function feedStatus() {
      return {satiety:Math.floor(needs.state.satiety),reason:''};
    }
    function command(name, payload) {
      const a = state.activity;
      const busy = a.id === 'held';
      if (LOCKED_FOR_INTERRUPT.includes(a.id) && ['pet', 'play', 'call'].includes(name)) return false;
      switch (name) {
        case 'pet': {
          if (busy) return false;
          state.sinceInteract = 0;
          const chin = payload && payload.kind === 'chin';
          setActivity('petted');
          if (chin) state.activity.duration = 2200;            // 挠下巴：多享受一会儿
          needs.adjust('mood', chin ? 8 : 6);
          progression.bump('pettings');
          if (chin) emitSound('peep', 150);
          if (state.cooldowns.petExp <= 0) { state.cooldowns.petExp = 12; progression.addExp(2); bond(chin ? 2 : 1); }
          dailyFirst();
          return true;
        }
        case 'feed': {
          const overlay = LOCKED_FOR_INTERRUPT.includes(a.id);
          const food = foodMap.get(payload && payload.foodId);
          if (!food) return false;
          state.sinceInteract = 0;
          const got = needs.feed(food.satiety);
          bond(food.favorite ? 3 : 2);
          if (food.favorite) { needs.adjust('mood', 4); emitMood('heart'); }   // 偏好的食物（鱼/泥鳅/青蛙/小蜥蜴）更开心
          const res = progression.addExp(food.exp);
          progression.bump('meals');
          state.poopUrge = Math.min(3, state.poopUrge + 1);
          state.digestMs = Math.max(state.digestMs, U.rand(16000, 36000));
          if (!overlay) setActivity('eat_fed', { food, got });
          dailyFirst();
          bus.emit('fed', { food, overlay });
          if (res.levels > 0) bus.emit('levelup', { level: res.level });
          return true;
        }
        case 'call': {
          if (busy) return false;
          state.sinceInteract = 0;
          setActivity('call');
          return true;
        }
        case 'play': {
          if (busy) return false;
          state.sinceInteract = 0;
          setActivity('play', { taps: 0 });
          needs.adjust('mood', 8);
          needs.adjust('energy', -3);
          progression.addExp(1);
          dailyFirst();
          return true;
        }
        case 'playTap': {
          // 蹦跳时跟着点它：每点一下跳得更高，每 3 下额外 +1 心情 +1 经验，最多 6 下
          if (a.id !== 'play') return false;
          if ((a.meta.taps || 0) >= 6) return false;
          a.meta.taps = (a.meta.taps || 0) + 1;
          if (a.meta.taps % 3 === 0) { needs.adjust('mood', 1); progression.addExp(1); emitMood('sparkle'); }
          return true;
        }
        case 'clean': {
          // 点掉便便 / 点水洼溅水：小互动，+1 心情 +1 经验（3 秒冷却）
          if (state.cooldowns.clean > 0) return false;
          state.cooldowns.clean = 3;
          needs.adjust('mood', 1);
          progression.addExp(1);
          progression.bump('cleanings');
          emitSound('rustle', 150);
          return true;
        }
        case 'sleep': {
          if (LOCKED_FOR_INTERRUPT.includes(a.id)) return false;
          setActivity('sleep');
          return true;
        }
        case 'wake': {
          if (a.id === 'sleep') { setActivity('wake'); return true; }
          return false;
        }
        case 'grab': {
          if (busy) return false;
          state.sinceInteract = 0;
          setActivity('held');
          return true;
        }
        case 'drop': {
          if (a.id !== 'held') return false;
          setActivity('fall');
          return true;
        }
        case 'strikeTap': {
          const cue = fishingCue();
          if (!cue) return false;
          state.sinceInteract = 0;
          a.meta.tapBonus = cue.bonus;
          a.meta.tapped = true;
          return true;
        }
        case 'landed': {
          if (a.id !== 'fall') return false;
          finishActivity();
          return true;
        }
        case 'fallNow': {
          // 脚下的平台消失了（窗口被关掉/移走）→ 直接进入下落，不发声
          if (a.id === 'held' || a.id === 'fall') return false;
          setActivity('fall');
          return true;
        }
        case 'setTimeMode': {
          time.setMode(payload && payload.mode);
          return true;
        }
        case 'setPondHidden': {
          const hidden = !!(payload && (payload.hidden != null ? payload.hidden : payload));
          if (state.pondHidden === hidden) return true;
          state.pondHidden = hidden;
          if (hidden && a.id === 'forage') {
            state.cooldowns.forage = Math.max(state.cooldowns.forage || 0, 4);
            setActivity('idle');
          }
          return true;
        }
        case 'setSleepLock': {
          state.sleepLock = !!(payload && payload.on);
          if (state.sleepLock && !LOCKED_FOR_INTERRUPT.includes(a.id)) setActivity('sleep');
          else if (!state.sleepLock && a.id === 'sleep') setActivity('wake');
          return true;
        }
        default:
          return false;
      }
    }

    function serialize() {
      return {
        v: SAVE_VERSION,
        savedAt: Date.now(),
        needs: needs.serialize(),
        progression: progression.serialize(),
        time: time.serialize(),
        cooldowns: { forage: state.cooldowns.forage },
        sleepLock: state.sleepLock,
        lastDaily: state.lastDaily,
        affinity: state.affinity,
        poopUrge: state.digestMs > 0 ? 0 : state.poopUrge,
        place: state.place,
      };
    }

    function restore(data) {
      if (!data || data.v !== SAVE_VERSION) return false;
      state.affinity = Number.isFinite(data.affinity) ? U.clamp(Math.floor(data.affinity), 0, 100) : 0;
      needs.restore(data.needs);
      progression.restore(data.progression);
      time.restore(data.time);
      if (data.cooldowns) state.cooldowns.forage = data.cooldowns.forage || 0;
      if (typeof data.poopUrge === 'number') state.poopUrge = data.poopUrge;
      if (typeof data.digestMs === 'number') state.digestMs = data.digestMs;
      if (data.sleepLock) { state.sleepLock = true; setActivity('sleep'); }
      if (typeof data.lastDaily === 'string') state.lastDaily = data.lastDaily;
      return true;
    }

    // 启动
    setActivity(needs.isTired() ? 'sleep' : 'idle');
    if (opts.restore) restore(opts.restore);

    return {
      species, foods, bus, needs, progression, time, hunting, brain, state,
      get activity() { return state.activity; },
      get period() { return time.period; },
      fishingCue, feedStatus, update, setActionGap, updateRelief, command, serialize, restore, setActivity, setPointer, setPlace,
      bored: boredLevel,
      clock: () => time.clock(),
    };
  }

  return { createPet, DURATION, FORAGE, COOLDOWNS, SAVE_VERSION, STATES };
});
