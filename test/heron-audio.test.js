const { test } = require('node:test');
const assert = require('node:assert/strict');
const { create, render, rate } = require('../src/renderer/heron-audio');

function seeded(seed) {
  return () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 32;
}
const rms = x => Math.sqrt(x.reduce((sum, s) => sum + s * s, 0) / x.length);

test('all pet sounds render bounded PCM with silent boundaries', () => {
  const random = seeded(92);
  for (const type of 'kwak greet peep hungry squawk buzz gulp splash snore rustle rustleOne flap flapOne'.split(' ')) {
    const x = render(type, random);
    assert.ok(x[0] === 0 && x.at(-1) === 0, type);
    assert.ok(x.every(v => Math.abs(v) <= .25), type);
    if (type==='rustle' || type==='rustleOne') {
      assert.ok(rms(x)>.001 && rms(x)<.003,type);
    } else assert.ok(rms(x) > .003 && rms(x) < .11, type);
  }
  assert.equal(render('unknown'), null);
});

test('short qwar has a nasal peak and is stronger than contact notes', () => {
  const x = render('kwak', seeded(1234));
  assert.ok(x.length / rate > .121 && x.length / rate < .233);
  for (const type of ['greet', 'peep']) assert.ok(rms(render(type, seeded(2))) < rms(x));
  assert.notDeepEqual(x, render('kwak', seeded(1235)));
  // Accumulate narrow Goertzel bins across broad bands, not individual harmonics.
  function power(low, high) {
    let sum = 0;
    for (let f = low; f < high; f += 10) {
      const w = 2 * Math.cos(2 * Math.PI * f / rate);
      let a = 0, b = 0;
      for (const s of x) { const c = s + w * a - b; b = a; a = c; }
      sum += a * a + b * b - w * a * b;
    }
    return sum;
  }
  assert.ok(power(1100, 2000) > power(100, 1000));
  assert.ok(power(1100, 2000) > 10 * power(3000, 8000));
});

test('lazy playback, gain, mute, source limit and cleanup', () => {
  const sources = [];
  let master;
  class AudioContext {
    currentTime = 1;
    createGain() {
      master = { setTargetAtTime(v) { this.value = v; } };
      return { gain: master, connect() {} };
    }
    createBuffer(ch, n, sampleRate) {
      assert.equal(ch, 1); assert.equal(sampleRate, rate);
      return { copyToChannel(data) { assert.equal(data.length, n); } };
    }
    createBufferSource() {
      return { connect() {}, disconnect() {}, start() { sources.push(this); }, stop(t) { this.stopTime = t; } };
    }
  }
  const s = create({ AudioContext });
  s.setMuted(true); s.play('greet'); assert.equal(master, undefined);
  assert.equal(s.toggle(), false); s.play('greet'); assert.equal(master.value, .7);
  s.setVolume(2); assert.equal(master.value, 1);
  s.setVolume(.25); assert.equal(master.value, .25);
  for (let i = 0; i < 6; i++) s.play('peep');
  assert.equal(sources.length, 4);
  sources[0].onended(); s.play('kwak'); assert.equal(sources.length, 5);
  s.toggle(); assert.equal(master.value, 0); assert.equal(sources[4].stopTime, 1.025);
  s.toggle(); s.setVolume(-1); sources[1].onended(); s.play('peep');
  assert.equal(sources.length, 5); assert.equal(s.volume, 0);
  assert.doesNotThrow(() => create({}).play('kwak'));
});

test('interactive sounds stay soft and vary across takes', () => {
  const { grips } = require('../src/renderer/heron-audio');
  assert.equal(new Set(Object.values(grips)).size,5);
  for(const key of [...Object.values(grips),'level','land','perch','purr','ripple']){
    const x=render(key,seeded(42),0);
    assert.ok(x.every(v=>Math.abs(v)<=.25) && x[0]===0 && x.at(-1)===0,key);
    assert.ok(rms(x)>.003 && rms(x)<.08,key);
    assert.notDeepEqual(x,render(key,seeded(15),2),key);
  }
});

test('工坊脚步、抓握和喷溅音效含有效采样，停止后可立即重播',()=>{
  for(const type of ['step','grip','spray','plop','splat','drip']){
    const pcm=render(type,seeded(3),1);
    assert.ok(rms(pcm)>.001 && rms(pcm)<.1,type);
    assert.ok(pcm[0]===0 && pcm.at(-1)===0,type);
  }
  let starts=0,stops=0;
  class AudioContext{
    currentTime=0;
    createGain(){return {gain:{},connect(){}}}
    createBuffer(){return {copyToChannel(){}}}
    createBufferSource(){return {start(){starts++},stop(){stops++},connect(){}}}
  }
  const player=create({AudioContext});
  player.play('snore');player.stopAll();player.play('snore');
  assert.equal(starts,2);assert.equal(stops,1);
});
