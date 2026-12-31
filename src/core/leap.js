(function (root) {
  'use strict';
  const duration = .72;
  // 水面为零，首尾保持水平。飞行期间横向惯性不反转。
  function sample(t, peak = 46) {
    const u = Math.max(0, Math.min(1, t / duration));
    const pitch = Math.min(1, u * 9, (1-u) * 9);
    return { height: peak * 4 * u * (1-u), angle: (2*u-1) * 1.22 * pitch, u };
  }
  function schedule(watchMs, random = Math.random) {
    const latest = watchMs - 1050 - duration * 1000;
    return latest < 320 ? null : 320 + random() * Math.min(1250, latest-320);
  }
  // 横坐标按池宽归一化；每种保留两条，跃水时仍有捕猎目标。
  function createPond(kinds, emit, random = Math.random) {
    const fish = [];
    let serial = 0, jump = null, wait = nextWait(true);
    // 提前抽取等待时间，概率不随帧率变化。前两次各有一半机会推迟，第三次必跳。
    function nextWait(first = false) {
      let delay = first ? 3000 + random() * 3000 : 7000 + random() * 4000;
      for (let i = 0; i < 2 && random() >= .5; i++) delay += 2500;
      return delay;
    }
    function refill() {
      for (const kind of kinds) {
        for (let n = fish.filter(f => f.kind === kind).length; n < 2; n++) {
          fish.push({ id: ++serial, kind, size: random() < .35 ? 2 : 1,
            activity: .25 + .75 * random(), visible: false, airborne: false, x: .15 + random() * .7,
            dir: serial % 2 ? 1 : -1, height: 0, angle: 0 });
        }
      }
    }
    function remove(id) {
      const i = fish.findIndex(f => f.id === id);
      if (i >= 0) fish.splice(i, 1);
      refill();
    }
    function move(ms) {
      const { u, height, angle } = sample(ms / 1000, jump.peak);
      const f = jump.fish;
      Object.assign(f, { x: jump.start + f.dir * .18 * u, height, angle });
    }
    function tick(ms, reserved) {
      refill();
      for (const f of fish) {
        if (f === jump?.fish) continue;
        f.x += f.dir * (.015 + .045 * f.activity) * ms / 1000;
        if (f.x <= .08 || f.x >= .92) f.dir = f.x <= .08 ? 1 : -1;
        f.x = Math.max(.08, Math.min(.92, f.x));
      }
      if (!jump) {
        wait -= ms;
        if (wait > 0) return;
        const pool = fish.filter(f => f.id !== reserved);
        if (!pool.length) return;
        const f = pool[Math.floor(random() * pool.length)];
        f.visible = f.airborne = true;
        f.dir = f.x < .5 ? 1 : -1;
        jump = { fish: f, start: f.x, elapsed: 0, peak: 26 + 24 * f.activity };
        ms = -wait;
        emit('fishLeap', { ...f, phase: 'takeoff' });
      }
      const f = jump.fish, previous = jump.elapsed;
      jump.elapsed += ms;
      // 长帧跨过顶点时也保留空中事件。
      if (previous < duration * 500 && jump.elapsed >= duration * 500) {
        move(duration * 500);
        emit('fishLeap', { ...f, phase: 'air' });
      }
      move(jump.elapsed);
      if (jump.elapsed >= duration * 1000) {
        wait = nextWait() - (jump.elapsed - duration * 1000);
        f.visible = f.airborne = false;
        jump = null;
        emit('fishLeap', { ...f, phase: 'splash' });
      }
    }
    refill();
    return { fish, tick, remove };
  }
  const api = { duration, sample, schedule, createPond };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.NH = root.NH || {}; root.NH.Leap = api; }
})(globalThis);
