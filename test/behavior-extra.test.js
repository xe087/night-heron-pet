'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBrain } = require('../src/core/brain.js');
const species = require('../src/data/species.js');

function weights(period = 'night', recent = [], changes = {}) {
  const ctx = {
    needs: { satiety: 70, energy: 60, mood: 65 },
    period, recent, active: species.active[period], bored: 1, cooldowns: {},
    pointer: { visible: false }, place: { edge: 'left' }, ...changes,
  };
  return Object.fromEntries(createBrain(species).candidates(ctx).map(a => [a.id, a.weight]));
}

test('白天偏静，夜间多观察，精力充足不瞬睡', () => {
  const day = weights('day'), night = weights();
  assert.ok(day.idle > night.idle && day.sleep > 0 && !night.sleep);
  assert.ok(night.look > day.look && night.walk > day.walk && night.call > day.call);
  assert.ok(!weights('day', [], { needs: { satiety: 60, energy: 90, mood: 70 } }).sleep);
});

test('靠近时先观察，不连续追随、讨食和鸣叫', () => {
  const pointer = { visible: true, dist: 250, speed: 80 };
  const ctx = { pointer, needs: { satiety: 35, energy: 60, mood: 60 } };
  const near = weights('night', [], ctx);
  assert.ok(near.look > weights().look && near.beg && near.follow);
  const after = weights('night', ['idle', 'beg'], ctx);
  assert.ok(!after.follow && !after.beg && !after.call && after.look);
});

test('大动作后站定，惊醒后观察或伸展，哈欠后倾向小睡', () => {
  for (const id of ['fly', 'climb', 'walk', 'fall', 'play']) {
    const next = weights('night', [id]);
    assert.ok(!next.fly && !next.walk && !next.climb && next.look > weights().look);
  }
  assert.ok(weights('night', ['wake']).stretch > weights().stretch);
  assert.ok(weights('night', ['alert']).look > weights().look);
  assert.ok(weights('day', ['yawn']).sleep > weights('day').sleep);
});

test('抑制连续动作和来回循环，不阻碍饥困或破坏冷却', () => {
  const once = weights('night', ['tilt']), twice = weights('night', ['shift', 'tilt']);
  assert.ok(once.tilt < twice.tilt && twice.tilt < weights().tilt);
  const hungry = { needs: { satiety: 10, energy: 65, mood: 60 } };
  assert.equal(weights('night', ['forage'], hungry).forage, weights('night', [], hungry).forage);
  assert.ok(!weights('night', [], { ...hungry, cooldowns: { forage: 5 } }).forage);
  const tired = weights('night', ['sleep'], { needs: { satiety: 10, energy: 10, mood: 60 }, cooldowns: { sleep: 10 } });
  assert.ok(tired.sleep > tired.idle && !tired.forage);
});

test('连续软衔接逐步减弱，站立和观察不反复交替', () => {
  const chained = weights('night', ['tilt', 'look']).peck;
  assert.ok(chained > weights().peck && chained < weights('night', ['tilt']).peck);
  assert.ok(weights('night', ['look', 'idle', 'look']).idle < weights('night', ['look', 'idle']).idle);
});

test('固定活跃度下黎明偏梳羽、黄昏偏伸展、夜间偏啄探；亲密时更愿意跟随', () => {
  const ctx = { active: 1, pointer: { visible: true, dist: 250, speed: 50 } };
  const night = weights('night', [], ctx), dawn = weights('dawn', [], ctx);
  assert.ok(dawn.preen > night.preen && night.peck > dawn.peck);
  assert.ok(weights('dusk', [], ctx).stretch > night.stretch);
  assert.ok(weights('night', [], { ...ctx, affinity: 60 }).follow > weights('night', [], { ...ctx, affinity: 30 }).follow);
});
