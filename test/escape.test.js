const {test}=require('node:test');
const assert=require('node:assert/strict');
const {route,sample,refuge}=require('../src/core/escape');
test('departure starts in place, lands before running and clears either edge',()=>{
  for(const [x,y] of [[45,180],[800,967],[1830,530],[350,967],[950,390]]){
    const r=route(x,y,1920,967,1);
    assert.equal(sample(r,0).x,x);
    assert.equal(sample(r,0).y,y);
    let previous=sample(r,0);
    for(let i=1;i<=180;i++){
      const q=sample(r,r.total*i/180);
      assert.ok((q.x-previous.x)*r.dir>=-1e-7);
      assert.ok(Math.hypot(q.x-previous.x,q.y-previous.y)<32);
      if(q.runDistance>0)assert.ok(Math.abs(q.y-967)<.001);
      previous=q;
    }
    assert.ok(previous.x<=-127 || previous.x>=2047);
    assert.ok(sample(r,r.total+.001).done && r.total<3);
  }
});
test('escape moves away from cursor unless blocked by screen edge',()=>{
  assert.ok(refuge(800,1920,900)<800);
  assert.ok(refuge(800,1920,700)>800);
  assert.ok(refuge(45,1920,75)>150);
  assert.ok(refuge(1900,1920,1880)<1800);
});
test('sudden support jumps trigger escape without overriding grabs or throws',()=>{
  const {discontinuous}=require('../src/core/escape');
  assert.ok(discontinuous('ground','hover',0,93,.016));
  assert.ok(!discontinuous('hover','ground',8,2,.016));
  for(const m of ['held','fall','wall'])assert.ok(!discontinuous(m,'ground',230,410,.016));
});
