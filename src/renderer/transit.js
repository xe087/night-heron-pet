// 统一用脚底作为轨迹锚点。每组洗牌独立持久化，在两轮交界也避开上次的动作。
(function(root,factory){
  if(typeof module==='object') module.exports=factory(require('./heron-art'));
  else root.NH.Transit=factory(root.NH.HeronArt);
})(globalThis,function(A){
  const kinds=['glide','hover','bounce','peek','dive','soar'];
  const clamp=x=>Math.min(1,Math.max(0,x));
  function smooth(x,a=0,b=1){const u=clamp((x-a)/(b-a));return u*u*(3-2*u)}
  const pulse=(x,a,b,c)=>smooth(x,a,b)-smooth(x,b,c);
  function pick(out,storage){
    const key=out?'nh_exit_bag_1':'nh_enter_bag_1';
    let bag=[],last;
    try{
      const saved=JSON.parse(storage.getItem(key));
      last=saved.last;bag=[...new Set(saved.bag.filter(k=>kinds.includes(k)&&k!==last))];
    }catch{}
    const refill=!bag.length;
    if(refill)bag=kinds.filter(k=>k!==last);
    const kind=bag.splice(Math.floor(Math.random()*bag.length),1)[0];
    if(refill && last && kinds.includes(last))bag.push(last);
    try{storage.setItem(key,JSON.stringify({last:kind,bag}))}catch{}
    return kind;
  }
  function plan(kind,out,x,y,w,h,dir){
    const edge=out?dir:-dir;
    return {kind,out,x,y,w,h,dir,end:edge<0?-165:w+165,
      duration:({glide:2.07,hover:2.36,bounce:2.24,peek:2.28,dive:1.96,soar:2.13})[kind]};
  }
  function sample(r,t){
    const {kind,out,x,y,w,h,dir,end,duration}=r;
    const u=clamp(t/duration), k=out?u:1-u;
    const v=smooth(k,.13,1), lift=Math.max(0,Math.min(y-150,h*.49));
    let X=x,Y=y,p=A.basePose(),air=0;
    const wind=pulse(k,0,.105,.23);
    if(kind==='bounce'){
      // 三跳的抛物线在触地处留出蹬地时间。
      const cycle=clamp((k-.09)/.91)*3,i=Math.min(2,Math.floor(cycle)),a=cycle-i;
      const phase=clamp((a-.12)/.88),arc=4*phase*(1-phase);
      const push=pulse(a,0,.12,.32);
      X=x+(end-x)*(i+phase)/3;
      Y=y-arc*[64,113,85][i];
      p.wingLift=.8*arc;p.wingOut=.54*arc;p.legLift=.82*arc;
      p.crouch=.68*push;p.squashY=1-.12*push+.06*arc;p.squashX=1+.09*push;
      p.tilt=.12*arc;p.headTilt=-.18*arc;p.tailTilt=.28*arc;air=arc;
    }else if(kind==='peek'){
      // 边缘先探头再踏步；离开时留半拍回望。
      const edge=end<0?-14:w+14;
      const walk=smooth(k,.05,.63),peek=smooth(k,.83,1);
      X=x+(edge-x)*walk+(end-edge)*peek;
      const moving=smooth(k,.04,.16)-smooth(k,.52,.64)+peek;
      const distance=Math.abs(X-x);
      p=A.poseTarget('walk',t,{legPhase:(out?distance:-distance)*.078,moving:true,running:true});
      p.stride*=moving;p.bob*=moving;
      const pause=pulse(k,.54,.74,.87);
      p.neckExtend=.58*pause;p.headTilt=-.32*pause;p.lookX=out?-.96*pause:.86*pause;
      p.neckLift=.22*pause;p.eyeBlink=pulse(k,.68,.71,.74);
      if(out)X-=dir*64*pause;
      p=A.lerpPose(A.basePose(),p,smooth(k,0,.12));
    }else if(kind==='dive'){
      // 从屏幕下方探出，扑翅越过落点；离开前点头挥翅。
      const jump=clamp((k-.37)/.63),arc=4*jump*(1-jump);
      const salute=pulse(k,.02,.2,.38);
      X=x+(out?dir:-dir)*Math.min(135,w*.11)*jump;
      Y=y+(h+192-y)*jump*jump*jump-arc*139;
      p.nearLift=salute*(.77+.23*Math.sin(30*t));p.wingOut=.44*salute+.66*arc;
      p.wingLift=.36*salute+.91*arc;p.headTilt=.42*salute-.24*arc;
      p.eyeBlink=salute;p.crouch=.66*pulse(k,.25,.36,.48);
      p.legLift=.88*arc;p.tailTilt=.45*arc;air=arc;
    }else{
      const progress=clamp((k-.12)/.88);
      air=smooth(k,.12,.26);
      if(kind==='glide'){
        X=x+(end-x)*progress**1.25;
        Y=y-lift*(1-(1-progress)**2);
      }else if(kind==='hover'){
        const depart=smooth(k,.53,1);
        X=x+(end-x)*depart+dir*24*Math.sin(9*k)*air*(1-depart);
        Y=y-lift*(.59*smooth(k,.12,.42)+.29*depart)+air*9*Math.sin(13*k);
      }else{
        X=x+(end<0?-1:1)*Math.min(205,w*.16)*Math.sin(progress*Math.PI*.86);
        Y=y-(y+170)*progress**1.44;
      }
      p=A.poseTarget('fly',t,{hover:true,slope:out?-1:1});
      p.wingFlap=2*Math.PI*(kind==='hover'?3.7*t:2.95*t+.14*Math.sin(5*t));
      const glide=kind==='glide'?smooth(k,.32,.61):0;
      p.beatPower=1-.94*glide;p.legTrail=.81*smooth(k,.18,.54)*(kind==='hover'?.25:1);
      p.tilt=(out?-1:1)*(kind==='soar'?.45:.23)*(1-glide);
      p.neckExtend=.24+.23*glide;p.headTilt=-.52*p.tilt;
      p=A.lerpPose(A.basePose(),p,air);
      p.crouch+=.69*wind;p.squashY-=.09*wind;p.tailTilt+=.32*wind;
    }
    return {x:X,y:Y,p,air,done:u>=1};
  }
  return {kinds,pick,plan,sample};
});
