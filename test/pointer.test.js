const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../src/renderer/renderer.js'),'utf8');
const code=src.slice(src.indexOf('  function interactiveAt'),src.indexOf('  let snoreAt'));
function pointer(){
  const env={mode:'ground',cursor:{x:5,y:10,seen:true},pondHidden:true,poops:[],
    hitTest:x=>x===42,canvas:{style:{}},lastIgnore:null,renewedAt:0,dragging:false,
    pondDrag:null,performance:{now:()=>env.now},now:0,shell:{setIgnore:x=>env.events.push(x)},events:[]};
  vm.runInNewContext(code,env);
  return env;
}
test('爬边、跟窗、下落和悬空时空白位置始终穿透',()=>{
  for (const mode of ['ground','wall','fall','hover','held']){
    const p=pointer();p.mode=mode;p.updateHover();assert.deepEqual(p.events,[true]);
  }
});
test('命中后续期、移开释放，拖动期间保留鼠标',()=>{
  const p=pointer();p.cursor.x=42;p.updateHover();p.now=110;p.updateHover();
  p.cursor.x=8;p.dragging=true;p.updateHover();p.dragging=false;p.updateHover();
  p.pondDrag={};p.updateHover();p.pondDrag=null;p.updateHover();
  assert.deepEqual(p.events,[false,false,true,false,true]);
});
