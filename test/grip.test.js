const test=require('node:test');
const assert=require('node:assert/strict');
const art=require('../src/renderer/heron-art.js');

test('head lift extends the neck progressively and responds to upward velocity',()=>{
  for(const front of [true,false]){
    const neck=(lift,vy)=>art.gripPose(art.basePose(),{part:'head',front,lift,vy},2).neckLift;
    assert.equal(neck(0,0),0);
    assert.ok(neck(35,0)<neck(90,0));
    assert.ok(neck(90,0)<neck(90,-650));
    assert.equal(neck(90,-800),neck(900,-3000));
  }
});

test('both feet suspend the body below the pin at different frame rates',()=>{
  for(const front of [true,false])for(const sign of [-1,1])for(const fps of [30,60,120]){
    const g={front,sign,part:'foot',point:{x:0,y:0},angle:0,omega:0,weight:0};
    let pin;
    for(let n=0;n<fps*2;n++){
      const p=art.gripPose(art.poseTarget('held',n/fps),g,n/fps);
      pin=art.suspend(p,g,1/fps,0,0);
      assert.ok(Number.isFinite(pin.x+pin.y));
    }
    assert.ok(sign*g.angle>3 && sign*g.angle<3.4);
    assert.ok(pin.y < -210 && Math.abs(pin.x)<10);
  }
});
