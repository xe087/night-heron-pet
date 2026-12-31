'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPet } = require('../src/core/pet');
const { createPond, duration } = require('../src/core/leap');
const species = require('../src/data/species');
const foods = require('../src/data/foods');
const make = () => createPet({ species, foods, rng: () => 0, timeOpts: { startHour: 21 },
  needs: { energy: 60, satiety: 10, mood: 50 } });

test('水下游动不露鱼，只有未锁定的跃水鱼短暂可见，落水继续潜游', () => {
  const events = [];
  const pond = createPond(['fish'], (_, event) => events.push(event), () => 0);
  const [reserved, jumper] = pond.fish;
  const initialX = jumper.x;
  const visible = () => pond.fish.filter(f => f.visible);
  assert.deepEqual(visible(), []);
  pond.tick(2999, reserved.id);
  assert.notEqual(jumper.x, initialX);
  assert.deepEqual(visible(), []);
  pond.tick(1, reserved.id);
  assert.deepEqual(visible(), [jumper]);
  pond.tick(duration * 500, reserved.id);
  assert.deepEqual(visible(), [jumper]);
  assert.ok(jumper.height > 0);
  pond.tick(duration * 500, reserved.id);
  assert.deepEqual(visible(), []);
  assert.deepEqual(events.map(e => e.id), [jumper.id, jumper.id, jumper.id]);
  assert.ok(events[0].x < events[1].x && events[1].x < events[2].x);
  pond.tick(6999);
  assert.notEqual(jumper.x, events[2].x);
  assert.deepEqual(visible(), []);
  assert.equal(events.length, 3);
});

test('连续推迟仍有跃水上限，长帧跨过落水的余时计入下轮等待', () => {
  const phases = [];
  const pond = createPond(['fish'], (_, e) => phases.push(e.phase), () => .75);
  pond.tick(10249); // 3s + 2.25s + 两次 2.5s
  assert.deepEqual(phases, []);
  pond.tick(1 + duration * 1000 + 200);
  assert.deepEqual(phases, ['takeoff', 'air', 'splash']);
  assert.ok(pond.fish.every(f => !f.visible));
  pond.tick(15000 - 200 - 1);
  assert.equal(phases.length, 3);
  pond.tick(1);
  assert.equal(phases[3], 'takeoff');
});

test('水池收起时大脑不选择捕猎，鱼群不刷新也不触发跃水', () => {
  const pet = make();
  const ctx = { needs: { energy: 60, satiety: 5, mood: 50 }, period: 'night', active: 1,
    cooldowns: { forage: 0 }, lastId: null, recent: [], bored: 0, pointer: { visible: false } };
  assert.ok(pet.brain.candidates(ctx).some(c => c.id === 'forage'));
  assert.ok(!pet.brain.candidates({ ...ctx, pondHidden: true }).some(c => c.id === 'forage'));
  assert.equal(pet.command('setPondHidden', { hidden: true }), true);
  assert.equal(pet.state.pondHidden, true);
  const before = pet.state.pond.fish.map(f => ({ id: f.id, x: f.x, airborne: !!f.airborne }));
  let leapt = false; pet.bus.on('fishLeap', () => { leapt = true; });
  pet.setActivity('idle');
  for (let i = 0; i < 120; i++) pet.update(200);
  assert.equal(leapt, false);
  assert.deepEqual(pet.state.pond.fish.map(f => ({ id: f.id, x: f.x, airborne: !!f.airborne })), before);
  assert.equal(pet.command('setPondHidden', { hidden: false }), true);
  assert.equal(pet.state.pondHidden, false);
});

test('收起水池会取消正在进行的捕猎并给出短冷却', () => {
  const pet = make();
  pet.state.cooldowns.forage = 0;
  pet.setActivity('forage');
  assert.equal(pet.activity.id, 'forage');
  pet.command('setPondHidden', { hidden: true });
  assert.equal(pet.activity.id, 'idle');
  pet.update(500);
  assert.notEqual(pet.activity.id, 'forage');
  assert.ok(pet.state.cooldowns.forage > 0);
});
