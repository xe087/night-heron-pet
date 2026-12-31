const test=require('node:test');
const assert=require('node:assert/strict');
const art=require('../src/renderer/heron-art');
test('不同通道分离，步频、呼吸和高度作用于实际姿态',()=>{
  globalThis.NH_TWEAKS={__keys:{walk:[
    {t:1,pose:{legMul:2,bobMul:2,hopAdd:6}},
    {t:0,pose:{legMul:0,bobMul:1,hopAdd:0}},
    {t:.5,pose:{eyeBlink:1}}]}};
  try {
    const p=art.applyKeyframes('walk',.25,{legPhase:6,bob:2,hop:2,eyeBlink:.2});
    assert.deepEqual(p,{legPhase:3,bob:2.5,hop:3.5,eyeBlink:1});
  } finally {delete globalThis.NH_TWEAKS;}
});
test('缓动、保持、重复帧与区间外采样',()=>{
  globalThis.NH_TWEAKS={__keys:{idle:[
    {t:0,pose:{tilt:0},ease:'smooth'}, {t:.5,pose:{tilt:3}},
    {t:.5,pose:{tilt:1},ease:'hold'}, {t:1,pose:{tilt:2}}]}};
  try {
    assert.deepEqual([-.5,.125,.5,.99,1.2].map(t=>art.sampleKeyframes('idle',t).tilt),[0,.15625,1,1,2]);
    assert.deepEqual(art.sampleKeyframes('unknown',.4),{});
  } finally {delete globalThis.NH_TWEAKS;}
});
test('预览和桌面在判定帧与起鱼首帧均对准抬高的水面',()=>{
  for(const size of [112,150]) for(const [name,k,ms] of [['hunt-strike',.72,480],['hunt-eat',0,2300]]){
    const p=art.poseTarget(name,k*ms/1000,{durationMs:ms,tMs:k*ms});
    art.alignBill(p,name,k,15*size/112,size);
    const tip=art.billTip(p);
    assert.ok(Math.abs(tip.y*size/178+15*size/112)<1.5);
    assert.ok(Math.abs(tip.x/178-art.strikeReach)<.01);
  }
});