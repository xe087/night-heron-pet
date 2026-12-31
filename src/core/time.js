// 游戏时间：默认加速昼夜循环（一个完整昼夜 = cycleSeconds 秒），也可切换成跟随真实时钟。
// 夜鹭是昼伏夜出：白天/夜晚的时段会直接影响大脑选行为。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.NH = root.NH || {}; root.NH.Time = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PERIODS = [
    { id: 'dawn',  from: 5,  to: 7,  label: '黎明' },
    { id: 'day',   from: 7,  to: 17, label: '白天' },
    { id: 'dusk',  from: 17, to: 19, label: '黄昏' },
    { id: 'night', from: 19, to: 5,  label: '夜晚' },
  ];

  // 只调整停留和休息节奏，不拉伸动作、音效或捕猎时间线。
  const RHYTHM = {
    dawn:  { idleScale: 0.85, napMs: 12000 },
    day:   { idleScale: 1.65, napMs: 36000 },
    dusk:  { idleScale: 0.65, napMs: 10000 },
    night: { idleScale: 0.80, napMs: 14000 },
  };

  function periodOf(hour) {
    const h = ((hour % 24) + 24) % 24;
    for (const p of PERIODS) {
      if (p.from < p.to) { if (h >= p.from && h < p.to) return p; }
      else if (h >= p.from || h < p.to) return p;
    }
    return PERIODS[3];
  }

  // opts: { mode: 'cycle'|'real', cycleSeconds, startHour, now: () => Date }
  function createTime(opts) {
    const o = Object.assign({ mode: 'cycle', cycleSeconds: 720, startHour: 17.2 }, opts || {});
    if (typeof o.now !== 'function') o.now = () => new Date();   // 防止传进来的 now 是 undefined 把默认函数覆盖掉
    let hour = o.startHour;
    let mode = o.mode;

    function realHour() {
      const d = o.now();
      return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    }

    return {
      get mode() { return mode; },
      get cycleSeconds() { return o.cycleSeconds; },
      get hour() { return mode === 'real' ? realHour() : hour; },
      set hour(h) { hour = ((h % 24) + 24) % 24; },
      get period() { return periodOf(this.hour).id; },
      get rhythm() { return RHYTHM[this.period]; },
      get periodLabel() { return periodOf(this.hour).label; },
      setMode(m) { mode = m === 'real' ? 'real' : 'cycle'; },
      // dtSec: 真实秒数。返回经过的游戏小时数。
      tick(dtSec) {
        if (mode === 'real') return dtSec / 3600;
        const dh = dtSec * 24 / o.cycleSeconds;
        hour = (hour + dh) % 24;
        return dh;
      },
      // "17:24" 显示用
      clock() {
        const h = this.hour;
        const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
        return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
      },
      serialize() { return { hour, mode }; },
      restore(s) { if (!s) return; if (typeof s.hour === 'number') hour = s.hour; if (s.mode) mode = s.mode; },
    };
  }

  return { createTime, periodOf, PERIODS };
});
