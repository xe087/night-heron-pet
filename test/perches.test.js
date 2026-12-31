const test = require('node:test');
const assert = require('node:assert/strict');
const { createTracker } = require('../src/perches.cjs');
const display = { bounds: { x: -100, y: 10, width: 1000 }, workArea: { y: 30, height: 700 } };
const box = { id: 7, pid: 44, layer: 0, x: 0, y: 200, w: 600, h: 400 };
const edge = { x1: 10, x2: 590, y: 300 };
const popup = { ...box, id: 8, layer: 3, x: 200, y: 280, w: 60, h: 40 };
const snapshot = { boxes: [box], edges: [edge], status: 'ok' };

test('popup occlusion, display offsets and thin rules', () => {
  const track = createTracker();
  const [top, bottom, left, right, extra] = track({ ...snapshot, boxes: [popup, box], edges: [edge, {...edge,y:302}] }, display);
  assert.equal(top.source, 'top');
  assert.deepEqual([bottom.source, bottom.y], ['bottom', 590]);
  assert.deepEqual([top.x1,top.x2,top.y], [100,700,190]);
  assert.deepEqual([left.x1,left.x2,left.y,right.x1,right.x2], [110,300,290,360,690]);
  assert.equal(left.lineId, right.lineId);
  assert.notEqual(left.id, right.id);
  assert.equal(extra, undefined);
});

test('window movement and edge jitter preserve identity, cache follows occlusion', () => {
  const track = createTracker();
  const [, , line] = track(snapshot, display);
  const moved = { ...box, x: 20, y: 230 };
  const [, , cached] = track({ boxes: [moved], status: 'tops' }, display);
  assert.deepEqual(cached, { ...line, x1: 130, x2: 710, y: 320 });
  const [, , fresh] = track({ ...snapshot, boxes: [moved], edges: [{ x1: 30, x2: 610, y: 331 }] }, display);
  assert.equal(fresh.id, line.id);
  assert.deepEqual(track({ boxes: [{ ...moved, layer: 1 }, moved], status: 'tops' }, display), []);
});

test('permission loss clears internal lines and retains visible top', () => {
  const track = createTracker();
  const [top, bottom] = track(snapshot, display);
  for (const status of ['denied', 'tops', 'off', 'unsupported', 'unavailable']) {
    assert.deepEqual(track({ ...snapshot, status }, display), [top, bottom]);
  }
});

test('rejects short, outside and no-headroom segments', () => {
  const track = createTracker();
  const edges = [{...edge,x2:105}, {...edge,y:650}, {...edge,y:95}];
  assert.deepEqual(track({ ...snapshot, boxes: [{...box,y:10}], edges }, display).map(p => p.source), ['bottom']);
});

test('wall contacts stay separate and follow fractional moves, resizing and occlusion', () => {
  const perch = require('../src/core/perch.js');
  const track = createTracker();
  const [, bottom] = track(snapshot, display);
  const [left, right] = track.walls;
  assert.deepEqual([left.anchor, left.facing, right.anchor, right.facing],
    [{x:100,y:390}, 1, {x:700,y:390}, -1]);
  assert.equal(perch.crossing(track.walls, 100, 0, 800), null);
  const moved = {...box, x: -120.5, y: 180.5, w: 620, h: 420};
  const platforms = track({boxes:[moved], status:'moving'}, display);
  assert.deepEqual(perch.contact(perch.resolve(platforms, bottom, 300)), {x:299.75,y:590.5});
  assert.deepEqual(track.walls.map(s => s.id), [right.id]);
  assert.deepEqual(perch.contact(track.walls[0]), {x:599.5,y:380.5});
  track({boxes:[{...popup,x:480}, moved], status:'tops'}, display);
  assert.deepEqual(track.walls.map(s => [s.y1,s.y2]), [[170.5,270],[310,590.5]]);
  assert.equal(track.walls[1].id, right.id);
  assert.equal(perch.resolve(track.walls, right, 290), null);
});

test('bottom flush with work area and low rules in separate columns accept gentle drops', () => {
  const perch = require('../src/core/perch.js');
  const lines = createTracker()({ ...snapshot, boxes: [{...box,h:530}],
    edges: [{x1:10,x2:230,y:710},{x1:300,x2:550,y:712}] },display);
  const bottom = lines.find(s => s.source === 'bottom');
  assert.equal(bottom.y,720);
  assert.equal(perch.nearby(lines,200,719,30),bottom);
  assert.equal(perch.nearby(lines,200,680,30).y,700);
  assert.equal(perch.nearby(lines,500,702,30).y,702);
  assert.equal(perch.nearby(lines,500,702,500),null);
  assert.equal(perch.crossing([...lines,{x1:0,x2:900,y:720}],200,715,725),bottom);
});

test('dense document separators keep visible rows near the bottom',()=>{
  const edges=Array.from({length:75},(_,i)=>({...edge,y:210+i*5}));
  const result=createTracker()({...snapshot,edges},display);
  assert.ok(result.some(s=>s.source==='line' && s.y===570));
});

test('canvas below menu bar aligns window rules, walls and Dock in screen coordinates',()=>{
  const { overlayDisplay }=require('../src/perches.cjs');
  const bounds={x:0,y:0,width:1920,height:1080};
  for(const y of [0,24,31,38]){
    const d=overlayDisplay({bounds,workArea:{x:0,y:31,width:1920,height:967}},{...bounds,y});
    const track=createTracker();
    const [top,bottom,rule]=track({...snapshot,boxes:[{...box,h:798}]},d);
    assert.deepEqual([top.y+y,bottom.y+y,rule.y+y,track.walls[0].y1+y,d.bottom+y],[200,998,300,200,998]);
  }
});
