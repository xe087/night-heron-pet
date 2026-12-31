// 夜鹭矢量绘制（参考「小鸟i小鸟i」画风：粗黑描边 + 扁平填色 + 圆滚滚无脖子的团子身形）
// 纯 Canvas 2D 路径绘制，无贴图、无第三方库 —— 占内存极小，任意尺寸都清晰。
// 坐标：以脚底地面为原点，面向右。pose 见 poseTarget()。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../core/util.js'),require('./mimic.js'));
  else { root.NH = root.NH || {}; root.NH.HeronArt = factory(root.NH.Util,root.NH.Mimic); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (U,Mimic) {
  'use strict';

  const TAU = Math.PI * 2;
  const OUTLINE_W = 13;     // 设计单位（绘制时随 scale 缩放）
  const STAND_H = 118;      // 站立时：脚底到身体中心的距离
  const BODY = { rx: 63, ry: 67 };
  const HEAD = { rx: 46, ry: 42 };

  function basePose() {
    return {
      plumeA:0, plumeB:0, neckX:0, neckY:0, nearLift:0, farLift:0, nearOut:0, farOut:0, footAX:0, footAY:0, footBX:0, footBY:0,
      bob: 0, tilt: 0, squashX: 1, squashY: 1,
      headDX: 0, headDY: 0, headTilt: 0, neckExtend: 0, neckBend: 0,
      eyeBlink: 0, lookX: 0.35, eyeScale: 1,
      beakOpen: 0, wingLift: 0, wingOut: 0,
      crouch: 0, legPhase: 0, stride: 0, legLift: 0, legSwing: 0, dangle: 0,
      tailTilt: 0, sleep: 0, hop: 0, breath: 0, bodyDX: 0,
      fly: 0, wingFlap: 0, alert: 0, display: 0, prey: null, neckLift: 0, fierce: 0, jitter: 0, crestSway: 0, crestAdd: 0, kick: 0, faceSquash: 1,
      beatPower: 1, legTrail: 0, bank: 0, yaw: 0,
    };
  }

  function ramp(x, a, b) {
    const u = clamp01((x-a)/(b-a));
    return u*u*(3-2*u);
  }

  // 分别采样视线、躯干和肩翼；正/背面经过中轴时保持胸腔宽度。
  function turnPose(k, from, to) {
    const head = U.lerp(from, to, ramp(k, 0, .76));
    const body = U.lerp(from, to, ramp(k, .14, .92));
    const wing = U.lerp(from, to, ramp(k, .24, 1));
    const prep = ramp(k, 0, .14)*(1-ramp(k, .14, .4));
    const shift = (to-from)*(.5*Math.sin(Math.PI*k)**2 - .23*prep);
    return { head, body, wing, prep, shift, profile: ramp(Math.abs(body), .35, .72) };
  }

  // 桌宠与工坊使用同一组转身。0 表示正面或背面，正负号表示左右侧。
  function turnKey(from,to,back,air) {
    return 'turn-' + (air && from && to ? 'air' : back ? 'back' : 'front') + '-' + (from+1) + (to+1);
  }
  const turns = {};
  for (const dir of [-1,1]) {
    const start = dir < 0 ? '左' : '右', end = dir < 0 ? '右' : '左';
    for (const [from,to,back,air,label] of [
      [dir,-dir,false,false,start+' → 正面 → '+end],
      [dir,-dir,true,false,start+' → 背面 → '+end],
      [dir,-dir,false,true,'空中掉头 · '+start+'转'+end],
      [dir,0,false,false,start+'侧 → 正面'], [0,dir,false,false,'正面 → '+start+'侧'],
      [dir,0,true,false,start+'侧 → 背面'], [0,dir,true,false,'背面 → '+start+'侧']
    ]) {
      const key = turnKey(from,to,back,air);
      turns[key] = {key,from,to,back,air,label,dur:air?380:from && to?520:350};
    }
  }
  function turnDuration(key) {
    const d = globalThis.NH_TWEAKS?.[key]?.dur;
    return Number.isFinite(d) ? U.clamp(d,150,9000) : turns[key]?.dur || 350;
  }
  function drawTurn(ctx,x,y,size,curPose,pal,turn,k) {
    const side = (dir,p) => draw(ctx,x,y,size,dir,p,pal);
    const center = (back,p) => drawFrontBack(ctx,x,y,size,p,pal,back);
    const { head, body, wing, prep, shift } = turnPose(k,turn.from,turn.to);
    const p = { ...curPose };
    const gain = U.clamp(globalThis.NH_TWEAKS?.__motion?.[turn.key] ?? 1,0,1.5);
    p.crouch += .21*prep*(1-p.fly)*gain;
    p.squashY *= 1-.046*prep+.025*Math.abs(shift);
    p.squashX *= 1+.046*prep-.09*Math.abs(shift);
    p.wingLift += .31*Math.abs(body-wing)*gain;
    p.bank = (body-wing)*(.12+.36*p.fly);
    p.tailTilt += .2*(body-wing);
    applyKeyframes(turn.key,k,p);
    // 每帧只画一个轮廓。正背视角沿转轴偏移脸部和翼根。
    const dir = Math.sign(body);
    if (Math.abs(body) < .66) {
      center(turn.back, {...p, turnYaw:body/.66, turnGaze:U.clamp((body*.75+head*.25)/.72,-1,1),
        bodyDX:p.bodyDX+6*shift, headDX:p.headDX+54*head,
        tilt:p.tilt+.14*shift, lookX:U.lerp(p.lookX,head,Math.abs(shift))});
    } else {
      side(dir, {...p, yaw:1-Math.abs(head), bodyDX:p.bodyDX+6*shift*dir,
        headDX:p.headDX-34*(1-head*dir), tilt:p.tilt+.09*shift*dir,
        lookX:U.lerp(p.lookX,head*dir,Math.abs(shift))});
    }
  }

  function flightPose(p, t, dur, info) {
    const hover = info.hover, k = clamp01(t/dur);
    const launch = hover ? 0 : 1-ramp(k,.12,.32);
    const alarm = info.startled ? launch : 0;
    const flare = hover ? clamp01(info.landing || 0) : ramp(k,.73,.92);
    const air = hover ? 1-.8*flare : ramp(k,.01,.13)*(1-ramp(k,.91,1));
    const slope = U.clamp(info.slope ?? -Math.cos(Math.PI*k),-1,1);
    const dive = hover ? 0 : Math.max(0,slope)*(1-flare);
    const climb = hover ? 0 : Math.max(0,-slope);
    const glide = hover ? 0 : ramp(k,.28,.46)*(1-ramp(k,.63,.81))*(1-.65*climb);
    // 相位取频率曲线的积分，变速不重置拍点，时间轴倒拖也可复现。
    const integral = (a,b) => {
      const u = clamp01((k-a)/(b-a));
      return (b-a)*u**3*(1-.5*u) + Math.max(0,k-b);
    };
    const burst = info.startled ? 4.9 : 4.1;
    const cycles = hover ? t*3.85 : t*burst - dur*((burst-1.2)*integral(.18,.46)-2.3*integral(.63,.84));
    p.wingFlap = TAU*cycles;
    p.beatPower = hover ? .93 : (1-.94*glide)*(1-.42*dive)+.13*alarm;
    p.fly = air;
    p.legTrail = air*(hover ? .12 : ramp(k,.06,.26)*(1-ramp(k,.72,.94)));
    p.wingOut = air*.84;
    p.tilt = air*(hover ? -.08 : -.22*climb+.36*dive-.24*flare-.09*alarm);
    p.neckExtend = air*(.16+.22*dive+.12*glide);
    p.neckLift = air*(-.34+.28*flare+.18*alarm);
    p.squashX = 1+air*(hover ? .03 : .11+.05*dive);
    p.squashY = 1-air*(hover ? .09 : .21+.05*dive-.12*flare);
    p.bob = air*(3.6*p.beatPower*Math.sin(p.wingFlap-1.1)+1.8*Math.sin(t*5));
    p.headDY = air*(8-6*flare); p.headTilt = -.48*p.tilt;
    p.eyeScale += .18*alarm*air; p.beakOpen = .25*alarm*air;
    p.lookX += .5*air; p.tailTilt = air*(.1+.3*flare-.2*dive);
  }

  // 每个行为对应一组「关键姿势参数」，渲染层再做平滑过渡
  // 模型设置、动作和播放位置互相独立。两个窗口使用同一采样器。
  function clipPose(key, progress) {
    const data = globalThis.NH_TWEAKS;
    const clip = data?.__clips?.[key];
    const durationMs = data?.[key]?.dur || 2000;
    const tMs = clamp01(progress)*durationMs;
    const p = clip?.source ? poseTarget(clip.source,tMs/1000,{durationMs,tMs,raw:true,clipKey:key}) : basePose();
    applyKeyframes(key,progress,p);
    p.crestSway = p.crestAdd - p.neckExtend*.6 + p.tilt*.8 - p.headDY*.02;
    return p;
  }
  function model() {
    const m = globalThis.NH_TWEAKS?.__model || {};
    const bounded = (v,n) => Number.isFinite(v) ? U.clamp(v,-n,n) : 0;
    return {neck:bounded(m.neck,9), chest:bounded(m.chest,14), belly:bounded(m.belly,12),
      crown:bounded(m.crown,9), plume:bounded(m.plume,12)};
  }
  function poseTarget(anim, t, info) {
    t = Math.max(0, t);                         // rAF 时间戳可能比刚创建的 animStart 早几毫秒
    const p = basePose();
    const s = Math.sin, frac = (x) => x - Math.floor(x);
    info = info || {};
    const dur = (info.durationMs || (anim==='hunt-strike'?480:2000)) / 1000;
    const prog = U.clamp((info.tMs || 0) / (info.durationMs || 2000), 0, 1);

    switch (anim) {
      case 'oneFoot': {
        const shift=ramp(prog,0,.15)-ramp(prog,.87,1);
        const foot=ramp(prog,.1,.24)-ramp(prog,.77,.91);
        const nap=ramp(prog,.2,.35)-ramp(prog,.69,.79);
        const nod=nap*(.5-.5*Math.cos(t*3.4));
        p.bodyDX=14*shift; p.footAY=69*foot; p.footAX=14*foot;
        p.crouch=.32*shift; p.bob=1.8*nap*s(t*2.7);
        p.headTilt=.16*nap+.21*nod; p.headDY=9*nap+6*nod;
        p.eyeBlink=nap; p.tailTilt=.14*shift; p.wingLift=.04*foot;
        break;
      }
      case 'billTap': {
        const beat=Math.sin(Math.PI*3*ramp(prog,.08,.92))**2;
        p.beakOpen=.58*beat; p.headTilt=-.14*beat;
        p.neckLift=.09*beat; p.tailTilt=.06*beat;
        p.crestAdd=.4*beat;
        break;
      }
      case 'billWipe': {
        const down=ramp(prog,.03,.29)-ramp(prog,.72,.98);
        const wipe=ramp(prog,.29,.42)-ramp(prog,.42,.52)+ramp(prog,.52,.67)-ramp(prog,.67,.76);
        for(const [key,value] of Object.entries(contactPose())) p[key]+=(value-p[key])*down;
        p.fierce=0; p.eyeBlink=.82*wipe;
        p.headDX=-38*wipe; p.bodyDX=-7*wipe;
        p.headDY+=38*wipe*Math.tan(p.tilt);
        p.tailTilt+=.1*wipe;
        break;
      }
      case 'idle':
        p.bob = s(t * 2.1) * 2.2;
        p.squashY = 1 + s(t * 2.1) * 0.016;
        p.tilt = s(t * 0.8) * 0.02;
        p.lookX = 0.35 + s(t * 0.65) * 0.4;
        p.headDY = s(t * 2.1 - 0.4) * 1.7;            // 头比身体慢半拍（重叠动作）
        p.tailTilt = -0.06 * s(t * 2.1 - 0.8);        // 尾再慢一点
        break;
      case 'look':
        p.neckExtend = 0.16; p.neckLift = 0.26;
        p.lookX = Math.sin(t * 1.9) * 0.9;
        p.headTilt = s(t * 2.6) * 0.1;
        p.bob = s(t * 2.1) * 1.2;
        break;
      case 'preen': {
        // 分区域理羽（翅下 / 胸腹 / 背尾 三处轮换，每 1.1 s 一处）：到位 → 6 次/秒细碎啄梳 → 松回
        const zt = t % 1.1, zone = ((Math.floor(t / 1.1) % 3) + 3) % 3;
        const inK = U.ease.inOut(U.clamp(zt / 0.28, 0, 1));
        const nib = zt > 0.28 && zt < 0.9 ? Math.sin(((zt - 0.28) / 0.62) * Math.PI * 6) : 0;
        const lift = U.ease.inOut(U.clamp((zt - 0.9) / 0.2, 0, 1));
        const z = [
          { dx: -26, dy: 19, tilt: 0.66, lift: 0.3, wing: 0.28, look: -0.8 },
          { dx: 3, dy: 25, tilt: 0.94, lift: -0.1, wing: 0.05, look: 0.1 },
          { dx: -20, dy: 6, tilt: 0.38, lift: -0.25, wing: 0.08, look: -0.6 },
        ][zone];
        // 换区前收回喙，肩翼比头晚一点合拢。
        const w = inK * (1 - lift);
        p.bodyDX = z.dx * .18 * w;
        p.tailTilt = .18 * w - .06 * nib;
        p.wingOut = z.wing * (ramp(zt,.12,.4)-ramp(zt,.94,1.1));
        p.headDX = z.dx * w + nib * z.dx * 0.06;
        p.headDY = z.dy * w + 2.4 * nib;
        p.headTilt = z.tilt * w + 0.09 * nib;
        p.neckLift = z.lift * w;
        p.neckExtend = 0.06 + 0.04 * Math.max(0, nib);
        p.wingLift = 0.06 + z.wing * w;
        p.lookX = z.look * w;
        p.eyeBlink = 0.35 + 0.25 * w;
        p.beakOpen = 0.08 + 0.14 * Math.max(0, nib);
        p.bob = s(t * 2.1) * 1.2;
        break;
      }
      case 'stretch': {
        const k = s(Math.min(1, t / 0.5) * Math.PI);
        p.neckExtend = 0.3 * k; p.neckLift = 0.95 * k;
        p.squashY = 1 + 0.06 * k; p.squashX = 1 - 0.04 * k;
        p.wingLift = 0.4 * k + s(t * 8) * 0.08;
        p.beakOpen = 0.25 * k;
        p.eyeBlink = 0.35 * k;
        break;
      }
      case 'call': {
        const k = s(Math.min(1, t / 0.18) * Math.PI / 2) * (t > dur - 0.2 ? Math.max(0, (dur - t) / 0.2) : 1);
        p.neckExtend = 0.22 * k; p.neckLift = 0.42 * k;
        p.headTilt = -0.18 * k;
        p.tilt = -0.07 * k;
        p.squashY = 1 + 0.05 * k * s(t * 13);
        // 等侧身转正后再发声。喙根先打开，下喙稍慢地合拢。
        p.beakOpen = ramp(prog,.27,.415)-ramp(prog,.52,.73);
        p.wingLift = 0.12 * k;
        break;
      }
      case 'beg':
        // 饿了：伸长脖子盯着你，眼巴巴
        p.neckExtend = 0.24 + 0.06 * s(t * 2.4); p.neckLift = 0.6 + 0.06 * s(t * 2.4);
        p.headDY = -2 + s(t * 2.4) * 1.5;
        p.headTilt = -0.12 + s(t * 1.2) * 0.06;
        p.lookX = 0.55;
        p.beakOpen = 0.15 + 0.25 * Math.max(0, s(t * 2.9));
        p.eyeBlink = 0.1;
        p.bob = s(t * 2.4) * 1.2;
        break;
      case 'alert': {
        // 警觉：脖子一下伸直，僵住
        const k = Math.min(1, t / 0.12);
        p.alert = 1;
        p.neckExtend = 0.14 * k; p.neckLift = 0.9 * k;
        p.squashY = 1 + 0.06 * k;
        p.squashX = 1 - 0.03 * k;
        p.eyeScale = 1.15;
        p.lookX = 0.8;
        p.headTilt = -0.08;
        p.tilt = -0.05 * k;
        p.beakOpen = 0.1;
        break;
      }
      case 'courtship': {
        // 求偶展示（参考视频「简单演示下夜鹭求偶流程」）：挺胸抬头 → 深鞠躬、喙尖叩地 → 起身，循环
        p.display = 1;
        const cyc = 1.9, ph = (t % cyc) / cyc;
        let bow;
        if (ph < 0.40) bow = 0;
        else if (ph < 0.56) bow = U.ease.inOut((ph - 0.40) / 0.16);
        else if (ph < 0.80) bow = 1;
        else bow = 1 - U.ease.inOut((ph - 0.80) / 0.20);
        p.neckLift = 0.95 - 1.05 * bow;           // 鞠躬时脖子压到最低
        p.neckExtend = 0.26 + 0.12 * bow;
        p.tilt = -0.04 + 0.64 * bow;              // 整个身体前倾叩首
        p.crouch = 0.06 + 0.2 * bow;
        p.headDY = -6 + 28 * bow;
        p.headTilt = 0.12 + 0.46 * bow;           // 喙朝下叩地
        p.squashY = 1.04 - 0.07 * bow;
        p.wingLift = 0.2 * (1 - bow);
        p.legPhase = bow > 0.55 ? Math.max(0, s(t * TAU * 0.7)) * 0.0 : 0; // 鞠躬到位时原地小碎步（用抖动表示）
        p.jitter = bow > 0.9 ? Math.sin(t * 46) * 0.8 : 0;
        p.lookX = 0.45;
        p.eyeScale = 1.06 - 0.1 * bow;
        break;
      }
      case 'wingReach': {
        const shift=ramp(prog,0,.22)-ramp(prog,.78,1);
        const reach=ramp(prog,.14,.46)-ramp(prog,.64,.88);
        p.bodyDX=10*shift; p.footAX=-46*reach; p.footAY=35*reach;
        p.nearLift=.58*reach; p.nearOut=.44*reach;
        p.tilt=.14*shift; p.neckExtend=.3*reach; p.tailTilt=-.18*reach;
        p.eyeBlink=.86*(ramp(prog,.39,.53)-ramp(prog,.6,.71));
        break;
      }
      case 'peerDown': {
        const lean=ramp(prog,.04,.38)-ramp(prog,.72,.98);
        const peek=ramp(prog,.44,.58)-ramp(prog,.64,.76);
        p.tilt=.33*lean; p.neckExtend=.72*lean+.14*peek;
        p.neckLift=-.37*lean-.09*peek; p.headTilt=.31*lean+.15*peek;
        p.crouch=.32*lean; p.tailTilt=-.21*lean; p.lookX-=.61*peek;
        break;
      }
      case 'skyWatch': {
        const up=ramp(prog,.02,.32)-ramp(prog,.76,.99);
        const follow=ramp(prog,.31,.54)-ramp(prog,.62,.79);
        p.neckLift=.44*up; p.neckExtend=.28*up-.21*follow;
        p.headTilt=-.52*up-.27*follow; p.tilt=-.08*up;
        p.lookX+=.53*up-1.43*follow; p.headDX=-15*follow;
        break;
      }
      case 'nodOff': {
        const shut=ramp(prog,.02,.23)-ramp(prog,.7,.77);
        const dip=.63*(ramp(prog,.12,.32)-ramp(prog,.32,.42))
          +ramp(prog,.43,.69)-ramp(prog,.7,.81);
        const wake=ramp(prog,.71,.81)-ramp(prog,.84,1);
        p.eyeBlink=shut; p.eyeScale+=.09*wake; p.headTilt=.45*dip-.08*wake;
        p.headDY=17*dip; p.crouch=.31*shut; p.neckLift=.18*wake;
        p.tilt=.07*dip; p.tailTilt=.11*shut;
        break;
      }
      case 'shoulderPreen': {
        const turn=ramp(prog,.03,.32)-ramp(prog,.72,.98);
        const comb=(ramp(prog,.31,.4)-ramp(prog,.4,.5))+(ramp(prog,.5,.6)-ramp(prog,.6,.71));
        p.sleep=.84*turn; p.headDX=-25*turn-8*comb; p.headDY=12*comb;
        p.neckLift=.32*turn-.12*comb; p.headTilt=.04*turn-.27*comb;
        p.eyeBlink=.85*comb; p.wingLift=.11*turn+.05*comb; p.tailTilt=-.12*comb;
        break;
      }
      case 'tilt': {
        // 歪头看：头慢慢歪向一边，停一会儿再歪回来
        const dir = Math.sin(t * 1.15 + 0.4) > 0 ? 1 : -1;
        p.headTilt = 0.3 * dir * Math.min(1, t / 0.28);
        p.neckLift = 0.12; p.lookX = 0.5 * dir;
        p.bob = s(t * 2.1) * 1.2;
        break;
      }
      case 'ruffle': {
        // 抖毛：缩颈蓬毛、全身高频一抖（参考 11_起风了 的炸毛 → 收回）
        const dur = (info.durationMs || 1200) / 1000;
        const k = Math.sin(Math.PI * U.clamp(t / dur, 0, 1));
        // 抖两阵，第二阵幅度减弱，尾羽最后才回稳。
        const burst = ramp(prog,0,.15)-ramp(prog,.3,.5)+.7*(ramp(prog,.49,.63)-ramp(prog,.73,.92));
        const sh = Math.sin(t * TAU * 7) * burst;
        p.tailTilt = .26 * Math.sin(t * TAU * 6 - .7) * k;
        p.squashX = 1 + 0.055 * k + .012 * sh; p.squashY = 1 - 0.06 * k + 0.012 * sh;
        p.tilt = sh * 0.05;
        p.wingLift = 0.5 * k; p.wingOut = 0.4 * k;
        p.headDY = 3 * k; p.headTilt = sh * 0.12;
        p.crestAdd = sh * 1.3;
        p.bob = 1.5 * k;
        break;
      }
      case 'peck': {
        // 原地低头啄两下
        const dur = (info.durationMs || 1300) / 1000;
        const cyc = dur / 2, ph = (t % cyc) / cyc;
        const down = Math.sin(Math.PI * ph);
        p.crouch = 0.16 + 0.25 * down;
        p.tilt = 0.1 + 0.34 * down;
        p.neckExtend = 0.25 + 0.3 * down; p.neckLift = -0.55 * down;
        p.headDY = 6 + 14 * down; p.headTilt = 0.2 + 0.35 * down;
        p.beakOpen = 0.15 * down; p.lookX = 0.9; p.fierce = 0.3;
        break;
      }
      case 'shift': {
        // 换脚 / 左右挪重心
        const dur = (info.durationMs || 1800) / 1000;
        const w = Math.sin(TAU * t / dur);
        p.bodyDX = w * 8; p.legLift = Math.abs(w)*0.8; p.tilt = w * 0.07;
        p.squashX = 1 + 0.03 * Math.abs(w); p.squashY = 1 - 0.02 * Math.abs(w);
        p.crouch = 0.08;
        p.bob = s(t * 2.1) * 1.0;
        p.headDY = s(t * 2.1 + 0.5) * 1.2; p.tailTilt = -w * 0.08;
        break;
      }
      case 'headShake': {
        // 甩头：12 Hz、三拍衰减（一次比一次小）
        const dur = (info.durationMs || 480) / 1000;
        const env = U.clamp(1 - t / dur, 0, 1);
        const sh = Math.sin(t * TAU * 12) * env;
        p.headDX = sh * 6; p.headTilt = sh * 0.26;
        p.headDY = 2; p.lookX = 0; p.neckExtend = 0.08;
        p.crestAdd = sh * 2.4;
        break;
      }
      case 'tailFlick': {
        // 翘尾：两次 160 ms 的快速上弹（间隔 140 ms）
        let up = 0;
        if (t < 0.16) up = Math.sin(Math.PI * t / 0.16);
        else if (t >= 0.3 && t < 0.46) up = Math.sin(Math.PI * (t - 0.3) / 0.16);
        p.tailTilt = 0.7 * up;
        p.tilt = -0.05 * up; p.bob = -1.5 * up;
        p.headDY = s(t * 2.1) * 1.0;
        break;
      }
      case 'yawn': {
        // 打哈欠：脖子前伸、张大嘴、眯眼
        const dur = (info.durationMs || 1500) / 1000;
        const k = Math.sin(Math.PI * U.clamp(t / dur, 0, 1));
        p.neckExtend = 0.25 * k; p.neckLift = 0.35 * k; p.headTilt = -0.25 * k;
        p.beakOpen = 0.95 * k; p.eyeBlink = 0.75 * k; p.squashY = 1 + 0.04 * k;
        p.headDY = -4 * k;
        break;
      }
      case 'climb':
        perchMotion(p,'wall',{carry:.16+.11*s(t*TAU/.96)});
        p.lookX=.45;
        p.headDY = -2+s(t*2.1)*1.4;
        break;
      case 'walk':
      case 'follow': {
        // 走路（参考 02_简单介绍下夜鹭的捕鱼方式）：身子压低拉长、脖子平伸前探、屁股翘起、小碎步
        const moving = !(info && info.moving === false);
        if (!moving) {
          // 停下来了：腿不踏步，姿态回一点直立
          p.legPhase = 0;
          p.bob = s(t * 2.1) * 1.2; p.tilt = 0.08; p.crouch = 0.12;
          p.neckExtend = 0.2; p.neckLift = -0.08; p.lookX = 0.7;
          p.squashX = 1.0; p.squashY = 1.0; p.headDY = s(t * 2.1) * 1.2; p.headTilt = -0.05; p.tailTilt = 0.1;
          break;
        }
        // 桌宠按真实位移迈步，预览按同一条速度曲线的积分采样，倒拖不跳步。
        p.legPhase = info.legPhase ?? (anim === 'walk' && !info.running ? pace(t,true) : t) * TAU * 2.9;
        p.stride = 1;
        const step = p.legPhase*2;
        p.bob = -1.8*Math.cos(step);
        p.tilt = 0.24 + s(step)*0.017; p.crouch = 0.45;
        p.squashX = 1.045; p.squashY = 0.95;
        p.neckExtend = 0.64 + 0.13*s(step-0.8); p.neckLift = -0.31;
        p.headDY = 3 + 2*p.bob; p.headTilt = -0.15;
        p.tailTilt = 0.34;
        if (anim === 'walk' && !info.running) {
          const pause = Math.max(0,1-pace(t));
          p.neckLift += .58*pause; p.headTilt -= .19*pause;
          p.tilt -= .16*pause; p.crouch -= .32*pause;
        }
        p.lookX = 0.9;
        break;
      }
      case 'hunt-watch': {
        // 原地盯梢：像雕像一样压低身体、脖子前伸、凶狠死盯水面，只有极轻微的呼吸
        // 最后 0.3 秒：蓄力回缩（预备动作）——头往后缩、身体再压低一点
        const remain = (info.durationMs || 4000) - (info.tMs || 0);
        const coil = U.clamp((300 - remain) / 300, 0, 1);
        const ce = U.ease.inQuad(coil);
        const recoil = info.recoil ? Math.max(0, 1 - (info.tMs || 0) / 450) : 0;   // 没抓到后缩回去的那一下
        p.crouch = 0.5 + ce * 0.18 + recoil * 0.08;
        p.tilt = 0.16 + ce * 0.1 + recoil * 0.1;
        p.neckExtend = 0.44 - ce * 0.3 - recoil * 0.25;
        p.neckLift = -0.16 + ce * 0.12;
        p.headDY = 2 + ce * 5 - recoil * 4;
        p.headTilt = 0.20 + ce * 0.08;
        p.bob = s(t * 1.3) * 0.55;
        p.squashY = 1 + ce * 0.04;
        p.lookX = 1; p.fierce = 1; p.eyeScale = 0.92;
        p.wingLift = 0.18 * ce;
        p.tailTilt = 0.1 + ce * 0.18;
        p.beakOpen = 0.06 * ce;
        break;
      }
      case 'hunt-strike': {
        // 先蓄势，再快速弹颈；夹住后停顿，衔接起鱼第一帧。
        const k = clamp01(t/dur);
        const e = U.ease.inOut(clamp01((k-0.29)/0.43));
        Object.assign(p,{crouch:0.68, tilt:0.26, neckExtend:0.14, neckLift:-0.04,
          headDY:7, headTilt:0.28, tailTilt:0.28, wingLift:0.18, lookX:1, fierce:1, eyeScale:0.92});
        for (const [key,v] of Object.entries(contactPose())) p[key] += (v-p[key])*e;
        p.beakOpen = 0.43 * Math.sin(Math.PI*clamp01((k-0.42)/0.31));
        p.wingLift += 0.26 * Math.sin(e*Math.PI);
        break;
      }
      case 'hunt-eat': {
        // 吃自己抓的鱼：抬头叼稳（过冲）→ 摆头掂鱼 → 仰头吞（喉咙鼓动）→ 回正抖一下
        const dur = (info.durationMs || 2300) / 1000;
        const k = U.clamp(t / dur, 0, 1);
        const seg = (a, b) => U.clamp((k - a) / (b - a), 0, 1);
        const up = U.ease.inOut(seg(0, 0.22));
        const over = Math.sin(Math.PI * seg(0.1, 0.34));
        const turn = Math.sin(Math.PI * seg(0.24, 0.52));
        const gk = seg(0.52, 0.82);
        const gulp = Math.sin(Math.PI * gk);
        const gulpPulse = gk > 0.15 && gk < 0.85 ? Math.sin(gk * Math.PI * 3) : 0;
        const settle = U.ease.out(seg(0.82, 1));
        const shake = Math.sin((k - 0.82) * 44) * settle * (1 - settle) * 1.2;
        p.crouch = 0.74 - 0.56 * up + 0.05 * gulp;
        p.tilt = 0.64 - 0.5 * up - 0.05 * gulp - 0.05 * over;
        p.neckExtend = 0.98 - 0.7 * up + 0.04 * turn;
        p.neckLift = -0.6 + 0.85 * up + 0.2 * gulp;
        p.headDY = 17 - 15 * up - 7 * gulp + 1.5 * gulpPulse;
        p.headTilt = 0.26 - 0.16 * up - 0.42 * gulp + 0.1 * turn + shake * 0.05;
        p.tailTilt = 0.6 - 0.55 * up;
        p.fierce = 0.45 * (1 - up);
        p.lookX = 0.8 - 0.5 * up;
        p.eyeBlink = 0.15 + 0.2 * up + 0.45 * gulp + 0.25 * settle;
        p.beakOpen = 0.06 + 0.3 * Math.abs(Math.sin(gk * Math.PI * 2)) * gulp;
        p.squashY = 1 + 0.03 * gulpPulse + 0.02 * over;
        p.squashX = 1 - 0.02 * gulpPulse;
        for (const [key,v] of Object.entries(contactPose())) p[key] = v + (p[key]-v)*up;
        p.headTilt -= 0.35*gulp;
        break;
      }
      case 'poop': {
        // 下蹲、翘尾巴、拉一坨
        const dur = (info.durationMs || 1100) / 1000;
        const k = U.clamp(t / dur, 0, 1);
        const squat = U.ease.inOut(U.clamp(k / 0.3, 0, 1)) * (k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1);
        p.crouch = 0.35 + 0.35 * squat;
        p.tilt = 0.12 + 0.14 * squat;
        p.tailTilt = 0.15 + 0.65 * squat;      // 翘起尾巴
        p.neckExtend = 0.15; p.neckLift = 0.1 * (1 - squat);
        p.headDY = 2 + 2 * squat;
        p.squashY = 1 - 0.04 * squat; p.squashX = 1 + 0.04 * squat;
        p.eyeBlink = 0.35 + 0.25 * squat;
        p.jitter = k > 0.45 && k < 0.75 ? Math.sin(t * 70) * 1.5 : 0;
        break;
      }
      case 'sleep':
      case 'wake': {
        // 落重、收脚、回头、枕肩。起身从当前入睡进度倒序解开。
        const wake = anim === 'wake';
        const start = info.restTime ?? 2;
        const u = wake ? Math.min(start,1.85)*(1-ramp(prog,0,.68)) : t;
        const settle = ramp(u,.08,.83), turn = ramp(u,.45,1.42);
        const nest = ramp(u,1.12,1.85), foot = ramp(u,.69,1.35);
        const breath = s((wake ? start+t : t)*TAU/4.8)*nest;
        const stretch = wake ? (ramp(prog,.5,.78)-ramp(prog,.78,1))*ramp(start,0,.7) : 0;
        p.sleep = turn;
        p.eyeBlink = ramp(u,.2,.64);
        p.crouch = .38*settle+.10*nest;
        p.bodyDX = 12*settle;
        p.footAY = 68*foot;
        p.footAX = 12*foot;
        p.tilt = -.035*settle;
        p.neckLift = .12*Math.sin(Math.PI*turn) + .21*stretch;
        p.neckExtend = .16*stretch;
        p.headDX = -24*turn;
        p.headDY = 14*nest-3*breath;
        p.headTilt = .16*settle-.30*turn-.09*nest;
        p.bob = 1.25*breath;
        p.squashY = 1+.009*breath;
        p.wingLift = .042*nest+.008*breath+.11*stretch;
        p.tailTilt = .18*settle-.02*breath;
        p.beakOpen = .29*stretch;
        break;
      }
      case 'petted': {
        if (info.chin) {
          const lift = ramp(prog,0,.22) - ramp(prog,.74,1);
          const rub = lift * Math.sin(10*t);
          p.neckLift = .46*lift; p.headTilt = -.48*lift;
          p.headDX = 16*rub; p.bodyDX = 4*lift*Math.sin(10*t-.7);
          p.eyeBlink = .96*lift; p.beakOpen = .14*lift;
          p.wingLift = .12*lift; p.crestAdd = -.5*rub;
          break;
        }
        // 被摸：像被手掌按住头顶，微微压扁、眯眼享受、呆毛被压平（参考 27_yeah baby）
        const press = ramp(t, 0, .19);
        const rel = prog > 0.75 ? (prog - 0.75) / 0.25 : 0;                // 抬手回弹
        const k = press * (1 - U.ease.inOut(rel));
        p.squashX = 1 + 0.09 * k; p.squashY = 1 - 0.12 * k;
        p.headDY = 7 * k;
        p.crouch = .28*(ramp(t,0,.11)-ramp(t,.11,.36));
        p.wingLift = .22*(ramp(t,.09,.28)-ramp(t,.28,.56));
        p.headDX = 1 * k;
        p.headTilt = -0.1 * k;
        p.eyeBlink = 0.8 * k;                 // 舒服地闭眼
        p.beakOpen = 0.0;
        p.lookX = 0.35;
        p.bob = 0;
        p.neckLift = -0.12 * k;
        break;
      }
      case 'play': {
        // 蹦跳：蓄力下蹲(0–14%) → 起跳腾空(14–86%，点得越多跳越高 34→52) → 落地挤压缓冲(86–100%)
        const period = 0.72, ph = frac(t / period);
        const taps = Math.min(6, (info && info.taps) || 0);
        const amp = 34 + 3 * taps;
        if (ph < 0.14) {
          const k = ph / 0.14;
          p.crouch = 0.3 * k;
          p.squashY = 1 - 0.1 * k; p.squashX = 1 + 0.07 * k;
          p.wingLift = 0.15 * k; p.tilt = 0.06 * k;
          p.beakOpen = 0.2 * k; p.lookX = 0.5;
        } else if (ph < 0.86) {
          const k = (ph - 0.14) / 0.72;
          const h = Math.sin(Math.PI * k);
          p.hop = -amp * h;
          p.legLift = 0.5 * h; p.legPhase = 0;
          p.crouch = 0.3 * (1 - Math.min(1, k / 0.15));       // 蹬直
          p.wingLift = 0.85 * Math.abs(Math.sin(Math.PI * t / 0.36));
          p.wingOut = 0.5 * Math.abs(Math.sin(Math.PI * t / 0.36));
          p.beakOpen = 0.45; p.eyeScale = 1.12;
          p.tilt = -0.08 * h; p.lookX = 0.6;
        } else {
          const k = (ph - 0.86) / 0.14;
          const sq = Math.sin(Math.PI * k);
          p.squashY = 1 - 0.12 * sq; p.squashX = 1 + 0.08 * sq;
          p.crouch = 0.18 * sq; p.wingLift = 0.25 * sq; p.beakOpen = 0.2;
          p.legPhase = 0; p.lookX = 0.5;
        }
        break;
      }
      case 'eat_fed': {
        // 吃你喂的：抬头张嘴接鱼（鱼从上方落进嘴里）→ 合嘴咬住一沉 → 掂正 → 仰头吞 → 回正抖一抖、满足闭眼
        const dur = (info.durationMs || 2100) / 1000;
        const k = U.clamp(t / dur, 0, 1);
        const seg = (a, b) => U.clamp((k - a) / (b - a), 0, 1);
        const catchUp = Math.sin(Math.PI * seg(0, 0.16));
        const clampK = Math.sin(Math.PI * seg(0.16, 0.3));
        const turn = Math.sin(Math.PI * seg(0.3, 0.56));
        const gk = seg(0.56, 0.84);
        const gulp = Math.sin(Math.PI * gk);
        const gulpPulse = gk > 0.15 && gk < 0.85 ? Math.sin(gk * Math.PI * 3) : 0;
        const settle = U.ease.out(seg(0.84, 1));
        const shake = Math.sin((k - 0.84) * 46) * settle * (1 - settle) * 1.4;
        p.headTilt = -0.26 * catchUp - 0.42 * gulp + 0.1 * turn - 0.05 + shake * 0.05;
        p.neckExtend = 0.16 + 0.1 * catchUp;
        p.neckLift = 0.16 + 0.2 * catchUp + 0.22 * gulp;
        p.headDY = -4 - 5 * catchUp - 5 * gulp + 3 * clampK;
        p.headDX = 2 * clampK;
        p.tilt = -0.03 * catchUp + 0.05 * clampK;
        p.crouch = 0.06 + 0.06 * clampK;
        p.beakOpen = 0.55 * (1 - seg(0.08, 0.19)) + 0.25 * Math.abs(Math.sin(gk * Math.PI * 2)) * gulp;
        p.lookX = 0.6 * (1 - gulp);
        p.eyeBlink = 0.12 + 0.5 * gulp + 0.4 * settle;
        p.squashY = 1 + 0.035 * gulpPulse + 0.02 * clampK;
        p.squashX = 1 - 0.02 * gulpPulse;
        break;
      }
      case 'held': {
        // 被拎起来：全身被拉长吊着、腿乱蹬、翅膀扑腾、脖子伸长乱看，一脸「放开我」
        // 提起时先挣扎，停住以后垂脚，拖快时再张翼。
        const effort = Math.max(1-ramp(t,.25,1.1), Math.tanh((info.speed || 0)/450));
        p.dangle = 1;
        p.squashX = 0.95; p.squashY = 1.07;                // 被拉长
        p.legSwing = s(t * 5.2) * 0.4;
        p.kick = effort * s(t * TAU * 5.5) * (0.45 + 0.55 * Math.abs(s(t * 2.1)));   // 一阵一阵地蹬腿
        p.wingLift = .14 + effort*(.46 + s(t * 11) * .22);               // 扑腾
        p.wingOut = .12 + effort*(.33 + s(t * 9) * .12);
        p.eyeScale = 1.05+.21*effort;
        p.beakOpen = effort * (.35 + .25 * Math.abs(s(t * 6.5)));
        p.tilt = s(t * 3.1) * 0.1;
        p.neckExtend = 0.16 + s(t * 2.6) * 0.1;            // 脖子伸来伸去
        p.headTilt = -0.16 + s(t * 4.4) * 0.14;
        p.lookX = 0.6 + s(t * 3.3) * 0.4;
        p.bob = 0;
        break;
      }
      case 'fall':
        p.dangle = 0.6; p.squashX = .96; p.squashY = 1.045;
        p.wingLift = 0.75;
        p.wingOut = 0.5;
        p.eyeScale = 1.2;
        p.beakOpen = 0.5;
        p.tilt = s(t * 14) * 0.1;
        p.legLift = 0.2;
        break;
      case 'fly':
        flightPose(p, t, dur, info);
        break;
      default:
        p.bob = s(t * 2.1) * 1.8;
    }
    if (Mimic) Mimic.apply(p,anim,t,info);
    if (anim === 'stretch') {
      const reach = ramp(t,.38,.84)-ramp(t,1.06,1.54);
      p.wingOut += .62*reach; p.tailTilt += .34*reach;
      p.bodyDX -= 6*reach; p.legLift += .42*reach;
    } else if (anim === 'look') {
      p.bodyDX += 5*(ramp(t,.3,.6)-ramp(t,.96,1.32));
      p.tailTilt -= .2*(ramp(t,.45,.8)-ramp(t,1.2,1.6));
    }
    // 用户微调（动作预览面板的滑块）：叠加到该动作的目标姿态上
    try {
      const GT = !info.raw && (typeof globalThis !== 'undefined' && globalThis.NH_TWEAKS) || null;
      // 只缩放原动作的上身动态，保留落脚、眼神和自定义偏移。
      const gain = info.raw ? globalThis.NH_TWEAKS?.__motion?.[info.clipKey] : GT?.__motion?.[anim];
      if (Number.isFinite(gain) && gain !== 1) {
        const amount = U.clamp(gain,0,1.5);
        for (const key of ['bob','tilt','headDX','headDY','headTilt','neckLift','neckExtend','neckBend','tailTilt','crestAdd']) p[key] *= amount;
        for (const key of ['squashX','squashY']) p[key] = 1 + (p[key]-1)*amount;
      }
      const HK = GT && GT.__keys && GT.__keys[anim];
      const TW = (HK && HK.length) ? null : (GT ? GT[anim] : null);   // 有关键帧时由 applyKeyframes 接管覆盖
      if (TW) {
        for(const key of ['plumeA','plumeB','neckX', 'neckY', 'nearLift', 'farLift', 'nearOut', 'farOut', 'footAX', 'footAY', 'footBX', 'footBY']) if(Number.isFinite(TW[key])) p[key]+=TW[key];
        if (TW.tilt) p.tilt += TW.tilt;
        if (TW.neckBend) p.neckBend += TW.neckBend;
        if (TW.neckLift) p.neckLift += TW.neckLift;
        if (TW.neckExtend) p.neckExtend += TW.neckExtend;
        if (TW.headDY) p.headDY += TW.headDY;
        if (TW.headTilt) p.headTilt += TW.headTilt;
        if (TW.crouch) p.crouch = U.clamp(p.crouch + TW.crouch, 0, 1.3);
        if (TW.squashY && TW.squashY !== 1) p.squashY *= TW.squashY;
        if (TW.lookX) p.lookX = U.clamp(p.lookX + TW.lookX, -1, 1);
        if (TW.beakOpen) p.beakOpen = U.clamp(p.beakOpen + TW.beakOpen, 0, 1);
        if (TW.eyeBlink) p.eyeBlink = U.clamp(p.eyeBlink + TW.eyeBlink, 0, 1);
        if (TW.fierce) p.fierce = U.clamp(p.fierce + TW.fierce, 0, 1);
        if (TW.headDX) p.headDX += TW.headDX;
        if (TW.wingLift) p.wingLift = U.clamp(p.wingLift + TW.wingLift, -0.4, 1.6);
        if (TW.wingOut) p.wingOut = U.clamp(p.wingOut + TW.wingOut, 0, 1.5);
        if (TW.tailTilt) p.tailTilt += TW.tailTilt;
        if (TW.eyeScale && TW.eyeScale !== 1) p.eyeScale = U.clamp(p.eyeScale * TW.eyeScale, 0.5, 2);
        if (TW.hopAdd) p.hop += TW.hopAdd;
        if (TW.bodyDX) p.bodyDX += TW.bodyDX;
        if (TW.legLift) p.legLift = U.clamp(p.legLift + TW.legLift, -0.5, 1.5);
        if (TW.dangle) p.dangle = U.clamp(p.dangle + TW.dangle, 0, 1);
        if (TW.squashX && TW.squashX !== 1) p.squashX *= TW.squashX;
        if (TW.bobMul != null && TW.bobMul !== 1) p.bob *= TW.bobMul;
        if (TW.legMul != null && TW.legMul !== 1) p.legPhase *= TW.legMul;
      }
    } catch (e) { /* ignore */ }
    // 头顶呆毛的摆动：平时微微晃，脖子前伸/低头时被带着往后甩
    p.crestSway = p.crestAdd + s(t * 2.4) * 0.35 - p.neckExtend * 0.6 + p.tilt * 0.8 - p.headDY * 0.02;
    // 统一收尾缓出 + 入场预备：一次性动作在最后 180ms 平滑回到基础姿态（避免到点硬切），
    // 开头 140ms 快速动作先微微下蹲蓄力；循环/移动态（walk/fly/hover/hunt-*/sleep/held/fall/climb）不参与
    const ONESHOT = ['wingReach','peerDown','skyWatch','nodOff','shoulderPreen','yawn', 'ruffle', 'stretch', 'call', 'headShake', 'tailFlick', 'preen', 'petted', 'eat_fed', 'play', 'alert', 'courtship', 'wake', 'tilt', 'shift', 'peck', 'beg', 'look'];
    if (info && isFinite(info.durationMs) && info.durationMs > 0 && ONESHOT.includes(anim)) {
      const remain = info.durationMs - (info.tMs || 0);
      if (remain < 180) {
        const e = U.ease.inOut(U.clamp(remain / 180, 0, 1));
        const base = basePose();
        for (const k of Object.keys(p)) {
          if (k === 'prey' || typeof p[k] !== 'number') continue;
          p[k] = p[k] * e + base[k] * (1 - e);
        }
      }
      if ((info.tMs || 0) < 140 && ['yawn', 'ruffle', 'stretch', 'call', 'headShake', 'tailFlick'].includes(anim)) {
        const k = Math.sin(Math.PI * (info.tMs || 0) / 140) ** 2;
        p.squashY *= 1 - 0.03 * k; p.squashX *= 1 + 0.018 * k;
      }
    }
    return p;
  }

  function lerpPose(cur, target, k) {
    for (const key of Object.keys(target)) {
      if (key === 'prey') continue;                 // 嘴里的猎物直接跟随，不插值
      if(key.startsWith("pin"))cur[key]??=0;
      cur[key] += (target[key] - cur[key]) * k;
    }
    cur.prey = target.prey || null;
    return cur;
  }

  // ---------- 绘制 ----------
  function ellipse(ctx, cx, cy, rx, ry, rot) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rot || 0, 0, TAU);
  }

  // 翅膀：从肩点 (0,0) 向 -x 方向伸出
  function drawWing(ctx, angle, len, wid, fill, pal) {
    ctx.save();
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-len * 0.45, -wid * 1.05, -len, -wid * 0.18);
    ctx.quadraticCurveTo(-len * 0.72, wid * 0.8, -len * 0.32, wid * 0.78);
    ctx.quadraticCurveTo(-len * 0.1, wid * 0.6, 0, 0);
    ctx.closePath();
    ctx.lineWidth = OUTLINE_W * 0.86; ctx.strokeStyle = pal.outline; ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = pal.outline; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-len * 0.22, wid * 0.18); ctx.quadraticCurveTo(-len * 0.42, wid * 0.42, -len * 0.62, wid * 0.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-len * 0.36, wid * -0.12); ctx.quadraticCurveTo(-len * 0.56, wid * 0.12, -len * 0.76, wid * 0.02); ctx.stroke();
    ctx.restore();
  }

  // 嘴里的猎物（鱼/泥鳅/青蛙/虾/虫/蚯蚓/蜥蜴）—— 相对喙尖位置
  // atOrigin=true 时画在原点 (0,0)（用于水洼里游的鱼/预览），否则默认画在喙尖前方（叼在嘴里）
  function drawPrey(ctx, prey, pal, atOrigin) {
    if (!prey) return;
    const kind = prey.kind || 'fish';
    const prog = U.clamp(prey.progress || 0, 0, 1);
    if (prog > 0.96) return;                         // 完全吞进去了
    const sc = (1 - 0.93 * U.ease.inOut(prog)) * (prey.scale || 1);
    const wig = Math.sin((prey.wiggle || 0) * 26) * 0.32 * Math.pow(1 - prog, 1.4);   // 越吞越没力气
    ctx.save();
    if (!atOrigin) ctx.translate(77 - 48 * U.ease.inOut(prog), 2 + 3 * U.ease.inQuad(prog));
    ctx.rotate(wig + (prey.angle || 0));
    ctx.scale(sc, sc);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.lineWidth = 8.5; ctx.strokeStyle = pal.outline;

    if (kind === 'lizard') {
      ctx.strokeStyle=pal.outline;ctx.lineWidth=7;
      ctx.beginPath();ctx.moveTo(6,0);ctx.bezierCurveTo(20,9,22,-9,32,-5);ctx.stroke();
      ctx.strokeStyle='#8da568';ctx.lineWidth=3;ctx.stroke();
      ctx.strokeStyle=pal.outline;ctx.lineWidth=5;
      for(const side of [-1,1]) for(const x of [-7,6]){
        ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+4,9*side);ctx.lineTo(x,12*side);ctx.stroke();
      }
      ellipse(ctx,-4,0,15,6);ctx.stroke();ctx.fillStyle='#8da568';ctx.fill();
      ellipse(ctx,-13,-1,2,2);ctx.fillStyle=pal.outline;ctx.fill();
    } else if (kind === 'shrimp') {
      ctx.beginPath();
      ctx.moveTo(-12, 4);
      ctx.quadraticCurveTo(-14, -12, 2, -12);
      ctx.quadraticCurveTo(18, -12, 16, 2);
      ctx.quadraticCurveTo(14, 10, 4, 8);
      ctx.quadraticCurveTo(-4, 6, -12, 4);
      ctx.closePath();
      ctx.fillStyle = '#ff9b7a'; ctx.stroke(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-12, 4); ctx.lineTo(-26, -2); ctx.lineTo(-24, 10); ctx.closePath();
      ctx.fillStyle = '#ffb595'; ctx.stroke(); ctx.fill();
      ctx.fillStyle = pal.outline; ctx.beginPath(); ctx.arc(6, -4, 2.6, 0, TAU); ctx.fill();
    } else if (kind === 'frog') {
      ctx.beginPath(); ctx.ellipse(0, 0, 17, 12, 0, 0, TAU); ctx.fillStyle = '#7ec26e'; ctx.stroke(); ctx.fill();
      ctx.beginPath(); ctx.arc(-6, -10, 6, 0, TAU); ctx.fillStyle = '#7ec26e'; ctx.stroke(); ctx.fill();
      ctx.beginPath(); ctx.arc(8, -10, 6, 0, TAU); ctx.fill();
      ctx.fillStyle = pal.outline;
      ctx.beginPath(); ctx.arc(-6, -10, 2.2, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(8, -10, 2.2, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-10, 4); ctx.quadraticCurveTo(0, 9, 12, 4); ctx.lineWidth = 3.5; ctx.stroke();
    } else if (kind === 'insect' || kind === 'worm') {
      if (kind === 'worm') {
        ctx.beginPath(); ctx.moveTo(-18, 4); ctx.bezierCurveTo(-8, -12, 4, 14, 16, -2);
        ctx.lineWidth = 10; ctx.strokeStyle = pal.outline; ctx.stroke();
        ctx.lineWidth = 5.5; ctx.strokeStyle = '#f2a0a0'; ctx.stroke();
      } else {
        ctx.beginPath(); ctx.ellipse(0, 0, 13, 9, 0.2, 0, TAU); ctx.fillStyle = '#9a7650'; ctx.stroke(); ctx.fill();
        ctx.beginPath(); ctx.ellipse(8, -2, 8, 7, 0.3, 0, TAU); ctx.fillStyle = '#7a5a3c'; ctx.stroke(); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = pal.outline;
        ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(-10, -15); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(2, -9); ctx.lineTo(0, -17); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-6, 7); ctx.lineTo(-10, 14); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(4, 8); ctx.lineTo(6, 15); ctx.stroke();
      }
    } else {
      const bodyCol = kind === 'loach' ? '#b9a37a' : '#9fc4e8';
      const bellyCol = kind === 'loach' ? '#e2d3ae' : '#dcebfa';
      ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(27, -10); ctx.quadraticCurveTo(22, 0, 27, 10); ctx.closePath();
      ctx.fillStyle = bodyCol; ctx.stroke(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-4, -8); ctx.quadraticCurveTo(2, -16, 9, -8); ctx.closePath();
      ctx.fillStyle = bodyCol; ctx.stroke(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-1, 0, 17, 9, -0.04, 0, TAU); ctx.fillStyle = bodyCol; ctx.stroke(); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.ellipse(-1, 2, 13, 5.5, -0.04, 0, TAU); ctx.fillStyle = bellyCol; ctx.fill(); ctx.restore();
      ctx.fillStyle = pal.outline; ctx.beginPath(); ctx.arc(-9, -2, 2.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-9.7, -2.8, 0.9, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function headAnchor(p) {
    return { x: 26 + p.neckExtend * 30 + p.headDX * (0.5 + p.sleep),
      y: -54 - p.neckLift * 58 - p.neckExtend * 8 + p.headDY * 0.5,
      angle: p.headTilt - p.tilt * 0.35 };
  }

  // 共用肩点，腕部先折，初级飞羽延迟跟随。收翼和展翼用同一路径。
  // 局部抓点随头或翼旋转，坐标原点始终在落脚线。
  function gripFrame(p,part,front=false,sign=-1) {
    const roll=front?p.tilt*(.35+.45*Math.max(p.fly,p.dangle)):p.tilt;
    const m=new DOMMatrix().translate(p.bodyDX,-118-p.bob-p.hop+p.crouch*14)
      .rotate(roll*180/Math.PI).scale(p.squashX,p.squashY);
    if(part==='head'){
      if(front)return m.translate(p.headDX*.3+2*p.lookX,-54-p.neckLift*36-p.neckExtend*6+p.headDY*.45+p.sleep*14)
        .rotate((p.headTilt*.55-roll*.35)*180/Math.PI);
      const h=headAnchor(p);
      let x=h.x,y=h.y;
      return m.translate(x,y).rotate(h.angle*180/Math.PI);
    }
    if(part==='wing'){
      if(front)return m.translate(40*sign,-26).scale(sign,1).rotate(frontWingAngle(p,sign)*180/Math.PI);
      const {rotation,fold}=wingShape(p,false);
      return m.translate(10-12*p.yaw,-18+5*fold).scale(1-.22*p.yaw,1).rotate(rotation*180/Math.PI);
    }
    if(part==='tail')return m.translate(-65,p.tailTilt*19);
    return m;
  }
  function frontWingAngle(p,s){
    const spread=clamp01(Math.max(p.fly,(p.wingLift+(s<0?p.nearLift:p.farLift))*1.15,p.wingOut+(s<0?p.nearOut:p.farOut)));
    const beat=Math.sin(p.wingFlap||0)*p.beatPower;
    return -spread*(1.68+s*p.bank+beat*(.35+p.fly*.52))-(p.gripSide===s ? .88*(p.gripWeight||0):0);
  }
  // 脚的绘制、拾取和悬挂共用踝点，步态和图钉偏移也参与计算。
  function legPoints(p,front,side){
    const leg=ankle(p,front,side);
    if(!p.heldFoot)return leg;
    const load=p.footLoad;
    if(side===p.heldFoot){
      leg.fx=U.lerp(leg.fx,leg.hx+side*3,load);
      leg.fy=U.lerp(leg.fy,leg.hy+65,load);
    }else{
      leg.fx+=side*load*(8+5*p.kick);
      leg.fy-=load*(10+6*p.kick);
    }
    return leg;
  }
  function ankle(p,front,side){
    const flight=clamp01(p.fly), bcx=p.bodyDX, bcy=-STAND_H-p.bob-p.hop+p.crouch*14;
    if(front){
      const s=side,cx=bcx,cy=bcy,hang=Math.max(flight,clamp01(p.dangle));
      const roll=p.tilt*(.35+.45*hang);
      const dx = s * 16 * p.squashX, dy = 47 * p.squashY;
      const hx = cx + dx * Math.cos(roll) - dy * Math.sin(roll);
      const hy = cy + dx * Math.sin(roll) + dy * Math.cos(roll);
      const step = -s * p.stride * Math.sin(p.legPhase);
      const phase = p.legSwing + (s > 0 ? 1.6 : 0), kick = -s * (p.kick || 0) * 8;
      const fx = (s<0?p.footAX:p.footBX) + (1 - hang) * (s * 19 + step * 4) + hang * (hx + s * 4 + Math.sin(phase) * 10 + kick);
      const fy = -(s<0?p.footAY:p.footBY) + (1 - hang) * (-Math.max(0, p.hop) * 0.75 - Math.max(0, step) * 11 - p.legLift * 16)
        + hang * (hy + 46 + Math.cos(phase) * 3 - Math.max(0, kick) * 0.5 - flight * 17);
      return {hx,hy,fx,fy};
    }
    const i=side<0?0:1,hipBaseY=50,ct=Math.cos(p.tilt),st=Math.sin(p.tilt);
    const lx = side * 15;
    const hx = bcx + lx * ct - hipBaseY * st;
    const hy = bcy + lx * st + hipBaseY * ct;
    // 用同一对踝点从踏步过渡到悬垂，避免跨越阈值时突然收腿。
    const hang = clamp01(p.dangle);
    const kick = -side * p.kick * 8;
    const phase = ((p.legPhase/TAU + i*.5) % 1 + 1) % 1;
    const swing = clamp01((phase - .58) / .42);
    const stepX = phase < .58 ? 13 - 26*phase/.58 : -13 + 26*U.ease.inOut(swing);
    const stepY = -Math.max(0,p.hop)*.75 - p.stride*Math.sin(Math.PI*swing)*13 - (p.bodyDX*side > 0 ? 0 : p.legLift*18);
    let fx = U.lerp(lx+4+p.stride*stepX, hx+side*5+Math.sin(p.legSwing+i*1.6)*11+kick, hang);
    let fy = U.lerp(stepY, hy+46+Math.cos(p.legSwing+i*1.6)*3-Math.max(0,kick)*.5, hang);
    const trail = p.legTrail ?? flight;
    fx = U.lerp(fx, hx + side*5, flight) - (94+i*7+side*5)*trail;
    fy = U.lerp(fy, hy+46, flight) - (41-i*2)*trail;
    fx += i ? p.footBX : p.footAX;
    fy -= i ? p.footBY : p.footAY;
    return {hx,hy,fx,fy};
  }
  function rollBody(ctx,p){
    if(!p.footRoll)return;
    const y=-STAND_H-p.bob-p.hop+p.crouch*14;
    ctx.translate(p.bodyDX,y);ctx.rotate(p.footRoll);ctx.translate(-p.bodyDX,-y);
  }
  function gripAt(p,x,y,front){
    const local=(part,sign)=>gripFrame(p,part,front,sign).inverse().transformPoint({x,y});
    const h=local('head'), b=local('body');
    const hit=(part,point,sign=-1)=>({part,sign,front,point,angle:0,omega:0,weight:0});
    let foot=null,nearest=Infinity;
    for(const sign of [-1,1]){
      const {fx,fy}=legPoints(p,front,sign);
      const d=Math.hypot((x-fx-(front?sign*2:4))/21,(y-fy+5)/19);
      if(d<1 && d<nearest && b.y>62){
        nearest=d;foot=hit('foot',{x:x-fx,y:y-fy},sign);
      }
    }
    if(foot)return foot;
    if(front&&Math.hypot(h.x/47,h.y/40)<1)return hit('head',h);
    for(const sign of front?[-1,1]:[-1]){
      const w=local('wing',sign);
      if(front){
        if(Math.hypot((w.x-5)/15,(w.y-29)/42)<1)return hit('wing',w,sign);
      }else{
        const {tip,y:tipY,spread,fold}=wingShape(p,false);
        hitContext ||= document.createElement('canvas').getContext('2d');
        hitContext.beginPath();wingPath(hitContext,tip,tipY,fold,spread);
        if(hitContext.isPointInPath(w.x,w.y))return hit('wing',w);
      }
    }
    if(Math.hypot(h.x/48,h.y/42)<1.04 || (!front&&h.x>30&&h.x<86&&Math.abs(h.y)<10))return hit('head',h);
    if(!front&&b.x < -62&&b.x>=-92&&Math.abs(b.y-p.tailTilt*20)<21)return hit('tail',local('tail'));
    return hit('body',b);
  }
  function wingPath(ctx,tip,y,fold,spread){
    ctx.moveTo(16, 9);
    ctx.bezierCurveTo(9,-34+fold*14,-43,-31-spread*20,tip,y);
    ctx.bezierCurveTo(tip+3,y+9,tip+12,y+13,tip+21,y+13);
    ctx.bezierCurveTo(tip+16,y+19,tip+25,y+23,tip+39,y+23);
    ctx.bezierCurveTo(-35,65,25,54,16,9); ctx.closePath();
  }
  let hitContext;
  function gripPose(p,g,t,speed=0){
    const wing=g.part==='wing',head=g.part==='head';
    const effort=Math.max(1-ramp(t,.15,1.15),Math.tanh(speed/460));
    p.dangle=1;
    p.tilt*=.25;
    if(wing){
      p.wingLift=.06; p.wingOut=.08;
      const near=!g.front||g.sign<0;
      p[near?'nearLift':'farLift']=g.front?1:1.16;
      p[near?'nearOut':'farOut']=.43;
      p[near?'farLift':'nearLift']=.17+effort*(.46+.34*Math.sin(15*t));
      p.neckLift=-.14; p.headTilt=.26+.1*Math.sin(5*t);
      p.lookX=-.92; p.beakOpen=.1+.36*effort;
    }else if(g.part==='foot'){
      p.neckLift=-.09;p.neckExtend=.05;p.headTilt=.22*g.sign;
      p.wingLift=.29+effort*(.32+.16*Math.sin(12*t));
      p.kick=.8*Math.sin(10*t);p.eyeScale=1.2;
      p.beakOpen=.08+.22*effort;
    }else if(head){
      const load=U.clamp((g.lift??90)/80,0,1);
      const pull=U.clamp(-(g.vy||0)/800,0,1);
      p.neckLift=U.lerp(g.startLift??0,(1.04+.14*effort+.21*pull)*(g.front?1.5:1),load);
      p.neckExtend=-.18*load;
      p.headTilt*=.3;p.eyeScale=1.18;p.eyeBlink=.32*effort;
      p.wingLift=.04+.29*effort;p.squashY=1.08;
      p.beakOpen=.12*effort;p.lookX=.1;
    }else if(g.part==='tail'){
      p.tailTilt=-.58;p.wingLift=.49+.32*Math.sin(t*12);p.headTilt=.48;
      p.neckExtend=.44;p.eyeScale=1.24;
    }else{
      p.squashX=.94;p.squashY=1.04;p.neckLift=.16;
      p.headTilt=-.2+.14*Math.sin(t*3);p.wingLift*=.62;
    }
    return p;
  }
  function suspend(p,g,dt,vx,vy){
    g.weight+= (1-g.weight)*(1-Math.exp(-dt*20));
    if(g.part==='foot'){
      // 先抬脚，离地空间足够时才翻转。按小步积分，避免低帧率下弹簧发散。
      const room=U.clamp((g.clearance??280)/245,0,1);
      const target=g.sign*3.28*Math.acos(1-2*room)/Math.PI;
      const steps=Math.max(1,Math.ceil(dt*120)),h=dt/steps;
      for(let i=0;i<steps;i++){
        g.omega+=((target-g.angle)*100-16*g.omega+U.clamp(vx*.035,-33,33))*h;
        g.angle+=g.omega*h;
      }
      p.footRoll=g.angle;
      p.heldFoot=g.sign;
      p.footLoad=g.weight*ramp(room,0,.4);
      p.legSwing+=.55*Math.sin(g.angle)+.035*g.omega;
      p.crestSway+=.16*g.omega;
      const {fx,fy}=legPoints(p,g.front,g.sign);
      const cy=-STAND_H-p.bob-p.hop+p.crouch*14;
      const x=fx+g.point.x-p.bodyDX,y=fy+g.point.y-cy,c=Math.cos(g.angle),s=Math.sin(g.angle);
      return {x:p.bodyDX+x*c-y*s,y:cy+x*s+y*c};
    }
    if(g.part==='wing'){p.gripSide=g.sign;p.gripWeight=g.weight}
    const point=gripFrame(p,g.part,g.front,g.sign).transformPoint(g.point);
    const dx=point.x-p.bodyDX,dy=point.y+118+p.bob+p.hop-p.crouch*14;
    const gravity=U.clamp(1-vy/1900,.5,1.6);
    const mass=g.part==='body' ? .34:1;
    const target=U.clamp(-Math.atan2(dx,Math.max(28,-dy))*mass,-.94,.94);
    const steps=Math.max(1,Math.ceil(dt*120)),step=dt/steps;
    for(let i=0;i<steps;i++){
      g.omega+=(gravity*58*Math.sin(target-g.angle)-9*g.omega+U.clamp(vx*.027,-29,29))*step;
      g.angle=U.clamp(g.angle+g.omega*step,-1.15,1.15);
    }
    p.tilt+=g.angle;
    p.headTilt-=.45*g.angle+.035*g.omega;
    p.legSwing+=U.clamp(g.angle+.09*g.omega,-1.2,1.2);
    p.tailTilt+=.18*g.angle+.026*g.omega;
    p.crestSway+=.14*g.omega;
    p.footAY+=6*Math.sin(g.angle+.11*g.omega);
    p.footBY-=5*Math.sin(g.angle+.09*g.omega);
    return gripFrame(p,g.part,g.front,g.sign).transformPoint(g.point);
  }


  function wingShape(p,far){
    const flight = clamp01(p.fly);
    const offset = far ? p.farLift : p.nearLift;
    const spread = clamp01(Math.max(flight, (p.wingOut+(far?p.farOut:p.nearOut))*.9, (p.wingLift+offset)*.75));
    const phase = p.wingFlap + (far ? 0.24 : 0);
    const power = p.beatPower ?? 1, beat = Math.sin(phase)*power;
    const lift = offset*1.35 + flight * (0.41 + 1.04 * beat) + (1-flight) * p.wingLift * 1.35 + (far ? -1 : 1)*p.bank;
    const flex = flight * (Math.sin(phase - 0.65)*power - beat) * 42;
    const tip = -91 - 47 * spread + 15 * flight * power * Math.cos(phase);
    const y = 14 - spread * 10 - flex;
    const fold = 1-spread;
    return {spread,tip,y,fold,rotation:lift+(far ? .09:-.09)};
  }
  function mantle(ctx, p, pal, far, rig) {
    const {spread,tip,y,fold,rotation}=wingShape(p,far);
    ctx.save(); ctx.translate((far ? 5 : 10) - 12*p.yaw, -18+fold*5);
    ctx.scale(1-.22*p.yaw, 1);

    ctx.rotate(rotation);
    if(rig){
      const arm = (far ? .9:1)*(far ? .78:.49)*tip;
      rig[far?'far':'near']=[(far?5:10)-12*p.yaw+arm*Math.cos(rotation)*(1-.22*p.yaw),-18+fold*5+arm*Math.sin(rotation)];
    }
    if (far) ctx.scale(0.90, 0.83);
    ctx.beginPath();wingPath(ctx,tip,y,fold,spread);
    ctx.strokeStyle=pal.outline; ctx.lineWidth=9; ctx.stroke();
    ctx.fillStyle=far ? pal.back : pal.wing; ctx.fill();
    ctx.clip(); ctx.fillStyle=pal.back; ctx.beginPath(); ctx.moveTo(21,20);
    ctx.quadraticCurveTo(-2,48,-29,30); ctx.quadraticCurveTo(-38,34,-48,20);
    ctx.lineTo(tip-4,y-8); ctx.lineTo(tip-5,80); ctx.lineTo(21,80); ctx.fill();
    ctx.strokeStyle=pal.crown; ctx.lineWidth=3.6; ctx.beginPath();
    ctx.moveTo(-9,16); ctx.quadraticCurveTo(-18,23,-31,15);
    ctx.moveTo(-29,9); ctx.quadraticCurveTo(-38,14,-48,7); ctx.stroke(); ctx.restore();
  }

  function contactPose() {
    return { crouch:0.76, tilt:0.68, neckExtend:1.25, neckLift:-0.8, headDY:20,
      headTilt:0.65, tailTilt:0.42, wingLift:0.26, wingOut:0.22, lookX:1, fierce:0.7, eyeScale:0.92 };
  }
  function billTip(p) {
    const h = headAnchor(p), c = Math.cos(p.tilt), s = Math.sin(p.tilt);
    const x = (h.x + 84*Math.cos(h.angle))*p.squashX;
    const y = (h.y + 84*Math.sin(h.angle))*p.squashY;
    return { x:p.bodyDX + x*c-y*s, y:-STAND_H-p.bob-p.hop+p.crouch*14+x*s+y*c };
  }
  const contactTip = billTip(Object.assign(basePose(), contactPose()));
  const strikeReach = contactTip.x / 178;
  // 趾尖下沿含圆头描边。墙爪上下分开，锚点位于两爪之间。
  const footLift = size => (5 + 12/2) * size/178;
  const gripX = -88, gripY = -43;
  // 单脚过半周期保持世界坐标，另一脚抬离竖边后重新扣紧。
  function wallFoot(side,travel,size) {
    const period=20, phase=((travel/period+(side>0?.5:0))%1+1)%1;
    const move=ramp(phase,.6,1);
    const lift=Math.sin(Math.PI*move);
    return {x:gripX+10+14*lift,y:gripY+side*18+(move-phase+.3)*period*178/size,
      lift};
  }
  function wallOrigin(anchor, facing, size) {
    return { x:anchor.x - facing*gripX*size/178, y:anchor.y - gripY*size/178 };
  }

  function draw(ctx, x, groundY, size, facing, pose, pal, rig) {
    const S = size / 178;
    const p = pose;
    const outline = pal.outline;
    ctx.save();
    ctx.translate(x, groundY);
    ctx.scale(S * (facing < 0 ? -1 : 1) * (p.faceSquash != null ? p.faceSquash : 1), S);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    rollBody(ctx,p);

    // 身体中心（设计坐标，y 向上为负）
    const flight = clamp01(p.fly);
    const lifted = 0;   // 被拎起时身体中心直接跟着手，不再整体上跳（否则会有「悬浮感」）
    const bcx = p.bodyDX;
    const bcy = -STAND_H - p.bob - p.hop - lifted + p.crouch * 14;


    // —— 腿 ——

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      let {hx,hy,fx,fy}=legPoints(p,false,side);
      const hang=clamp01(p.dangle);
      if(rig) rig[i?'front':'rear']=[fx,fy];
      const grip = p.wallGrip ? (p.gripWeight ?? 1) : 0;
      const step = grip ? wallFoot(side,p.wallTravel??0,size) : null;
      if (step) {
        fx = U.lerp(fx,step.x,grip);
        fy = U.lerp(fy,step.y,grip);
      }
      const kneeX = U.lerp((hx+fx)/2-8*(1-hang),fx+25+side*5+(step?.lift||0)*6,grip);
      const kneeY = U.lerp((hy+fy)/2,fy+14+side*3,grip);
      ctx.strokeStyle = outline; ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kneeX, kneeY); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.strokeStyle = pal.legs; ctx.lineWidth = 6.8;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kneeX, kneeY); ctx.lineTo(fx, fy); ctx.stroke();
      const toe = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
      const toes = (stroke, width) => {
        ctx.strokeStyle = stroke; ctx.lineWidth = width;
        if (grip>.48) {
          for(const [d,len] of [[-1,13],[1,11],[1,5]]) {
            ctx.beginPath();ctx.moveTo(fx,fy);
            ctx.quadraticCurveTo(fx-14,fy+d*2,fx-10,fy+d*len);
            ctx.quadraticCurveTo(fx-9,fy+d*(len+2),fx-6,fy+d*(len+2));ctx.stroke();
          }
          return;
        }
        const curl = Math.max(hang,flight,side<0 ? ramp(p.footAY,10,55)*p.sleep : 0)*(p.heldFoot===side?1-p.footLoad:1);
        toe(fx, fy, fx + 19-34*curl, fy + 4-8*curl);
        toe(fx, fy, fx + 2-16*curl, fy + 5-curl);
        toe(fx, fy, fx - 11+curl, fy + 3+6*curl);
      };
      toes(outline, 12); toes(pal.legs, 5.2);
    }

    // —— 身体组 ——
    ctx.save();
    ctx.translate(bcx, bcy);
    ctx.rotate(p.tilt);
    ctx.scale(p.squashX, p.squashY);

    const farWing = ramp(Math.max(p.fly*2,p.wingLift+p.farLift,p.farOut,Math.abs(p.farLift)*2),.08,.28);
    if (farWing || rig) {
      // 远翼从肩胛内逐步展开，避免半透明描边叠在背部。
      ctx.save();
      if(!farWing) ctx.globalAlpha=0;
      ctx.translate(5,-15);
      ctx.scale(.55+.45*farWing,.55+.45*farWing);
      ctx.translate(-5,15);
      mantle(ctx,p,pal,true,rig); ctx.restore();
      if(rig){
        rig.far[0]=5+(rig.far[0]-5)*(.55+.45*farWing);
        rig.far[1]=-15+(rig.far[1]+15)*(.55+.45*farWing);
      }
    }
    const {x:hdx,y:hdy,angle} = headAnchor(p);
    // 颈胸共用外轮廓。伸颈时肩胛上提，喉下内收，胸前顺势展开。
    const tucked = Math.max(ramp(hdy,-53,-38),ramp(p.sleep,.23,.95));
    // 俯冲或理羽时将颈根收进躯干，头部仍跟随原始锚点。
    const nx = U.lerp(hdx,-5,tucked), ny = U.lerp(hdy,-57,tucked);
    const rise = Math.max(0,-hdy-54);
    const tall = ramp(rise,0,90);
    const bend = 19*Math.tanh((p.neckBend || 0)/28)*tall;
    const open = ramp(rise,0,84);
    const waist = hdx*(1-.42*open) - 7 + 36*Math.tanh((bend+p.neckX*(.32+.68*open))/36);
    const midY = hdy + 24 + rise*.31 + Math.tanh(p.neckY/30)*Math.min(34,rise*.21);
    const shape = model();
    const span = 37 - 11*tall + shape.neck*(.26+.74*tall);
    const extended=ramp(rise,12,68);
    const shoulder = U.lerp(U.lerp(-47,U.clamp(waist-span-9,-47,-13),extended),-49,tucked);

    // 在头椭圆的两侧取切点，控制柄方向与椭圆相切。
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const rx = U.lerp(46,.01,tucked), ry = U.lerp(38,.01,tucked);
    const side = Math.atan2(-ry*sa,rx*ca);
    const arcStart = Math.PI+side-.27*open, arcEnd = TAU+side+.18+.4*open;
    function tangent(a,d) {
      const x = rx*Math.cos(a)-d*rx*Math.sin(a);
      const y = ry*Math.sin(a)+d*ry*Math.cos(a);
      return [nx+x*ca-y*sa,ny+x*sa+y*ca];
    }

    // 每个连接点只计算一次切向，前后控制柄共线。柄长随相邻弦长缩放。
    const mix = (v,z)=>U.lerp(v,z,tucked);
    const left = tangent(arcStart,0), right = tangent(arcEnd,0);
    const compactX = left[0]*.68-18+.23*p.neckX;
    const compactY = left[1]*.6-17+4*Math.tanh(p.neckY/22);
    const back = [mix(U.lerp(compactX,waist-span-4*(1-tall),extended),-30),
      mix(U.lerp(compactY,midY,extended),-52)];
    const throat = [mix(U.lerp(right[0]*.66+22+.18*p.neckX,waist+span,extended),27),
      mix(U.lerp(right[1]*.57+6*Math.tanh(p.neckY/22),midY,extended),-50)];
    if(rig)rig.neck=[(back[0]+throat[0])*.5,(back[1]+throat[1])*.5];
    const anchors = [[-68,-7],[shoulder,mix(U.lerp(-37,-54,extended),-38)],back,left,right,throat,
      [66+shape.chest,1],[14,67+shape.belly]];
    const unit=(x,y)=>{const d=Math.hypot(x,y)||1;return [x/d,y/d]};
    const dirs=anchors.map(([x,y],i)=>{
      if(i===3||i===4){
        const [u,v]=tangent(i===3?arcStart:arcEnd,1);
        return unit(u-x,v-y);
      }
      const [ax,ay]=anchors[(i+7)%8], [bx,by]=anchors[(i+1)%8];
      const l=unit(x-ax,y-ay), r=unit(bx-x,by-y);
      return unit(l[0]+r[0],l[1]+r[1]);
    });
    dirs[0]=unit(2,-40);dirs[6]=unit(-2,40);dirs[7]=unit(-42,7);
    const torso=()=>{
      ctx.beginPath(); ctx.moveTo(...anchors[0]);
      for(let i=0;i<8;i++){
        if(i===3){ctx.ellipse(nx,ny,rx,ry,angle,arcStart,arcEnd);continue}
        const j=(i+1)%8,[x,y]=anchors[i],[u,v]=anchors[j];
        const d=Math.hypot(u-x,v-y)*(i>=6?.43:.36);
        ctx.bezierCurveTo(x+dirs[i][0]*d,y+dirs[i][1]*d,u-dirs[j][0]*d,v-dirs[j][1]*d,u,v);
      }
      ctx.closePath();
    };
    const skull = () => ellipse(ctx,hdx,hdy,46,38,angle);
    const tail = () => {
      if (p.wallGrip) {
        const w=p.gripWeight??1;
        ctx.beginPath();ctx.moveTo(-41,-34);ctx.lineTo(-90+27*w,U.lerp(-10+p.tailTilt*25,48,w));
        ctx.quadraticCurveTo(-89+37*w,U.lerp(10+p.tailTilt*25,53,w),-51+22*w,19+18*w);ctx.closePath();return;
      }
      ctx.beginPath(); ctx.moveTo(-41,-34); ctx.lineTo(-90,-10+p.tailTilt*25);
      ctx.quadraticCurveTo(-89,10+p.tailTilt*25,-51,19); ctx.closePath();
    };
    // 3.5) 繁殖羽：从后脑/颈背交界处长出的两根蓝白色长饰羽，顺着背往后披（不是插在头顶）
    if (p.sleep < 0.99) {
      const sway = p.crestSway + .6*flight;
      ctx.save();
      ctx.globalAlpha *= 1-clamp01(p.sleep);
      ctx.translate(hdx,hdy);
      ctx.rotate(angle);
      ctx.translate(-31,-10 + p.sleep*6);
      ctx.scale(1+shape.plume/50,1);
      ctx.rotate(-0.24 + sway * 0.22 + 0.95*clamp01(-p.neckLift-0.22));
      ctx.lineCap = 'round';
      const plume1 = () => { ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-14, -6, -32, -2, -50, 8); };
      const plume2 = () => { ctx.beginPath(); ctx.moveTo(2, -3); ctx.bezierCurveTo(-10, -12, -28, -10, -45, -3); };
      ctx.strokeStyle = outline; ctx.lineWidth = 10.5;
      plume1(); ctx.stroke(); plume2(); ctx.stroke();
      ctx.strokeStyle = '#dbe8f7'; ctx.lineWidth = 5.2;
      plume1(); ctx.stroke(); plume2(); ctx.stroke();
      ctx.strokeStyle = '#f4f8ff'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-34, 3); ctx.quadraticCurveTo(-43, 6, -49, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-30, -8); ctx.quadraticCurveTo(-38, -7, -44, -3.5); ctx.stroke();
      ctx.restore();
    }

    ctx.lineWidth=11; ctx.strokeStyle=outline;
    let faceX=hdx,faceY=hdy;
    for (const path of [tail,torso]) { path(); ctx.stroke(); }
    if (tucked) { skull(); ctx.stroke(); }
    tail(); ctx.fillStyle=pal.back; ctx.fill();
    ctx.fillStyle=pal.belly;torso();ctx.fill();
    if(tucked){skull();ctx.fill();}
    ctx.save(); torso(); ctx.clip();
    ctx.beginPath(); ctx.moveTo(-70,0);ctx.quadraticCurveTo(-8,85,66,27);
    ctx.lineTo(0,100);ctx.lineTo(-80,55);ctx.fillStyle=pal.bellyShade;ctx.fill();ctx.restore();
    // 同一个遮罩内画后枕和肩背。沿头部局部坐标取冠羽分界，缩颈时连成一片。
    const local = (u,v) => [hdx+u*ca-v*sa,hdy+u*sa+v*ca];
    const fold = 1-ramp(-hdy,48,96);
    ctx.save();
    torso(); if(tucked){ctx.moveTo(...local(46,0));ctx.ellipse(hdx,hdy,46,38,angle,0,TAU);} ctx.clip();
    const seam = U.lerp(shoulder-6,hdx-24,fold);
    ctx.beginPath(); ctx.moveTo(-110,-70);
    const nape = local(-22,-3);
    const join = fold*(1-ramp(hdy,-27,0));
    ctx.lineTo(U.lerp(seam,nape[0],join),-95);
    ctx.bezierCurveTo(U.lerp(seam,nape[0],join),U.lerp(-51,nape[1]+16,join),-34,-34,-15,-22);
    ctx.lineTo(-100,12); ctx.fillStyle=pal.crown;ctx.fill();
    ctx.save(); ctx.translate(hdx,hdy); ctx.rotate(angle);
    ellipse(ctx,0,0,46.5,38.5,0); ctx.clip();
    // 鸟首转过肩，冠羽分界随脸转向。
    // 回头途中连续改变帽羽斜率。
    const cap = Math.cos(p.sleep*Math.PI);
    ctx.beginPath();ctx.moveTo(-65,-3.5+10.5*cap);
    ctx.bezierCurveTo(-24,-10+15*cap+shape.crown,-2,-10-15*cap+shape.crown,48,-3.5-10.5*cap+shape.crown);
    ctx.lineTo(58,-55);ctx.lineTo(-65,-55);ctx.closePath();ctx.fill();ctx.restore();
    ctx.restore();

    // 入睡后喙藏入肩羽内，近翼遮住面部，避免缩短的喙露在翅膀上。
    if (!p.sleep && !p.gripSide) mantle(ctx,p,pal,false,rig);
    // 4) 头组：喙、猎物、眼睛
    ctx.save();
    ctx.translate(faceX, faceY);
    ctx.rotate(p.headTilt - p.tilt * 0.35);

    ctx.save();
    if (p.yaw) ctx.scale(1-.53*p.yaw, 1);
    if (p.sleep) {
      const yaw = Math.cos(Math.PI*p.sleep);
      const buried = ramp(p.sleep,.6,.96);
      ctx.translate(0,13*(1-yaw*yaw)+12*buried);
      ctx.rotate(-.45*buried);
      ctx.scale(yaw*(1-.48*buried),1);
    }
    const grip=p.prey ? 1-clamp01(p.prey.progress||0) : 0;
    ctx.lineWidth=7;ctx.strokeStyle=outline;
    ctx.save();ctx.translate(32,3);ctx.rotate(Math.max(p.beakOpen*0.62,grip*.34));
    ctx.beginPath();ctx.moveTo(0,-4);ctx.lineTo(51,-3);ctx.quadraticCurveTo(21,10,0,8);ctx.closePath();
    ctx.stroke();ctx.fillStyle=pal.beakLower;ctx.fill();ctx.restore();
    if(p.prey) {ctx.save();ctx.translate(-4*grip,3*grip);drawPrey(ctx,{...p.prey,angle:(p.prey.angle||0)-1.32*grip},pal);ctx.restore();}
    ctx.beginPath();ctx.moveTo(30,-9);ctx.quadraticCurveTo(53,-12,84,0);
    ctx.lineTo(30,2);ctx.closePath();ctx.stroke();ctx.fillStyle=pal.beak;ctx.fill();

    ctx.restore();


    // 虹膜不缩放，眼睑沿圆形眼眶滑动。以眼眶圆弧端点限定眉线。
    const blink=clamp01(p.eyeBlink), focus=clamp01(p.fierce);
    const er=8.4*U.clamp(p.eyeScale,0.65,1.25);
    ctx.save(); ctx.translate(12*Math.cos(Math.PI*p.sleep)+1.2*p.lookX,-5+4*p.sleep);
    ctx.rotate(0.25*focus*(1-blink));
    const lid=U.clamp(-1+1.42*blink+0.75*focus*(1-blink),-1,0.42);
    const start=Math.asin(lid), edge=er*Math.cos(start);
    ctx.beginPath(); ctx.arc(0,0,er,start,Math.PI-start);
    ctx.quadraticCurveTo(0,er*lid+3*blink,edge,er*lid);ctx.closePath();
    ctx.strokeStyle=outline; ctx.lineWidth=7;
    if(blink>0.8){
      ctx.beginPath();ctx.moveTo(-8,1);ctx.quadraticCurveTo(0,7,8,1);ctx.lineWidth=5.5;ctx.stroke();
    } else {
      ctx.stroke();ctx.fillStyle=pal.eyeIris;ctx.fill();ctx.clip();
      const gaze=U.clamp(p.lookX,-1,1)*er*0.33;
      ellipse(ctx,gaze,0.6,er*0.54,er*0.54);ctx.fillStyle=pal.eyePupil;ctx.fill();
      ellipse(ctx,gaze-er*.29,-1.8+blink*6,1.8,1.8);ctx.fillStyle="#fff";ctx.fill();
    }
    ctx.restore();
    ctx.restore(); // 头
    if (p.sleep || p.gripSide) mantle(ctx,p,pal,false,rig);

    ctx.restore(); // 身体组
    ctx.restore(); // 世界
  }


  // ================= 正面 / 背面视角（转身用） =================
  // 设计坐标同侧视：脚底地面 y=0，向上为负。back=true 画背面。
  const crestMotion=new WeakMap();
  function drawFrontBack(ctx, x, groundY, size, pose, pal, back) {
    const S = size / 178;
    const p = pose;
    const outline = pal.outline;
    ctx.save();
    ctx.translate(x, groundY);
    ctx.scale(S * (p.faceSquash != null ? p.faceSquash : 1), S);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    rollBody(ctx,p);
    const flight = clamp01(p.fly || 0), hang = Math.max(flight, clamp01(p.dangle || 0));
    const cx = p.bodyDX || 0, cy = -STAND_H - p.bob - p.hop + p.crouch * 14;
    const roll = p.tilt * (0.35 + 0.45 * hang);
    const sides = [-1, 1];
    // 髋随躯干旋转，支撑脚锁地；悬空时脚趾随踝下垂。
    for (const s of sides) {
      const {hx,hy,fx,fy}=legPoints(p,true,s);
      for (const edge of [true, false]) {
        ctx.strokeStyle = edge ? outline : pal.legs; ctx.lineWidth = edge ? 14 : 6.8;
        ctx.beginPath(); ctx.moveTo(hx, hy);
        ctx.lineTo((hx + fx) / 2 + s * 3, (hy + fy) / 2); ctx.lineTo(fx, fy); ctx.stroke();
        ctx.lineWidth = edge ? 12 : 5.2; ctx.beginPath();
        for (const toe of [-1, 0, 1]) {
          ctx.moveTo(fx, fy);
          ctx.lineTo(fx + s * (2 + toe * (11 - hang * 4)), fy + (toe ? 3 : 5) + hang * 8);
        }
        ctx.stroke();
      }
    }

    ctx.translate(cx, cy); ctx.rotate(roll); ctx.scale(p.squashX, p.squashY);
    const yaw = p.turnYaw || 0, face = p.turnGaze || 0;
    const gaze = Math.max(-1, Math.min(1, p.lookX || 0));
    const hx = p.headDX * 0.3 + gaze * 2, hy = -54 - p.neckLift * 36 - p.neckExtend * 6 + p.headDY * 0.45 + p.sleep * 14;
    const angle = p.headTilt * 0.55 - roll * 0.35;
    const torso = () => {
      ctx.beginPath(); ctx.moveTo(hx - 37, hy - 1);
      ctx.bezierCurveTo(hx - 38 - p.neckBend, hy + 23, -62 + p.neckBend, -37, -61, 4);
      ctx.bezierCurveTo(-60, 47, -31, 67, 0, 67);
      ctx.bezierCurveTo(31, 67, 60, 47, 61, 4);
      ctx.bezierCurveTo(62 + p.neckBend, -37, hx + 38 - p.neckBend, hy + 23, hx + 37, hy - 1); ctx.closePath();
    };
    const skull = () => ellipse(ctx, hx, hy, 46, 38, angle);
    // 两根饰羽从同一后枕中线长出。正面只露出越过头冠的末端。
    const plumes = () => {
      if(p.sleep>=.95)return;
      ctx.save();ctx.translate(hx,hy);ctx.rotate(angle);
      const now=performance.now()*.001;
      const st=crestMotion.get(ctx)||{time:now,x:hx,v:0,q:0,a:angle};
      const dt=U.clamp(now-st.time,0,.04);
      if(now-st.time>.2){st.v=st.q=0}
      else if(dt>0){
        st.v+=U.clamp((st.x-hx)*.95+(st.a-angle)*55,-32,32);
        st.v+=(-87*st.q-12*st.v)*dt;
        st.q=U.clamp(st.q+st.v*dt,-14,14);
      }
      if(ctx.globalAlpha>.8)crestMotion.set(ctx,{...st,x:hx,a:angle,time:now});
      for(let i=0;i<2;i++){
        const sway=(st.q+9*Math.tanh(p.crestSway||0))*(i ? .8:1.1)+(i?p.plumeB:p.plumeA)*19;
        const d=i?3:-3;
        ctx.beginPath();ctx.moveTo(d,-15);
        ctx.bezierCurveTo(d,7,d+sway*.4,35,d+sway,44+12*i);

        ctx.lineCap='round';ctx.strokeStyle=outline;ctx.lineWidth=7;ctx.stroke();
        ctx.strokeStyle='#e4f2ff';ctx.lineWidth=3.4;ctx.stroke();
      }
      ctx.restore();
    };

    ctx.strokeStyle = outline; ctx.lineWidth = 11;
    if (back) {
      ctx.beginPath(); ctx.moveTo(-23, 43); ctx.lineTo(-18, 72 + p.tailTilt * 10);
      ctx.quadraticCurveTo(0, 78 + p.tailTilt * 10, 18, 72 + p.tailTilt * 10);
      ctx.lineTo(23, 43); ctx.closePath(); ctx.stroke(); ctx.fillStyle = pal.back; ctx.fill();
    }
    torso(); ctx.stroke(); skull(); ctx.stroke();
    ctx.fillStyle = back ? pal.back : pal.belly; torso(); ctx.fill(); skull(); ctx.fill();
    ctx.save(); torso(); ctx.clip();
    if (back) {
      ellipse(ctx, 0, -21, 40, 68); ctx.fillStyle = pal.crown; ctx.fill();
    } else {
      ctx.beginPath(); ctx.moveTo(-66, 13); ctx.quadraticCurveTo(-12, 80, 66, 24);
      ctx.lineTo(65, 80); ctx.lineTo(-66, 80); ctx.fillStyle = pal.bellyShade; ctx.fill();
    }
    ctx.restore();

    // 同一片翼从贴身收拢到抬腕展开，翼尖略滞后。

    const paintWing = s => {
      const spread=clamp01(Math.max(flight,(p.wingLift+(s<0?p.nearLift:p.farLift))*1.15,p.wingOut+(s<0?p.nearOut:p.farOut)));
      ctx.save(); ctx.translate(s*40-yaw*10,-26);
      ctx.scale(s*(1-.58*s*yaw*(1-flight)),1);
      ctx.rotate(frontWingAngle(p,s));
      const tx = (back ? -28 : -9) * (1 - spread) + flight * p.beatPower * Math.sin(p.wingFlap - 0.65) * 12;
      const ty = 77 + spread * 17, inset = back ? -32 : -5;
      ctx.beginPath(); ctx.moveTo(0, -9);
      ctx.bezierCurveTo(26, -8, 34, 36, tx, ty);
      ctx.quadraticCurveTo(tx - 6, ty - 4, tx - 5, ty - 16);
      ctx.quadraticCurveTo(tx - 14, ty - 9, tx - 12, ty - 26);
      ctx.bezierCurveTo(inset - spread * 16, 39, inset - spread * 17, -6, 0, -9); ctx.closePath();
      ctx.strokeStyle = outline; ctx.lineWidth = 9; ctx.stroke(); ctx.fillStyle = pal.wing; ctx.fill(); ctx.clip();
      ctx.beginPath(); ctx.moveTo(-45, 35); ctx.quadraticCurveTo(-9, 57, 1, 34);
      ctx.quadraticCurveTo(12, 43, 32, 18); ctx.lineTo(36, 100); ctx.lineTo(-50, 100);
      ctx.fillStyle = pal.back; ctx.fill();
      ctx.strokeStyle = pal.crown; ctx.lineWidth = 3.6; ctx.beginPath();
      ctx.moveTo(-5, 16); ctx.quadraticCurveTo(5, 24, 12, 13);
      ctx.moveTo(-8, 27); ctx.quadraticCurveTo(0, 34, 7, 25); ctx.stroke(); ctx.restore();
    };
    if (back && p.rearLift > 0) {
      // 翘起时尾端从躯干下方向上翻，翼根仍覆盖两侧。
      ctx.save();
      const h = p.rearLift;
      ctx.globalAlpha *= h;
      ctx.translate(0,54-22*h);
      ctx.beginPath(); ctx.moveTo(-17,0);
      ctx.quadraticCurveTo(-22,-12,-17,-20);
      ctx.quadraticCurveTo(0,-25,17,-20);
      ctx.quadraticCurveTo(22,-12,17,0);
      ctx.strokeStyle=outline; ctx.lineWidth=6; ctx.stroke();
      ctx.fillStyle=pal.back; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0,-20); ctx.lineTo(0,-11);
      ctx.strokeStyle=pal.crown; ctx.lineWidth=3; ctx.stroke();
      ctx.restore();
    }
    for(const s of sides)if(s!==p.gripSide)paintWing(s);

    ctx.save(); ctx.translate(hx, hy); ctx.rotate(angle);
    ctx.save(); ellipse(ctx, 0, 0, 46, 38); ctx.clip();
    ctx.beginPath(); ctx.moveTo(-50, back ? 1 : 4);
    if (back) ctx.bezierCurveTo(-32, 30, 32, 30, 50, 1);
    else ctx.bezierCurveTo(-26, -23, 26, -23, 50, 4);
    ctx.lineTo(50, -45); ctx.lineTo(-50, -45); ctx.fillStyle = pal.crown; ctx.fill(); ctx.restore();
    if (!back) {
      const r = 8.4 * Math.min(1.45, p.eyeScale || 1), blink = clamp01(p.eyeBlink), focus = clamp01(p.fierce || 0);
      for (const s of sides) {
        ctx.save(); ctx.translate(s*22+gaze*1.5+face*14,-2);
        ctx.scale(Math.max(.02,1-ramp(s*face,.42,.94)),1); ctx.strokeStyle = outline;
        if (blink > 0.72) {
          ctx.lineWidth = 6.4; ctx.beginPath(); ctx.moveTo(-8.5, 1); ctx.quadraticCurveTo(0, 7, 8.5, 1); ctx.stroke();
        } else {
          ctx.scale(1, 1 - blink * 0.75);
          ellipse(ctx, 0, 0, r + 3.8, r + 3.8); ctx.fillStyle = outline; ctx.fill(); ctx.clip();
          ellipse(ctx, 0, 0, r, r); ctx.fillStyle = pal.eyeIris; ctx.fill();
          const pupil = (gaze * 0.31 - s * 0.08) * r;
          ellipse(ctx, pupil, 0.4, r * 0.5, r * 0.5); ctx.fillStyle = pal.eyePupil; ctx.fill();
          ellipse(ctx, pupil - r * 0.27, -r * 0.31, r * 0.24, r * 0.24); ctx.fillStyle = "#fff"; ctx.fill();
          if (focus > 0) {
            ctx.scale(s, 1);
            const lid = -r - 7 + (r * 0.96 + 7) * focus;
            ctx.beginPath(); ctx.moveTo(-20, lid); ctx.lineTo(20, lid - r * focus * 0.9);
            ctx.lineTo(20, -24); ctx.lineTo(-20, -24); ctx.fillStyle = pal.belly; ctx.fill();
            ctx.lineWidth = 4.8; ctx.stroke();
          }
        }
        ctx.restore();
      }
      ctx.translate(26*face,0);
      ctx.rotate(-1.19*face);
      ctx.scale(1,1+1.1*Math.abs(face));
      const gape = clamp01(p.beakOpen);
      ctx.strokeStyle = outline; ctx.lineWidth = 7;
      const width=9+3*gape, upper=21-15*gape, lower=21+16*gape;
      ctx.beginPath();ctx.moveTo(-width,6);ctx.lineTo(width,6);
      ctx.quadraticCurveTo(width-1,lower-7,0,lower);
      ctx.quadraticCurveTo(1-width,lower-7,-width,6);
      ctx.closePath();ctx.stroke();ctx.fillStyle=pal.beakLower;ctx.fill();
      if (gape>.02) {
        ctx.save();
        ctx.clip();
        const floor=lower-6*gape;
        ctx.fillStyle='#f4a19d';
        ctx.beginPath();ctx.moveTo(-width+1,5);
        ctx.lineTo(width-1,5);
        ctx.quadraticCurveTo(width-2,floor-3,0,floor);
        ctx.quadraticCurveTo(2-width,floor-3,1-width,5);
        ctx.fill();ctx.clip();
        ellipse(ctx,0,floor-1,6*gape,7*gape);
        ctx.fillStyle='#ffc4b9';ctx.fill();ctx.restore();
      }
      ctx.beginPath(); ctx.moveTo(-10-gape,3-gape*3);
      ctx.quadraticCurveTo(0,-6-gape*4,10+gape,3-gape*3);
      ctx.lineTo(0,upper);ctx.closePath();ctx.stroke();ctx.fillStyle=pal.beak;ctx.fill();
      // 嘴里的猎物：横着叼在喙上
      if (p.prey) {
        ctx.save();
        ctx.translate(0, 18); ctx.rotate(0.15 + (p.prey.wiggle || 0) * 0.1);
        ctx.scale(0.85, 0.85);
        drawPrey(ctx, Object.assign({}, p.prey, { angle: 0 }), pal, true);
        ctx.restore();
      }
    }
    ctx.restore();
    if (back) plumes();
    if(p.gripSide)paintWing(p.gripSide);
    ctx.restore();
  }

  // 关键帧叠加：tweaks.__keys[anim] = [{t:0..1, pose:{...}}, ...]；在两个关键帧之间线性插值覆盖 pose 字段
  // 稀疏通道各自寻找左右关键帧，不让中间的眨眼打断翅膀轨道。
  function alignBill(pose, animation, k, liftPixels, drawSize) {
    const blend = animation === 'hunt-strike' ? U.ease.inOut(U.clamp((k - 0.29) / 0.43, 0, 1))
      : animation === 'hunt-eat' ? 1 - U.ease.inOut(U.clamp(k / 0.22, 0, 1)) : 0;
    if (!blend) return;
    const lift = (liftPixels * 178 / drawSize + contactTip.y) * blend;
    pose.headDX -= 2 * lift * Math.sin(pose.tilt);
    pose.headDY -= 2 * lift * Math.cos(pose.tilt);
  }
  function sampleKeyframes(anim, prog) {
    const keys=globalThis.NH_TWEAKS?.__keys?.[anim];
    const out={};
    if(!Array.isArray(keys)||!keys.length) return out;
    const p=Number.isFinite(prog)?clamp01(prog):0;
    const channels=new Map();
    for(const frame of keys){
      if(!Number.isFinite(frame?.t)) continue;
      for(const [key,value] of Object.entries(frame.pose||{})){
        if(!Number.isFinite(value)||key==="__proto__") continue;
        if(!channels.has(key)) channels.set(key,{});
        const pair=channels.get(key);
        if(frame.t<=p&&(!pair.left||pair.left.t<=frame.t)) pair.left=frame;
        if(frame.t>p&&(!pair.right||pair.right.t>=frame.t)) pair.right=frame;
      }
    }
    for(const [key,{left,right}] of channels){
      if(!left||!right){out[key]=(left||right).pose[key];continue;}
      const k=(p-left.t)/(right.t-left.t);
      const t = left.ease === "hold" ? 0 : left.ease === "smooth" ? k*k*(3-2*k)
        : left.ease === "in" ? k*k : left.ease === "out" ? k*(2-k) : k;
      out[key]=left.pose[key]+(right.pose[key]-left.pose[key])*t;
    }
    return out;
  }
  function applyKeyframes(anim, prog, pose) {
    const tw = (turns[anim] || globalThis.NH_TWEAKS?.__clips?.[anim]) && !globalThis.NH_TWEAKS?.__keys?.[anim]?.length
      ? globalThis.NH_TWEAKS?.[anim] || {} : sampleKeyframes(anim,prog);
    for(const [key,value] of Object.entries(tw)){
      const prop=key==="bobMul"?"bob":key==="legMul"?"legPhase":key==="hopAdd"?"hop":key;
      if(/^pin\d{1,3}[XY]$/.test(key)){pose[key]=U.clamp(value,-40,40); continue}
      if(!Number.isFinite(pose[prop])) continue;
      if(["bobMul","legMul","squashX","squashY","eyeScale"].includes(key)) pose[prop]*=value;
      else pose[prop]+=value;
      if(["eyeBlink","fierce","beakOpen","dangle"].includes(prop)) pose[prop]=clamp01(pose[prop]);
      if(prop==="lookX") pose[prop]=U.clamp(pose[prop],-1,1);
      if(["squashX","squashY","eyeScale"].includes(prop)) pose[prop]=U.clamp(pose[prop],.5,2);
    }
    return pose;
  }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  function pace(t, integrated=false) {
    const sample = (a,b) => {
      if (!integrated) return ramp(t,a,b);
      const u = clamp01((t-a)/(b-a));
      return (b-a)*u**3*(1-.5*u)+Math.max(0,t-b);
    };
    return (integrated ? t : 1)-.72*(sample(.65,1.1)-sample(1.22,1.66))+.17*(sample(1.6,1.9)-sample(2.12,2.45));
  }

  // 只在指针真正移动时计速。桌面轮询可能跨好几帧才送来一个样本。
  function trackPointer(m, x, y, now, distance, crown) {
    const dx = x-m.x, dy = y-m.y, len = Math.hypot(dx,dy);
    if (m.at == null) { Object.assign(m,{x,y,at:now}); return; }
    if (len < 1) return;
    const elapsed = now-m.at;
    const speed = len / Math.max(.008, elapsed);
    if (elapsed > .24) {
      m.peek = dwellPose(elapsed); m.release = now;
    }
    if (distance < 240 && elapsed < .15 && speed > 720 && len > 6) {
      if (now-m.fast < .19 && dx*m.dx+dy*m.dy < -.45*len*m.len &&
          !(now-m.shake < .82)) m.shake = now;
      Object.assign(m,{ fast:now, dx, dy, len });
    }
    // 缓慢扫过头顶才蹭手。单击、静止挠下巴和按住拖动由输入层处理。
    if (crown && elapsed < .14 && speed < 480 && !(now-m.shake < .7)) {
      m.travel = (m.travel || 0) + len;
      if (m.travel >= 14 && !(now-m.stroke < .65)) {
        m.stroke = now; m.side = Math.sign(dx) || 1; m.travel = 0;
      }
    } else m.travel = 0;
    m.x = x; m.y = y; m.at = now;
  }

  function dwellPose(t) {
    return ramp(t,.24,.68)-ramp(t,1.22,1.88);
  }

  function pointerMotion(p, m, now, {focus, curiosity, retreat, dx, dy, shy}) {
    const pulse = (age,a,b,c) => ramp(age,0,a)-ramp(age,b,c);
    const shake = pulse(now-(m.shake ?? -10),.09,.17,.62);
    const stroke = (shy ? .36 : 1)*pulse(now-(m.stroke ?? -10),.17,.34,.66)*(1-shake);
    const lean = curiosity*(1-retreat)*(1-shake);
    const dwell = now-(m.at ?? now);
    const returning = (m.peek || 0)*(1-ramp(now-(m.release ?? -10),0,.24));
    const peek = lean*Math.max(dwellPose(dwell),returning);
    p.lookX = U.lerp(p.lookX,dx,focus*.86);
    p.headDY += 5*dy*focus + 7*stroke;
    p.headTilt += .12*dx*lean + .34*peek - .22*shake - .24*stroke*(m.side || 1);
    // 警觉的长颈与蹭手、避让互斥，按手势强度收颈。
    p.neckLift = U.lerp(p.neckLift,Math.min(.48,p.neckLift),shake);
    p.neckLift = U.lerp(p.neckLift,-.12,stroke);
    p.neckLift += .12*lean-.16*retreat+.21*peek-.32*shake;
    p.headDX += dx*(10*lean-14*retreat) + 13*stroke*(m.side || 1);
    p.bodyDX -= dx*(5*retreat+8*shake);
    p.crouch += .16*retreat+.44*shake+.19*stroke;
    p.wingLift += .65*shake; p.wingOut += .38*shake;
    p.crestSway += .9*shake; p.eyeBlink = Math.max(p.eyeBlink,.92*stroke);
  }

  // 可见线段变宽/缩窄时探看边缘，换窗时回望，失去支撑时先展翼找落点。
  function windowMotion(p, now, events) {
    const age = key => now - (events[key] ?? -10);
    const pulse = (key,peak,end) => ramp(age(key),0,peak)-ramp(age(key),peak,end);
    const drift = (events.drift || 0)*(1-ramp(age('move'),.06,.38));
    const resize = (events.resize || 0)*(1-ramp(age('size'),.08,.55));
    const change = pulse('change',.22,.81), lost = pulse('lost',.1,.47);
    const dock = pulse('dock',.12,.4);
    p.bodyDX -= 8*drift;
    p.tilt -= .12*drift; p.tailTilt += .21*drift;
    p.neckLift += .26*change - .18*resize;
    p.headTilt += .31*resize + .42*lost - .18*change;
    p.lookX = U.lerp(p.lookX,-.94,change);
    p.headDX -= 19*change;
    p.wingLift += .26*Math.abs(resize) + .19*lost;
    p.wingOut += .31*lost;
    p.crouch += .23*Math.abs(resize)+.31*dock;
    p.tailTilt += .23*dock;
  }

  // 低速追上后允许重新贴边，不必等窗口完全停住才收翼。
  function followPhase({ phase, dx, dy, speed, still, resting, moved }) {
    const gap = Math.hypot(dx,dy);
    if (phase === "glide" || phase === "land") {
      if (Math.abs(dx)<24 && (still || speed<145 || (phase === "land" && speed<230))) return "land";
      return "glide";
    }
    if (resting) return "carry";
    if (gap>27 || speed>360) return "glide";
    if (!moved && phase === "carry") return "carry";
    return Math.abs(dy)>Math.abs(dx) ? "carry" : "run";
  }

  function perchMotion(p, source, { phase, t, legPhase, moving, landing=0, carry=0, settle=1 } = {}) {
    if (source === "wall") {
      Object.assign(p,{legPhase:0,stride:0,legLift:0,hop:0,crouch:.59,bodyDX:-17,
        tilt:.08+.07*carry,nearLift:-.31+.09*carry,wingLift:.012+.07*carry,
        tailTilt:1.22,neckExtend:.02,neckLift:.12+.15*carry,faceSquash:1});
      return;
    }
    if (phase === "glide" || phase === "land") {
      Object.assign(p, poseTarget("fly",t,{hover:true,landing}));
      p.beatPower *= .18+.65*landing;
      p.legTrail = .65*(1-landing);
      p.fly *= 1-landing;
      return;
    }
    if (phase === "run") Object.assign(p, poseTarget("walk",t,{legPhase,moving,running:true}));
    if (phase === "carry") {
      p.crouch += .32; p.stride = p.legPhase = p.legLift = p.hop = 0; p.tailTilt += .22;
    }
    if (source === "bottom") { p.crouch += .17; p.tailTilt += .12; }
    if (settle >= 0 && settle < 1) {
      const shake = Math.sin(settle*Math.PI);
      p.wingLift += .52*shake; p.tilt += .09*shake*Math.sin(settle*21);
    }
  }

  // 不改变触水帧：策略差异只作用于准备、弹射途中。
  function huntMotion(p, anim, plan, k) {
    if (anim === "hunt-watch" && plan?.watch === "stalk") {
      const lean = 1-ramp(k,.88,1);
      p.neckExtend += .34*lean; p.crouch += .23*lean; p.headDY += 6*lean;
    }
    if (anim !== "hunt-strike") return;
    const pulse = Math.sin(Math.PI * clamp01(k/.72));
    if (plan?.strike === "dive") {
      p.tilt += .26*pulse; p.wingOut += .78*pulse; p.wingLift += .55*pulse;
    } else if (plan?.strike === "skim") {
      p.neckExtend += .64*pulse; p.crouch += .3*pulse; p.tailTilt += .4*pulse;
    }
  }

  // 投喂先让抛入粒子飞到嘴边。无分段吞咽事件的食物沿用原进度。
  function heldPrey(anim, food, size, t, durationMs) {
    const fed = anim === 'eat_fed';
    if (!food || (fed && t < .28)) return null;
    const dur = durationMs/1000;
    const progress = fed ? (t/dur-.56)/.28 : (t/dur-.52)/.30;
    const turn = fed ? ((t-.28)/dur-.3)/.26 : (t/dur-.24)/.28;
    return { kind:food.id, scale:size > 1 ? 1.25 : 1, wiggle:t,
      progress:U.ease.inOut(clamp01(progress)), angle:(fed ? .25 : -.3)*Math.sin(Math.PI*clamp01(turn)) };
  }

  function swallowMotion(p, swallow, elapsedMs) {
    const u = U.clamp(elapsedMs/300,0,1), pulse = Math.sin(u*Math.PI);
    if (swallow.phase === "shake") {
      p.headDX += 16*Math.sin(u*19)*pulse; p.headTilt += .32*Math.sin(u*19)*pulse;
    } else if (swallow.phase === "gulp") {
      const power = swallow.part === 2 ? 1.4 : 1;
      p.neckLift += .27*pulse*power; p.headTilt -= .3*pulse;
      p.squashX += .08*pulse*power;
    } else if (swallow.phase === "satisfied") {
      p.eyeBlink = pulse; p.headDY += 8*pulse;
    }
    if (p.prey) {
      p.prey.scale = swallow.size > 1 ? 1.25 : 1;
      const half = swallow.size > 1 && swallow.part === 1;
      p.prey.progress = swallow.phase === "shake" ? 0 : swallow.phase === "satisfied" ? 1 :
        half ? u*.45 : U.lerp(swallow.part === 2 ? .45 : 0,1,u);
    }
  }

  // 用事件后的秒数采样水滴抛物线，预览倒拖时无需回放粒子队列。
  function drawSplash(ctx, x, y, age, landing, scale = 1) {
    if (age < 0 || age >= .56) return;
    const k = age/.56, count = landing ? 7 : 3;
    ctx.save(); ctx.translate(x,y); ctx.scale(scale,scale);
    ctx.strokeStyle = 'rgba(220,244,255,' + .9*(1-k) + ')'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(0,0,(landing ? 14 : 7)+44*k,3+8*k,0,0,TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(186,231,255,' + .94*(1-k) + ')';
    ctx.strokeStyle = 'rgba(66,149,196,' + .8*(1-k) + ')'; ctx.lineWidth = 1;
    for (let i=0; i<count; i++) {
      const dx = 2*i/(count-1)-1;
      const h = (landing ? 125 : 89) - 36*Math.abs(dx) - (i%3)*11;
      const dy = age*(225*age-h);
      if (dy > 0) continue;
      ctx.beginPath(); ctx.arc(dx*(5+72*age),dy-2,2+i%2,0,TAU); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawSwimmer(ctx, f, x, water, t, pal, scale = 1) {
    const s = scale * (f.size > 1 ? .69 : .51);
    ctx.save(); ctx.translate(x, water - f.height*scale);
    ctx.scale(f.dir*s,s); ctx.rotate(f.airborne ? f.angle : .07*Math.sin(t*5+f.id));
    ctx.scale(-1,1);
    drawPrey(ctx,{kind:f.kind, wiggle:f.airborne ? 0 : t*.27+f.id},pal,true);
    ctx.restore();
  }

  function reliefPose(p,kind,ms) {
    const screen = kind === 'poopScreen' || kind === 'poopImpact';
    const lift = screen ? ramp(ms,-500,-65)-ramp(ms,130,465)
                        : ramp(ms,-300,-30)-ramp(ms,65,335);
    p.tailTilt -= (screen ? 1.65 : .70)*lift;
    if (screen) {
      p.rearLift = lift;
      p.crouch += .56*lift;
      p.headDY += 3*lift;
      p.wingLift += .12*lift;
    }
  }

  // 固定释放点。落地前只根据经过时间计算高度，不再读取鸟的位置。
  function dropPoint(kind,x,y,size,dir,floor,width=0,height=0) {
    const impact = kind === 'poopImpact', screen = impact || kind === 'poopScreen';
    const scale = size/178, startY = y-(screen ? 65 : 109)*scale;
    const startX = screen ? x : x-dir*61*scale;
    const endY = floor-7, travel = Math.sqrt(Math.max(1,endY-startY)/810);
    if (!impact) return {kind,x:screen ? x : x-dir*78*scale,y:endY,startX,startY,travel,size:1};
    const radius = U.clamp(Math.min(width,height)*.19,45,172);
    return {kind,x:U.clamp(x,radius*1.4,width-radius*1.4),y:U.clamp(startY-radius*1.55,
      radius*1.15,height-radius*1.8),radius,startX,startY,travel:.245,size:1};
  }

  // 同一条不规则轮廓用于贴屏与落地，落地时压扁，保留浅色尿酸和灰绿色内芯。
  function splat(ctx,drip,ground=false) {
    ctx.lineJoin='round';ctx.lineCap='round';
    ctx.fillStyle='#f9f7e9';ctx.strokeStyle='#222633';ctx.lineWidth=ground ? .21 : .052;
    const lobe = new Path2D('M-.81 -.14 Q-1.34 -.65 -.73 -.47 Q-.48 -.35 -.52 -.76 Q-.46 -1.15 -.21 -.78 Q-.03 -.49 .22 -.81 Q.47 -1.02 .46 -.65 Q.42 -.39 .91 -.57 Q1.29 -.59 .88 -.28 Q.61 -.04 1.11 .11 Q1.48 .36 .86 .33 Q.6 .28 .67 .68 Q.65 1.01 .37 .69 Q.08 .49 -.12 .82 Q-.44 1.1 -.55 .59 Q-.6 .29 -1.02 .48 Q-1.41 .52 -.98 .15 Q-.61 -.01 -.81 -.14Z');
    ctx.stroke(lobe);ctx.fill(lobe);
    for (const [x,y,r] of [[-1.2,-.59,.084],[.85,-.82,.058],[1.32,-.28,.09],[-.93,.76,.052]]) {
      ellipse(ctx,x,y,r,r*.94);ctx.stroke();ctx.fill();
    }
    if (drip>0) for (const [x,len,w] of [[-.34,.73,.107],[.54,.38,.064],[-.79,.27,.04]]) {
      ctx.beginPath();ctx.moveTo(x,.12);ctx.lineTo(x,.36+len*drip);
      ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=w*2;ctx.stroke();
      ctx.strokeStyle='#222633';
    }
    ctx.fillStyle='#a0a182';
    ctx.fill(new Path2D('M-.51 -.16 Q-.26 -.55 .05 -.36 Q.5 -.37 .46 -.06 Q.75 .26 .27 .32 Q-.19 .56 -.43 .23 Q-.68 .1 -.51 -.16'));
    ctx.fillStyle='#5b6153';
    ctx.fill(new Path2D('M-.33 -.1 Q-.04 -.38 .18 -.17 Q.52 .05 .16 .15 Q-.27 .33 -.33 -.1'));
    ctx.fillStyle='#fff';ellipse(ctx,-.3,-.48,.17,.064,-.45);ctx.fill();
    ellipse(ctx,.41,-.27,.065,.052);ctx.fill();
  }

  function drawDrop(ctx,p,age,alpha=1) {
    const impact = p.kind === 'poopImpact', screen = p.kind === 'poopScreen';
    const k = p.travel ? clamp01(age/p.travel) : 1;
    const elapsed = age-(p.travel||0);
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (k<1) {
      // 前端加速、尾部滞后断开。飞行释放后不再引用身体坐标。
      const point = t => [U.lerp(p.startX,p.x,t),U.lerp(p.startY,p.y,impact ? t : .32*t+.68*t*t)];
      const r = impact ? 3+p.radius*.62*k**4 : (screen ? 3+8*k : 4)*p.size;
      const [x,y] = point(k);
      ctx.lineCap='round';
      for (const edge of [true,false]) {
        ctx.strokeStyle=ctx.fillStyle=edge?'#202533':'#fbfaeb';
        const pad=edge ? Math.max(1.5,r*.06) : 0;
        for(let j=0;j<10;j++){
          const u=j/10, tail=Math.max(0,k-.54*(1-.65*k));
          ctx.beginPath();ctx.moveTo(...point(U.lerp(tail,k,u)));
          ctx.lineTo(...point(U.lerp(tail,k,u+.1)));
          ctx.lineWidth=2*(pad+1+r*u*u*.73);ctx.stroke();
        }
        ellipse(ctx,x,y,r+pad,r*1.12+pad);ctx.fill();
      }
      ctx.fillStyle='#fff';ellipse(ctx,x-r*.3,y-r*.46,r*.23,r*.13);ctx.fill();
    } else if (impact) {
      const slide=ramp(elapsed,.44,4.35), grow=ramp(elapsed,0,.084);
      const radius=p.radius*(.65+.46*grow-.11*ramp(elapsed,.084,.27));
      ctx.globalAlpha*=1-ramp(elapsed,3.05,4.24);
      ctx.translate(p.x,p.y);
      ctx.scale(radius,radius);
      ctx.fillStyle='rgba(251,249,231,.45)';
      for (const [x,w] of [[-.35,.32],[.12,.45],[.49,.19]]) {
        ctx.beginPath();ctx.roundRect(x-w/2,-.35,w,.43+slide*2.1,w/2);ctx.fill();
      }
      ctx.translate(0,slide*2.1);
      splat(ctx,ramp(elapsed,.16,2.6));
    } else {
      ctx.translate(p.x,p.y);
      const spread=p.kind ? ramp(elapsed,0,.11) : 1;
      ctx.scale((5+10*spread)*p.size,(8-3*spread)*p.size);
      splat(ctx,0,true);
    }
    ctx.restore();
    return !impact && k===1;
  }

  return { wallFoot, reliefPose, dropPoint, drawDrop, gripAt,gripPose,suspend, model, clipPose, pace, trackPointer, pointerMotion, windowMotion, footLift, wallOrigin, followPhase, perchMotion, heldPrey, swallowMotion, huntMotion, drawSplash, drawSwimmer, turnPose, turns, turnKey, turnDuration, drawTurn, headAnchor, billTip, strikeReach, draw, drawFrontBack, drawPrey, basePose, poseTarget, lerpPose, applyKeyframes, sampleKeyframes, alignBill };
});
