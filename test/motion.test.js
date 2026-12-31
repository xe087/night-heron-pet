const test = require('node:test');
const assert = require('node:assert/strict');
const art = require('../src/renderer/heron-art');
const pose = (name, k, ms) => art.poseTarget(name, k*ms/1000, {durationMs:ms,tMs:k*ms});
test('喙尖在判定帧触水并连续衔接叼鱼',()=>{
  const hit = art.billTip(pose('hunt-strike',0.72,480));
  assert.ok(Math.abs(hit.y)<3 && Math.abs(hit.x-178*art.strikeReach)<1);
  const lift = art.billTip(pose('hunt-eat',0,2300));
  assert.ok(Math.hypot(hit.x-lift.x,hit.y-lift.y)<1);
});
test('三视角动画全程数值有效，Canvas 栈平衡',()=>{
  let depth=0;
  const ctx=new Proxy({save(){depth++},restore(){assert.ok(--depth>=0)}},{get:(o,k)=>o[k]??((...args)=>{for(const v of args) if(typeof v==='number')assert.ok(Number.isFinite(v),k)})});
  for(const [name,ms] of Object.entries({'hunt-watch':2620,'hunt-strike':480,'hunt-eat':2300,fly:1800,walk:1500,held:1500,sleep:4800})) {
    for(let i=0;i<=60;i++){
      const p=pose(name,i/60,ms);
      if(name==='hunt-eat') p.prey={kind:'fish',progress:i/60};
      art.draw(ctx,0,0,112,-1,p,{});
      for(const back of [false,true])art.drawFrontBack(ctx,0,0,112,p,{},back);
      assert.equal(depth,0);
    }
  }
});
test('转身头先翼后，滑翔与收腿连续，悬停不按航程自动降落',()=>{
  const mid = art.turnPose(.5,-1,1);
  assert.ok(mid.head > mid.body && mid.body > mid.wing && mid.profile === 0);
  const fly = (t,extra={}) => art.poseTarget('fly',t,{durationMs:2000,tMs:t*1000,...extra});
  assert.ok(fly(.3,{startled:true}).wingFlap > fly(.3).wingFlap);
  assert.ok(fly(1).beatPower < .15 && fly(1).legTrail > .9);
  assert.ok(fly(.4).tilt < 0 && fly(1.45).tilt > 0 && fly(1.85).legTrail < .1);
  assert.ok(fly(5,{hover:true}).fly === 1 && fly(2).fly === 0);
  for(let i=1;i<200;i++){
    const p=fly(i/100), prev=fly((i-1)/100);
    assert.ok(p.wingFlap >= prev.wingFlap && p.wingFlap-prev.wingFlap < .33);
    assert.ok(Math.abs(p.legTrail-prev.legTrail)<.06);
  }
});

test('窗口追随按速度、距离、休息状态切换，减速可落脚', () => {
  const phase = opts => art.followPhase({phase:'run', dx:9, dy:0, speed:120, moved:true, ...opts});
  assert.equal(phase({}), 'run');
  assert.equal(phase({dy:14}), 'carry');
  assert.equal(phase({resting:true, dx:45}), 'carry');
  assert.equal(phase({speed:410}), 'glide');
  assert.equal(phase({dx:40}), 'glide');
  assert.equal(phase({phase:'glide', speed:220}), 'glide');
  assert.equal(phase({phase:'glide'}), 'land');
  assert.equal(phase({phase:'glide', speed:410, still:true}), 'land');
  const p = art.basePose();
  art.perchMotion(p,'bottom',{phase:'glide',t:.4});
  assert.ok(p.fly && p.legTrail > .5 && p.beatPower < .2);
  art.perchMotion(p,'bottom',{phase:'land',landing:1,t:.7});
  assert.equal(p.fly + p.legTrail,0);
  art.perchMotion(p,'bottom',{settle:.5});
  assert.ok(p.wingLift > .5 && p.crouch > 0);
});

test('点啄、掠水、俯冲在实机与预览尺寸均对准水面并连续起鱼', () => {
  for (const size of [112,150]) {
    const water = -15*size/112, origin = -art.footLift(size);
    for (const strike of ['pick','skim','dive']) {
      for (const [anim,k,ms] of [['hunt-strike',.72,480],['hunt-eat',0,2300]]) {
        const p = pose(anim,k,ms);
        art.huntMotion(p,anim,{strike},k);
        art.alignBill(p,anim,k,origin-water,size);
        const tip = art.billTip(p);
        assert.ok(Math.abs(origin+tip.y*size/178-water)<1e-6);
        assert.ok(Math.abs(tip.x/178-art.strikeReach)<1e-6);
      }
    }
  }
});

test('鼠标采样区分悬停、慢抚、单向划过与快速折返，冷却后收势', () => {
  const m = {};
  const move = (x,t,crown=false) => art.trackPointer(m,x,0,t,Math.abs(x),crown);
  const at = (t,shy=false) => {
    const p = art.basePose();
    art.pointerMotion(p,m,t,{focus:1,curiosity:1,retreat:0,dx:0,dy:0,shy});
    return p;
  };
  move(80,0);
  const peek = at(.8);
  assert.ok(peek.headTilt>.3 && peek.neckLift>.3);
  move(15,.8);
  assert.equal(at(.8).headTilt,peek.headTilt);
  move(7,.86,true); move(-3,.92,true);
  assert.ok(at(1.15).eyeBlink>.9 && at(1.15,true).eyeBlink<.4);
  move(-70,1.7); move(40,1.76);
  assert.equal(at(1.78).wingLift,0);
  move(-60,1.83); move(60,1.91);
  assert.equal(m.shake,1.83);
  assert.ok(at(1.95).wingLift>.6 && at(1.95).crouch>.4);
  assert.equal(at(2.6).wingLift,0);
});

test('慢放检查理羽换区、抖羽比例与悬垂脚连续，踱步放慢时抬颈', () => {
  for (const t of [1.1,2.2,3.3]) {
    const before=art.poseTarget('preen',t-.001), after=art.poseTarget('preen',t+.001);
    for (const key of ['headDX','headDY','headTilt','wingLift','bodyDX']) {
      assert.ok(Math.abs(before[key]-after[key])<.01,key);
    }
  }
  for (let i=1;i<=72;i++) {
    const a=pose('ruffle',(i-1)/72,1200), b=pose('ruffle',i/72,1200);
    assert.ok(Math.abs(a.squashY-b.squashY)<.02 && Math.abs(a.squashX-b.squashX)<.02);
  }
  const ankle = dangle => {
    const points=[];
    const ctx=new Proxy({lineTo(x,y){points.push([x,y]);}}, {get:(o,k)=>o[k]??(()=>{})});
    art.draw(ctx,0,0,112,1,{...art.basePose(),dangle},{});
    return points[1];
  };
  const [x,y]=ankle(.249), [u,v]=ankle(.251);
  assert.ok(Math.hypot(x-u,y-v)<.1);
  assert.ok(art.pace(1.1)<.35 && art.poseTarget('walk',1.1).neckLift>0);
  const step = t => art.poseTarget('walk',t).legPhase;
  assert.ok(Math.abs((step(1.11)-step(1.1))/(step(.11)-step(.1))-art.pace(1.1))<1e-6);
  assert.ok(art.poseTarget('held',1.6,{speed:850}).wingOut>art.poseTarget('held',1.6).wingOut+.15);
});

test('睡醒连续，闭眼后单足支撑，提前叫醒不跳到熟睡',()=>{
  for(const t of [.18,.73,1.28,1.85,6.4]) {
    const p=art.poseTarget('sleep',t);
    const wake=art.poseTarget('wake',0,{durationMs:1100,tMs:0,restTime:t});
    for(const k of ['sleep','footAY','footBY','headDX','headDY','eyeBlink','crouch','bob'])
      assert.ok(Math.abs(p[k]-wake[k])<1e-6,k);
    assert.equal(p.footBY,0);
    if(t>1.8)assert.ok(p.eyeBlink===1 && p.footAY>60 && art.headAnchor(p).x<0);
  }
  const up=pose('wake',1,1100);
  assert.equal(up.sleep+up.footAY+up.eyeBlink,0);
});

test('两侧攀附换爪始终至少一爪锁在边缘，反向移动不滑步',()=>{
  for(const size of [112,187.5])for(const dir of [-1,1]){
    for(let j=0;j<240;j++){
      const travel=j*dir*.2;
      const fixed=[-1,1].some(side=>{
        const a=art.wallFoot(side,travel,size);
        const b=art.wallFoot(side,travel+.2*dir,size);
        return a.lift===0 && b.lift===0 && Math.abs((b.y-a.y)*size/178+.2*dir)<1e-6;
      });
      assert.ok(fixed);
    }
  }
});

test('正面鸣叫先转正再张喙，喙间显示淡红口腔，收尾闭合',()=>{
  const colors=[];
  const ctx=new Proxy({fill(){colors.push(this.fillStyle)}},{get:(o,k)=>o[k]??(()=>{})});
  for (const k of [0,.2,.45,.8,1]) {
    colors.length=0;
    const p=pose('call',k,1150);
    art.drawFrontBack(ctx,0,0,112,p,{},false);
    assert.equal(colors.includes('#f4a19d'),k===.45);
  }
});

test('新增日常动作双向渲染，动作首尾回到站姿',()=>{
  const states=require('../src/data/states').states;
  const ctx=new Proxy({},{get:(o,k)=>o[k]??((...args)=>{for(const v of args)if(typeof v==='number')assert.ok(Number.isFinite(v),k)})});
  for(const id of ['wingReach','peerDown','skyWatch','nodOff','shoulderPreen']){
    const ms=states[id].duration;
    for(let i=0;i<=100;i++){
      const p=pose(id,i/100,ms);
      for(const dir of [-1,1])art.draw(ctx,0,0,120,dir,p,{});
      if(i===0||i===100)for(const [k,v] of Object.entries(art.basePose()))if(typeof v==='number')assert.ok(Math.abs(p[k]-v)<1e-6,id+' '+k);
    }
    assert.notDeepEqual(pose(id,.5,ms),art.basePose());
  }
});
