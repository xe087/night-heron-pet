// 屏幕逻辑点，时间为秒。退出先滑翔到地面，再加速跑过屏幕边界。
(function(root){
  const clamp=x=>Math.max(0,Math.min(1,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  function route(x,y,width,floor,from) {
    const dir=Math.abs(x-width/2)<60 && from ? from : x<width/2?-1:1;
    const end=dir<0?-128:width+128;
    const distance=Math.abs(end-x);
    const descent=floor-y>8 ? Math.min(.82,.25+(floor-y)/1350) : 0;
    const run=Math.min(1.8,.46+distance/980);
    return {x,y,dir,from,floor,distance,descent,run,total:.23+descent+run};
  }
  function sample(r,time){
    const t=Math.max(0,time-.23);
    const air=r.descent ? clamp(t/r.descent) : 1;
    const u=clamp((t-r.descent)/r.run);
    const glide=r.descent ? Math.min(120,.22*r.distance) : 0;
    const runDistance=(r.distance-glide)*u*u*(1.6-.6*u);
    const distance=glide*ease(air)+runDistance;
    return {x:r.x+r.dir*distance,y:r.y+(r.floor-r.y)*ease(air),
      turn:clamp(time/.23),air,runDistance,run:u,done:time>=r.total};
  }
  function refuge(x,width,pointerX){
    const dir=pointerX<x?1:-1;
    const room=dir>0?width-x:x;
    const step=Math.min(310,width*.32)*(room<165?-dir:dir);
    return Math.max(58,Math.min(width-58,x+step));
  }
  function discontinuous(before,after,dx,dy,dt){
    const free=m=>m==='ground'||m==='hover';
    return free(before)&&free(after)&&Math.hypot(dx,dy)>Math.max(58,dt*2350);
  }
  const api={route,sample,refuge,discontinuous};
  if(typeof module==='object')module.exports=api;
  else root.NH.Escape=api;
})(globalThis);
