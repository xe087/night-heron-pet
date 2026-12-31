'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPet } = require('../src/core/pet.js');
const art = require('../src/renderer/heron-art.js');
const species = require('../src/data/species.js');
const foods = require('../src/data/foods.js');

function setup(id) {
  const pet = createPet({ species, foods, timeOpts:{startHour:21} });
  const events = [];
  pet.bus.on('poop', e => events.push(e.kind));
  pet.state.poopUrge = 2;
  const a = pet.setActivity(id,{screen:id === 'poop'});
  return {pet,a,events};
}

for (const [id,kind] of [['poop','poopScreen'],['walk','poopWalk'],['fly','poopFly']]) {
  test(kind+' 仅结算一次，不重启主动画', () => {
    const {pet,a,events} = setup(id);
    const duration = a.duration;
    while (a.t < a.relief.at+360) {
      pet.update(23);
      pet.updateRelief(true);
      pet.updateRelief(true);
    }
    assert.equal(pet.activity,a);
    assert.equal(a.duration,duration);
    assert.deepEqual(events,[kind]);
    assert.equal(pet.state.poopUrge,1);
    assert.ok(pet.state.cooldowns.poop > 0);
    if (id === 'poop') {
      while (pet.activity === a) pet.update(23);
      assert.deepEqual(events,[kind]);
    } else {
      const p = art.poseTarget(id,1,{durationMs:duration});
      const ref = {...p};
      art.reliefPose(p,kind,0);
      assert.ok(p.tailTilt < ref.tailTilt);
      assert.deepEqual({...p,tailTilt:ref.tailTilt},ref);
      for (const dir of [-1,1]) {
        const d = art.dropPoint(kind,200,180,112,dir,300);
        assert.ok((200-d.x)*dir>0 && d.startY<d.y);
      }
    }
  });
}

test('冷却、消化、无便意、转身和中断都不补发', () => {
  for (const reason of ['cooldown','digest','empty','turn','interrupt']) {
    const {pet,a,events} = setup('walk');
    if (reason === 'cooldown') pet.state.cooldowns.poop=10;
    if (reason === 'digest') pet.state.digestMs=5000;
    if (reason === 'empty') pet.state.poopUrge=0;
    a.t=a.relief.at-250;
    pet.updateRelief(true);
    if (reason === 'interrupt') pet.setActivity('idle');
    a.t+=250;
    pet.updateRelief(reason !== 'turn');
    pet.updateRelief(true);
    assert.deepEqual(events,[]);
  }
});

test('冲屏与轻版独立，贴屏坐标限于视口，恢复站姿不重复结算', () => {
  const {pet,events}=setup('poop');
  for (const dir of [-1,1]) {
    const d=art.dropPoint('poopImpact',dir<0?10:990,740,112,dir,740,1000,800);
    assert.ok(d.x>=d.radius && d.x<=1000-d.radius && d.y<d.startY);
    assert.ok(d.travel<.3);
  }
  const a=pet.setActivity('poop',{screen:true,impact:true});
  while(pet.activity===a) {
    pet.update(20);
    pet.updateRelief(true);
    pet.updateRelief(true);
  }
  assert.deepEqual(events,['poopImpact']);
});

test('走、飞、原地释放都先喷射后落地，越高滞空越久',()=>{
  for(const kind of ['poopWalk','poopFly','poopStill']){
    const side=art.dropPoint(kind,300,450,112,-1,450);
    const air=art.dropPoint(kind,300,150,112,-1,450);
    assert.ok(side.travel>0 && air.travel>side.travel);
    assert.ok(side.x>side.startX && side.startY<side.y);
  }
});
