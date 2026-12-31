'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPet } = require('../src/core/pet');
const species = require('../src/data/species');
const foods = require('../src/data/foods');
const journal = require('../src/renderer/field-journal');
const make = (rng = () => 0) => createPet({ species, foods, rng, needs: { satiety: 20, energy: 80 } });
function watch(rng) {
  const pet = make(rng);
  pet.setActivity('forage'); pet.update(1400);
  return pet;
}
function finish(pet) {
  pet.activity.phaseT = pet.activity.meta.watchMs - 1;
  pet.update(1); pet.update(480);
}
test('蓝圈试探仅消耗本次机会，重试清空加成和输入', () => {
  let miss = true;
  const pet = watch(() => miss ? 0.99 : 0);
  const a = pet.activity;
  a.phaseT = a.meta.teaseAt + 100;
  assert.equal(pet.fishingCue().kind, 'tease');
  assert.ok(pet.command('strikeTap'));
  a.phaseT = a.meta.watchMs - 200;
  assert.equal(pet.command('strikeTap'), false);
  assert.equal(a.meta.tapBonus, 0);
  finish(pet); miss = false;
  assert.equal(a.phase, 'watch');
  a.phaseT = a.meta.watchMs - 600;
  assert.deepEqual(pet.fishingCue(), { kind: 'bite', bonus: 0.35 });
  assert.ok(pet.command('strikeTap'));
  finish(pet); assert.equal(pet.state.affinity, 3);
});
test('挂机自动捕获不涨好感，金圈前段配合加 2', () => {
  const auto = watch(); finish(auto);
  assert.equal(auto.activity.phase, 'eat');
  assert.equal(auto.state.affinity, 0);
  const pet = watch(); pet.activity.phaseT = pet.activity.meta.watchMs - 900;
  assert.ok(pet.command('strikeTap'));
  assert.equal(pet.activity.meta.tapBonus, 0.15);
  finish(pet); assert.equal(pet.state.affinity, 2);
});
test('好感存档兼容、上限及抚摸冷却', () => {
  const pet = make();
  pet.command('pet', { kind: 'chin' }); pet.command('pet');
  assert.equal(pet.state.affinity, 2);
  pet.command('feed', { foodId: 'frog' });
  const save = pet.serialize(); const other = make(); other.restore(save);
  assert.equal(other.state.affinity, 5);
  other.restore({ ...save, affinity: 120 }); assert.equal(other.state.affinity, 100);
  delete save.affinity; other.restore(save); assert.equal(other.state.affinity, 0);
});
test('缓慢靠近按好感分档，原地停留不重复，手记显示当前值', () => {
  for (const [value, expected] of [[19, []], [20, ['note']], [60, ['heart']]]) {
    const pet = make(), moods = [], labels = [];
    pet.restore({ ...pet.serialize(), affinity: value });
    pet.setActivity('idle'); pet.bus.on('mood', e => moods.push(e.kind));
    pet.setPointer(100, 40, 100, 100); pet.update(450); pet.update(450);
    assert.deepEqual(moods, expected);
    journal.create().draw({ save(){}, restore(){}, translate(){}, beginPath(){}, fill(){}, rect(){},
      fillText(s){ labels.push(s); } }, 0, 0, 0, pet.state.affinity);
    assert.ok(labels.some(s => s.includes(`好感 ${value}/100`)));
  }
});

test('睡眠中空池恢复，无需喂食即可反复跃水，长帧不漏事件', () => {
  const pet = make(), events = [];
  pet.setActivity('sleep'); pet.state.sleepLock = true;
  pet.state.pond.fish.length = 0;
  pet.bus.on('fishLeap', e => events.push(e));
  for (let i = 0; i < 15; i++) {
    pet.update(2000);
    const school = pet.state.pond.fish;
    assert.ok(school.some(f => !f.airborne && !f.visible));
    assert.ok(school.every(f => f.visible === f.airborne));
  }
  assert.equal(pet.activity.id, 'sleep');
  assert.ok(events.length >= 6);
  assert.deepEqual(events.slice(0, 3).map(e => e.phase), ['takeoff', 'air', 'splash']);
  assert.deepEqual(events.slice(0, 3).map(e => e.visible), [true, true, false]);
  assert.equal(events[0].height, 0); assert.ok(events[1].height > 0);
  assert.equal(events[2].height, 0);
});

test('锁定同一猎物，捕后补位，分次吞咽不重复结算', () => {
  for (const [id, size, strike, expected] of [
    ['fish', 1, 'skim', ['gulp', 'satisfied']],
    ['loach', 2, 'dive', ['shake', 'gulp', 'gulp', 'satisfied']],
  ]) {
    const pet = createPet({ species, foods: foods.filter(f => f.id === id), rng: () => 0,
      pondRandom: () => .8, needs: { satiety: 15, energy: 80 } });
    const events = [], fish = pet.state.pond.fish;
    fish.forEach(f => { f.size = size; });
    pet.bus.on('swallow', e => events.push(e.phase));
    pet.setActivity('forage'); pet.update(1400);
    const plan = pet.activity.meta.plan;
    assert.ok(fish.some(f => f.id === plan.fishId && !f.visible));
    assert.equal(plan.strike, strike);
    finish(pet);
    assert.equal(fish.length, 2);
    assert.ok(!fish.some(f => f.id === plan.fishId));
    assert.ok(fish.every(f => !f.visible));
    const exp = pet.progression.state.exp;
    pet.update(2000);
    assert.deepEqual(events, expected);
    assert.equal(pet.progression.state.exp, exp);
    assert.equal(pet.progression.state.stats.huntsWon, 1);
  }
});
