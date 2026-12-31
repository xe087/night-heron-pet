'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { create } = require('../src/renderer/field-journal.js');

function memory(raw) {
  const items = new Map();
  return { getItem: k => items.get(k) ?? raw, setItem: (k, v) => items.set(k, v) };
}

function render(journal) {
  const labels = [], shapes = [];
  let depth = 0;
  journal.draw({
    save() { depth++; }, restore() { depth--; },
    translate(x, y) { assert.deepEqual([x, y], [11, 25]); },
    beginPath() {}, fill() {}, roundRect(...args) { shapes.push(args); },
    fillText(label) { labels.push(label); }
  }, 11, 25, 1000);
  assert.equal(depth, 0);
  assert.deepEqual(shapes[0].slice(0, 4), [0, 0, 260, 190]);
  return labels.join(' ');
}

test('浏览器保留已有 NH 成员', () => {
  const window = { NH: { prior: 1 } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/renderer/field-journal.js'), 'utf8'), { window });
  assert.equal(window.NH.prior, 1);
  assert.equal(typeof window.NH.FieldJournal.create().record, 'function');
});

test('图鉴按 id 去重，计数和称号跨会话保留', () => {
  const storage = memory();
  const fish = { id: 'fish', name: '小鱼', perfect: true };
  assert.equal(create(storage).record('fish', fish), '初探浅滩');
  const journal = create(storage);
  assert.equal(journal.record('fish', fish), '');
  assert.equal(journal.record('fish', { ...fish, id: 0 }), '');
  assert.equal(journal.record('fish', { ...fish, id: 'loach', name: '泥鳅' }), '浅滩博物家');
  assert.match(render(create(storage)), /浅滩博物家 捕获 4 次 图鉴 3 种 完美 4 次 最近捕获 · 泥鳅/);
  assert.equal(create(storage).record('fish', fish), '凝神一击');
  assert.equal(create(storage).record('fish', fish), '');
});

test('日常行为仅在首次达到门槛时解锁', () => {
  for (const [event, goal] of Object.entries({ pet: 5, feed: 5, play: 5, flight: 3, sleep: 3 })) {
    const storage = memory();
    for (let i = 1; i < goal; i++) assert.equal(create(storage).record(event), '');
    assert.ok(create(storage).record(event));
    assert.equal(create(storage).record(event), '');
  }
});

test('存储损坏、禁用、非法事件和无效鱼获', () => {
  for (const storage of [undefined, memory('{'), memory('null'),
    memory(JSON.stringify({ ids: [null, {}, ''], fish: -2, perfect: 50, pet: '9', title: '伪造' })),
    { getItem() { throw Error('denied'); }, setItem() { throw Error('quota'); } }]) {
    const journal = create(storage);
    assert.equal(journal.record('__proto__'), '');
    assert.equal(journal.record('fish', null), '');
    assert.match(render(journal), /岸边见习生 捕获 0 次 图鉴 0 种 完美 0 次.*抚摸 0/);
    assert.equal(journal.record('fish', { id: 'fish', name: '小鱼' }), '初探浅滩');
    assert.match(render(journal), /捕获 1 次/);
  }
});
