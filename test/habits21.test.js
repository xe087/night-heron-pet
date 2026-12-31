'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPet } = require('../src/core/pet');
const species = require('../src/data/species');
const foods = require('../src/data/foods');
const make = (startHour = 21) => createPet({ species, foods, rng: () => 0, timeOpts: { startHour },
  needs: { energy: 60, satiety: 48, mood: 60 } });

test('软行为链提升衔接动作权重，但不凌驾捕猎冷却', () => {
  const pet = make();
  function weights(last, period = 'night', forage = 0) {
    const choices = pet.brain.candidates({ recent: [last], period, active: species.active[period],
      needs: pet.needs.state, pointer: { visible: false }, cooldowns: { forage }, bored: 0 });
    return Object.fromEntries(choices.map(c => [c.id, c.weight]));
  }
  for (const [a,b] of [['wake','stretch'], ['stretch','ruffle'], ['ruffle','preen'],
    ['preen','tailFlick'], ['eat_fed','headShake'], ['look','forage']]) {
    assert.ok(weights(a)[b] > weights('idle')[b], `${a} → ${b}`);
  }
  assert.equal(weights('look','night',10).forage, undefined);
  assert.ok(weights('idle','dusk').forage > weights('idle','day').forage * 3);
});

test('昼间停留更久，夜间短盹，白昼跨黄昏及时醒来', () => {
  const day = make(12), night = make();
  assert.ok(day.activity.duration > night.activity.duration);
  for (const pet of [day,night]) {
    pet.command('sleep');
    for (let i = 0; i < 7; i++) pet.update(2000);
  }
  assert.equal(night.activity.id, 'wake');
  assert.equal(day.activity.id, 'sleep');
  day.time.hour = 17; day.update(1);
  assert.equal(day.activity.id, 'wake');
});

test('初识退避一次，贴边改歪头；亲密只响一次 greet', () => {
  for (const x of [60,140]) {
    const pet = make();
    pet.setPointer(x,40,100,100); pet.update(450);
    assert.equal(pet.activity.id, 'walk');
    assert.deepEqual(pet.activity.meta, { shy: true, awayDir: x < 100 ? 1 : -1 });
    pet.setActivity('idle'); pet.update(500);
    assert.equal(pet.activity.id, 'idle');
  }
  const pet = make(), sounds = [];
  pet.setPlace({ edge: 'left' }); pet.setPointer(140,40,100,100); pet.update(450);
  assert.equal(pet.activity.id, 'tilt');
  pet.bus.on('sound', s => sounds.push(s.type));
  pet.state.affinity = 60; pet.setPointer(-9999,0,100,100); pet.update(1);
  pet.setActivity('idle'); pet.setPointer(100,40,100,100); pet.update(450); pet.update(450);
  assert.deepEqual(sounds, ['greet']);
});

test('同样距离初识会退避，同样划速只惊动陌生的夜鹭', () => {
  for (const affinity of [0, 60]) {
    const pet = make();
    pet.state.affinity = affinity;
    pet.setPointer(250, 40, 100, 100, 1); pet.update(450);
    assert.equal(pet.activity.id, affinity ? 'look' : 'walk');
    pet.setActivity('idle');
    pet.setPointer(-110, 40, 100, 100, 101); pet.update(1); // 平滑后 1440 px/s
    assert.equal(pet.activity.id, affinity ? 'idle' : 'alert');
  }
});

test('靠近不打断睡眠、捕猎、拖拽，锁睡等待落地', () => {
  for (const affinity of [0,60]) {
    for (const id of ['sleep','forage','held','fall']) {
      const pet = make(); pet.state.affinity = affinity; pet.setActivity(id);
      pet.setPointer(100,40,100,100); pet.update(500);
      assert.equal(pet.activity.id, id);
      pet.command('setSleepLock', { on: true });
      assert.equal(pet.activity.id, id);
      if (id === 'held') {
        pet.command('drop'); pet.command('landed');
        assert.equal(pet.activity.id, 'sleep');
      }
    }
  }
});

test('悬停暂停行为与鼠标响应；落地恢复；爬墙不会卡死', () => {
  const pet = make();
  pet.setPlace({ mode: 'hover' });
  pet.setPointer(100,40,100,100);
  for (let i = 0; i < 5; i++) pet.update(2000);
  assert.equal(pet.activity.id, 'idle');
  assert.equal(pet.activity.t, 0); assert.equal(pet.state.clockMs, 10000);
  pet.setPlace({ mode: 'ground' }); pet.update(450);
  assert.equal(pet.activity.meta.shy, true);
  pet.setActivity('climb'); pet.setPlace({ mode: 'wall' });
  pet.activity.t = pet.activity.duration - 1; pet.update(1);
  assert.notEqual(pet.activity.id, 'climb');
});

test('捕获后从进食起算 1150ms 只响一次吞咽，结束再锁睡', () => {
  const pet = make(), sounds = [];
  pet.bus.on('sound', s => sounds.push(s.type));
  pet.setActivity('forage'); pet.update(1400);
  pet.activity.phaseT = pet.activity.meta.watchMs - 1; pet.update(1); pet.update(480);
  assert.equal(pet.activity.phase, 'eat');
  pet.command('setSleepLock', { on: true }); pet.update(1149);
  assert.deepEqual(sounds, []); pet.update(1);
  assert.deepEqual(sounds, ['gulp']); pet.update(1150);
  assert.deepEqual(sounds, ['gulp']); assert.equal(pet.activity.id, 'sleep');
});
