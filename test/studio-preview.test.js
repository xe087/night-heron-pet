const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = f => fs.readFileSync(path.resolve(__dirname,'../src/renderer',f),'utf8');

function preview() {
  const html = source('preview.html'), nodes = {}, labels = {}, sounds = [];
  let tick;
  const noop = () => {};
  const ctx = new Proxy({fillText(text,x,y){ labels[text] = {x,y}; }}, {get:(o,k)=>o[k] ?? noop});
  function node(tag) {
    return { style:{setProperty:noop}, dataset:{}, classList:{toggle:noop}, children:[],
      tag, setAttribute(key,value){this[key]=value;},
      append(...els){for(const el of els)this.appendChild(el);},
      prepend(el){ el.parentElement=this;this.children.unshift(el);if(el.id)nodes[el.id]=el; },
      get nextSibling(){const a=this.parentElement.children;return a[a.indexOf(this)+1];},
      appendChild(el){ if(typeof el==='string')el={textContent:el};if(el.id)nodes[el.id]=el; el.parentElement=this; this.children.push(el); return el; }, replaceChildren(...els){ this.children = els; },
      get firstChild(){return this.children[0]}, querySelector(q){return this.querySelectorAll("button").find(el=>q.includes("aria-current")?el["aria-current"]==="true":!el.hidden)}, querySelectorAll(selector){ if(selector==='button')return this.children.flatMap(el=>el.tag==='button'?[el]:el.querySelectorAll?.('button')||[]);
        return selector === 'input' ? [{},{}] : this.children.slice(1); }, getContext:()=>ctx, setPointerCapture:noop,
      getBoundingClientRect:()=>({left:0,top:0,width:640,height:480}) };
  }
  for (const [,id] of html.matchAll(/ id="([^"]+)"/g)) nodes[id] = node();
  nodes.fps.value = 24;
  const browser = vm.createContext({ document:{getElementById:id=>nodes[id],createElement:node},
    Option:function(label,value){this.textContent=label;this.value=value;}, performance:{now:()=>0},
    ResizeObserver:class { observe(){} }, setTimeout:noop, clearTimeout:noop, addEventListener:noop, requestAnimationFrame:cb=>{tick=cb;} });
  browser.window = browser;
  for (const [,file] of html.matchAll(/<script src="([^"]+)"/g)) {
    if (file === 'preview.js') browser.HeronAudio.create = () => ({resume:()=>true,play:id=>sounds.push(id)});
    vm.runInContext(source(file), browser, {filename:file});
  }
  const select = value => nodes.actions.onchange({target:{value}});
  const seek = (t,total) => { nodes["sk-keys"].onpointerdown({button:0,target:node(),clientX:640*t/total}); tick(t); };
  return {nodes, labels, sounds, tick, browser, select, seek, noop};
}

test('预览真实脚本：默认拟态、拖颈写帧、试听、候鱼倒拖', () => {
  const {nodes,labels,sounds,tick,browser,select,seek,noop} = preview();
  assert.equal(nodes.actions.value,'look');
  nodes["sk-toggle"].onclick(); tick(10);
  const {x,y} = labels['颈'];
  nodes.stage.onpointerdown({button:0,clientX:x,clientY:y+17,preventDefault:noop});
  nodes.stage.onpointermove({clientX:x+12,clientY:y+17}); nodes.stage.onlostpointercapture();
  assert.ok(browser.NH_TWEAKS.__keys.look[0].pose.neckX < 0);
  select('beg'); nodes.listen.onclick(); assert.deepEqual(sounds,['hungry']);
  const {Leap} = browser.NH, times = [], sample = Leap.sample;
  Leap.sample = t => { times.push(t); return sample(t); };
  for (const [key,ms,total] of [['forage-watch',3600,3600],['sequence-hunt',2620,5900]]) {
    select(key); const start = Leap.schedule(ms,()=>.5);
    seek(ms-1000,total); assert.equal(times.length,0);
    seek(start+360,total); assert.ok(Math.abs(times.pop()-.36)<1e-8);
    seek(start-10,total); assert.equal(times.length,0);
  }
});

test('停靠预览锁定顶底边和左右爪尖，跟窗收腿后落回同一条线', () => {
  const {browser,select,seek} = preview();
  const art = browser.NH.HeronArt;
  let frame;
  art.draw = (ctx,x,y,size,dir,p) => { frame = {x,y,size,dir,p}; };
  const at = (key,ms) => { select(key); seek(ms,4000); return frame; };
  const top = at('perch-top',500), bottom = at('perch-bottom',500);
  assert.equal(top.y+art.footLift(top.size),416);
  assert.equal(top.y,bottom.y);
  assert.ok(bottom.p.crouch>top.p.crouch);
  for (const key of ['wall-left','wall-right']) {
    const {x,y,size,dir,p} = at(key,500);
    assert.equal(dir,key === 'wall-left' ? 1 : -1);
    assert.ok(p.wallGrip && !p.legPhase && !p.hop);
    assert.ok(Math.abs(x-dir*88*size/178-320)<1e-6);
    assert.ok(Math.abs(y-43*size/178-368)<1e-6);
  }
  assert.ok(at('sequence-follow',850).p.legPhase);
  assert.ok(at('sequence-follow',2000).p.fly);
  assert.equal(at('sequence-follow',3300).y,top.y);
});

test('预览按时间轴重放出入水、捕猎策略和泥鳅甩动、分吞、满足', () => {
  const {browser,select,seek} = preview();
  const {HeronArt:art,Leap} = browser.NH;
  let pose, splash;
  art.draw = (ctx,x,y,size,dir,p) => { pose = p; };
  art.drawSplash = (ctx,x,y,age,landing) => { if (age>=0 && age<.56) splash = landing; };
  const at = ms => { splash = null; seek(ms,5900); return pose; };
  select('sequence-hunt');
  const start = Leap.schedule(2620,()=>.5);
  at(start+50); assert.equal(splash,false);
  at(start+Leap.duration*1000+50); assert.equal(splash,true);
  at(start-10); assert.equal(splash,null);
  const pick = at(2793);
  select('sequence-skim'); assert.ok(at(2793).neckExtend > pick.neckExtend);
  select('sequence-dive'); assert.ok(at(2793).wingLift > pick.wingLift);
  const shake = at(3670);
  assert.equal(shake.prey.kind,'loach');
  assert.ok(Math.abs(shake.headDX)>5);
  const first = at(4080).prey.progress, second = at(4400).prey.progress;
  assert.ok(first>0 && first<.45 && second>.45 && second<1);
  const satisfied = at(4750);
  assert.ok(satisfied.eyeBlink>.99 && satisfied.prey.progress===1);
  assert.equal(at(4080).prey.progress,first);
});

test('互动回放可倒拖，靠近歪头、抚摸闭眼、快晃张翼，点击与挠下巴分开', () => {
  const {browser,select,seek} = preview();
  const art = browser.NH.HeronArt;
  let frame;
  art.drawFrontBack = (ctx,x,y,size,p) => { frame=p; };
  const at = (ms,total=4000) => { seek(ms,total); return frame; };
  select('sequence-pointer');
  const tilt=at(1400).headTilt;
  assert.ok(tilt>.3 && at(2380).eyeBlink>.9 && at(3310).wingLift>.6);
  assert.equal(at(1400).headTilt,tilt);
  let prev=at(0);
  for(let i=1;i<=240;i++) {
    const p=at(i*1000/60);
    assert.ok(Math.abs(p.headTilt-prev.headTilt)<.09 && Math.abs(p.wingLift-prev.wingLift)<.19);
    prev=p;
  }
  select('petted'); assert.ok(at(310,1250).neckLift<0);
  select('chin');
  assert.ok(at(1550,2200).neckLift>.4 && at(1550,2200).eyeBlink>.9);
  assert.equal(at(2200,2200).neckLift,0);
});

test('窗口缩放换向、切窗回望、失去支撑到落脚，跟窗逐帧过渡', () => {
  const {browser,select,seek}=preview();
  let frame;
  browser.NH.HeronArt.draw=(ctx,x,y,size,dir,p)=>{frame={p,x,y,dir};};
  const at=ms=>{seek(ms,4000);return frame;};
  select('sequence-window');
  assert.ok(at(600).p.headTilt>.28 && at(1260).p.headTilt<-.28);
  assert.ok(at(1840).p.lookX<-.9);
  assert.ok(at(2710).p.wingOut>.6 && at(2710).y>at(2500).y);
  assert.ok(at(2990).p.crouch>.28 && at(3500).p.crouch===0);
  select('sequence-follow');
  let prev=at(0);
  for(let i=1;i<=240;i++) {
    const f=at(i*1000/60);
    assert.equal(f.dir,1);
    for (const k of ['stride','wingOut','legTrail','fly','crouch','squashX','squashY']) {
      assert.ok(Math.abs(f.p[k]-prev.p[k]) < (k.startsWith('squash') ? .02 : .18),k);
    }
    prev=f;
  }
});

test('工坊同步喷射、撞屏、滴落，循环不重发，倒拖及关闭同步时无声',()=>{
  const {nodes,browser,tick,select,seek,sounds}=preview();
  browser.Path2D=class {};
  assert.equal(nodes.soundSync.checked,false);
  nodes.soundSync.checked=true;
  select('poopImpact');
  const run=(a,b)=>{for(let t=a;t<=b;t+=40)tick(t)};
  run(10,1250);assert.deepEqual(sounds,[]);
  run(1290,6130);assert.deepEqual(sounds,['spray','splat','drip']);
  run(6170,7690);assert.deepEqual(sounds.slice(3),['spray','splat']);
  sounds.length=0;
  seek(3650,6100);seek(1100,6100);tick(8000);assert.deepEqual(sounds,[]);
  nodes['sk-play'].onclick();run(8040,8640);
  assert.deepEqual(sounds,['spray','splat']);
  nodes.soundSync.checked=false;nodes.soundSync.onchange();
  select('call');run(8700,11000);assert.deepEqual(sounds,['spray','splat']);
  nodes.listen.onclick();assert.equal(sounds.at(-1),'kwak');
});

test('工坊睡眠、攀边、飞行喷射和两次吞咽按时间轴配音',()=>{
  const {tick,select,sounds,browser,nodes}=preview();
  nodes.soundSync.checked=true;
  browser.Path2D=class {};
  const sample=(key,dur)=>{
    sounds.length=0;select(key);
    for(let t=1;t<dur;t+=40)tick(t);
    return sounds.slice();
  };
  assert.deepEqual(sample('sleep',2200),['rustleOne','snore']);
  assert.deepEqual(sample('climb',1300),['grip','grip','grip']);
  assert.deepEqual(sample('sequence-dive',4700),['ripple','splash','rustleOne','gulp','gulp']);
  const fly=sample('poopFly',3990);
  assert.ok(fly.filter(s=>s==='flapOne').length>2);
  assert.deepEqual(fly.filter(s=>s!=='flapOne'),['spray','plop','land']);
});
