// 动作预览面板：逐个播放每个状态的动画，方便观察 / 调整姿态。
// 与正式渲染层共用 HeronArt（同一个姿态函数），只是把物理和流程简化成「可重播的演示」。
(function () {
  'use strict';
  const { Util: U, HeronArt } = window.NH;
  const species = window.NH.DATA.species;
  const STATES = window.NH.DATA.states.states;
  const pal = species.palette;

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const info = document.getElementById('info');

  let W = 0, H = 0, DPR = 1;
  let PET_SIZE = 187.5;
  let groundY = 0, cx = 0;
  let cur = { key: 'idle', label: '发呆', anim: 'idle', dur: 4000, t0: performance.now(), loop: true, special: null, mood: null };
  let speed = 1, loopOn = true;
  let curPose = HeronArt.basePose();
  let impact = 0, impactVel = 0;
  let last = 0, dust = [];

  // ---- 骨骼 / 关键帧编辑器 ----
  let skeletonMode = false, skPlaying = true, skFrac = 0;
  let lastFacing = -1, lastPetX = 0, lastPetY = 0, lastDurMs = 2000;
  const rig = {};
  let mirrored=false;
  let skHandles = {}, skDrag = null;

  // ---- 动画参数微调（与桌宠窗口共享，存 userData/tweaks.json） ----
  const TUNER = [
    { k: 'gain', label: '上身幅度(×)', min: 0, max: 1.5, step: 0.05, mul: true },
    { k: 'dur', label: '时间轴(ms)', min: 150, max: 9000, step: 50, mode: 'dur' },
    { k: 'tilt', label: '身体倾斜', min: -0.9, max: 0.9, step: 0.02, add: true },
    { k: 'crouch', label: '下蹲', min: -0.5, max: 1.2, step: 0.02, add: true },
    { k:'neckX', label:'颈部横移', min:-34, max:34, step:0.1, add:true },
    { k:'neckY', label:'弯曲高度', min:-36, max:36, step:0.1, add:true },
    { k:'nearLift', label:'近翼角度', min:-1.65, max:1.65, step:0.01, add:true },
    { k:'farLift', label:'远翼角度', min:-1.65, max:1.65, step:0.01, add:true },
    { k:'nearOut', label:'近翼展开', min:-1, max:1, step:0.01, add:true },
    { k:'farOut', label:'远翼展开', min:-1, max:1, step:0.01, add:true },
    { k:'footAX', label:'后脚横移', min:-32, max:32, step:0.1, add:true },
    { k:'footAY', label:'后脚高度', min:-36, max:36, step:0.1, add:true },
    { k:'footBX', label:'前脚横移', min:-32, max:32, step:0.1, add:true },
    { k:'footBY', label:'前脚高度', min:-36, max:36, step:0.1, add:true },
    { k: 'neckBend', label: '颈部 S 弯', min: -44, max: 44, step: 1, add: true },
    { k: 'neckLift', label: '脖子竖起', min: -2.8, max: 2.8, step: 0.02, add: true },
    { k: 'neckExtend', label: '脖子前伸', min: -0.8, max: 1.3, step: 0.02, add: true },
    { k: 'headDX', label: '头前后', min: -30, max: 30, step: 1, add: true },
    { k: 'headDY', label: '头上下', min: -45, max: 45, step: 1, add: true },
    { k: 'headTilt', label: '歪头', min: -0.9, max: 0.9, step: 0.02, add: true },
    { k: 'squashX', label: '压扁X(×)', min: 0.6, max: 1.5, step: 0.01, mul: true },
    { k: 'squashY', label: '压扁Y(×)', min: 0.55, max: 1.6, step: 0.01, mul: true },
    { k: 'lookX', label: '视线', min: -1, max: 1, step: 0.05, add: true },
    { k: 'eyeScale', label: '眼睛大小(×)', min: 0.5, max: 1.8, step: 0.02, mul: true },
    { k: 'eyeBlink', label: '闭眼', min: -0.5, max: 1, step: 0.05, add: true },
    { k: 'beakOpen', label: '张嘴', min: -0.6, max: 1, step: 0.05, add: true },
    { k: 'fierce', label: '凶狠', min: -1, max: 1, step: 0.05, add: true },
    { k: 'wingLift', label: '双翼抬起', min: -0.4, max: 1.2, step: 0.02, add: true },
    { k: 'wingOut', label: '双翼展开', min: -0.4, max: 1.2, step: 0.02, add: true },
    { k: 'tailTilt', label: '尾巴', min: -0.6, max: 0.8, step: 0.02, add: true },
    { k: 'hopAdd', label: '身体抬高', min: -30, max: 30, step: 1, add: true },
    { k: 'legLift', label: '收腿', min: -0.4, max: 1.2, step: 0.02, add: true },
    { k: 'bodyDX', label: '身体横移', min: -20, max: 20, step: 1, add: true },
    { k: 'dangle', label: '悬垂', min: 0, max: 1, step: 0.05, add: true },
    { k: 'bobMul', label: '起伏(×)', min: 0, max: 3, step: 0.1, mul: true },
    { k: 'legMul', label: '步频(×)', min: 0, max: 3, step: 0.1, mul: true },
  ];
  let tweaks = {};
  let saveTimer = null;
  const $ = id => document.getElementById(id);
  const undo = [], redo = [];
  let clipboard = null, lastSaved, pending = false, loadFailed = false;
  const snapshot = () => ({ key: cur.key, t: skFrac, json: JSON.stringify(tweaks) });
  function remember(before) {
    if (before.json === JSON.stringify(tweaks)) return;
    undo.push(before); if (undo.length > 80) undo.shift(); redo.length = 0;
    updateButtons();
  }
  function restore(from, to) {
    if (!from.length) return;
    to.push(snapshot()); const state = from.pop();
    tweaks = JSON.parse(state.json); window.NH_TWEAKS = tweaks;
    libraryClips(); play(state.key); seek(state.t); pushTweaks();
  }
  function flush() {
    if(loadFailed||!pending)return;
    if(!window.NHShell?.setTweaks){$("saveState").textContent="仅预览";return;}
    pending = false;
    const json = JSON.stringify(tweaks); if (json === lastSaved){$("saveState").textContent="已保存";return;}
    try {
      return Promise.resolve(window.NHShell.setTweaks(json)).then(() => { lastSaved = json; if(!pending)$("saveState").textContent="已保存"; })
        .catch(saveFailed);
    } catch { saveFailed(); }
  }
  function saveFailed() { $("saveState").textContent="保存失败"; pending = true; $("status").textContent = "同步失败，请复制 JSON 备份"; }
  window.addEventListener("beforeunload", flush);
  function pushTweaks() {
    window.NH_TWEAKS = tweaks; pending = true; $("saveState").textContent=loadFailed?"只读":"保存中";
    clearTimeout(saveTimer); saveTimer = setTimeout(flush, 80);
    syncJsonBox();
  }
  const frames = () => cur.special ? [] : tweaks.__keys?.[cur.anim] || [];
  const at = t => frames().find(k => Math.abs(k.t - t) < 1e-7);
  const autoKey = () => !cur.special && (cur.clip || cur.turn || skeletonMode || frames().length > 0);
  function sample(t) {
    const ks = frames();
    if(cur.clip&&!ks.length)return {};
    if (!ks.length) { const { dur, ...pose } = tweaks[cur.anim] || {}; return pose; }
    return { ...HeronArt.sampleKeyframes(cur.anim,t) };
  }
  function put(pose,only) {
    if(cur.clip)return putClip(pose,only);
    // 新通道必须有中性锚点，否则实机的首尾保持会改变之前的所有姿态。
    const ks = frames();
    for (const p of TUNER) {
      if (p.k === "gain" || p.k === "dur" || ks.some(k => Number.isFinite(k.pose?.[p.k]))) continue;
      const neutral = p.mul ? 1 : 0;
      if (!ks.length) pose[p.k] ??= neutral;
      else if (p.k in pose) for (const k of ks) (k.pose ||= {})[p.k] = neutral;
    }
    // 首次局部编辑保留原有整段偏移，首尾自然回到原姿态。
    if (!ks.length) {
      const {dur, ...base} = tweaks[cur.anim] || {};
      for (const p of TUNER) {
        if (p.k !== "gain" && p.k !== "dur") base[p.k] ??= p.mul ? 1 : 0;
      }
      for (const t of [0,1]) if (Math.abs(t-skFrac)>1e-7) ks.push({ t, pose:{...base}, ease:"smooth" });
    }
    const key = at(skFrac);
    if (key) key.pose = pose;
    else {
      ks.push({ t: skFrac, pose, ease:"smooth" }); ks.sort((a,b) => a.t - b.t);
      (tweaks.__keys ||= {})[cur.anim] = ks;
    }
  }
  function syncJsonBox() {
    if (document.activeElement !== $("t-json")) $("t-json").value = JSON.stringify(autoKey() ? sample(skFrac) : tweaks[cur.anim] || {}, null, 1);
  }
  function editPose(pose,only) {
    if (autoKey()) { put(pose,only); refreshKeyList(); }
    else tweaks[cur.anim] = pose;
    pushTweaks();
  }
  function buildTuner() {
    syncDIY();
    const list = $("t-list"); list.innerHTML = "";
    $("t-for").textContent = cur.special ? "流程演示 · 请选单个动作编辑" : autoKey() ? "◆ 自动写帧" : "整段微调";
    $("t-jsondet").hidden = $("t-reset").disabled = !!cur.special;
    if (cur.special) return;
    const values = sample(skFrac);
    for (const p of TUNER) {
      if(cur.clip && p.k==="gain")continue;
      const duration = p.k === "dur";
      const def = duration ? cur.baseDur : p.mul ? 1 : 0;
      const val = p.k === "gain" ? (tweaks.__motion?.[cur.anim] ?? 1) : duration ? cur.dur : values[p.k] ?? def;
      const row = document.createElement("label"); row.className = "t-row";
      row.innerHTML = `<span class="t-name">${p.label}</span><input type="range"><input class="t-num" type="number">`;
      const [slider,num] = row.querySelectorAll("input");
      for (const el of [slider,num]) Object.assign(el,{ min:p.min, max:Math.max(p.max,def), step:p.step, value:val });
      let before;
      function change(v) {
        if (!Number.isFinite(v)) return;
        before ||= snapshot();
        v = U.clamp(v,p.min,Number(num.max)); slider.value = num.value = v;
        if (p.k === "gain") {
          (tweaks.__motion ||= {})[cur.anim] = v;
          pushTweaks();
        } else if (duration || !autoKey()) {
          const tw = tweaks[cur.anim] ||= {};
          if (Math.abs(v-def)<1e-7) delete tw[p.k]; else tw[p.k] = v;
          if (duration) cur.dur = v;
          pushTweaks();
        } else {
          pause(); editPose({ ...sample(skFrac), [p.k]:v },[p.k]);
        }
      }
      function commit() { if (before) remember(before); before = null; }
      slider.oninput = () => change(slider.valueAsNumber); slider.onchange = commit;
      num.onchange = () => { change(num.valueAsNumber); commit(); };
      list.appendChild(row);
    }
    syncJsonBox();
  }
  function mutate(fn) {
    pause(); const before = snapshot(); fn(); remember(before);
    cur.dur = tweaks[cur.anim]?.dur || cur.baseDur || cur.dur;
    pushTweaks(); refreshKeyList(); buildTuner();
  }
  function setupTuner() {
    $("t-reset").onclick = () => mutate(() => {
      for (const id of new Set([cur.anim,cur.key])) {
        delete tweaks[id]; if (tweaks.__motion) delete tweaks.__motion[id]; if (tweaks.__keys) delete tweaks.__keys[id];
      }
    });

    $("t-resetall").onclick = () => { if (confirm("重置所有内置动作？保留我的动作和模型设置。")) mutate(() => {
      for(const group of [tweaks,tweaks.__keys,tweaks.__motion]) for(const k of Object.keys(group||{})) if(!k.startsWith("__")&&!custom(k)) delete group[k];
    }); };
    $("t-copy").onclick = async () => {
      try { await navigator.clipboard.writeText(JSON.stringify(tweaks,null,1)); $("status").textContent = "已复制全部 JSON"; }
      catch { $("status").textContent = "剪贴板不可用"; }
    };
    $("t-apply").onclick = () => {
      try {
        const obj = JSON.parse($("t-json").value);
        if (!obj || typeof obj !== "object" || Array.isArray(obj) || Object.values(obj).some(v => !Number.isFinite(v)) ||
            ("dur" in obj && (autoKey() || obj.dur <= 0))) throw Error();
        mutate(() => editPose(obj));
      } catch { $("status").textContent = "请填写数值对象，帧内不含 dur"; }
    };
  }
  // ---- 菜单 ----
  const MIMIC = ['look', 'tilt', 'stretch', 'alert', 'beg', 'courtship'];
  const GROUPS = [
    { tag: '夜鹭拟态', items: MIMIC },
    { tag: '转身', items: Object.keys(HeronArt.turns) },
    { tag: '基础', items: ['idle', 'preen', 'call', 'walk', 'sleep', 'wake'] },
    { tag: '日常小动作', items: ['oneFoot','billTap','billWipe','wingReach', 'peerDown', 'skyWatch', 'nodOff', 'shoulderPreen'] },
    { tag: '原地小动作', items: ['ruffle', 'peck', 'shift', 'headShake', 'tailFlick', 'yawn'] },
    { tag:'抓取物理', items:['hold-front','hold-head','hold-foot','hold-footFront','hold-wing','hold-body','hold-tail'] },
    { tag: '互动', items: ['sequence-pointer','petted','chin', 'eat_fed', 'play', 'follow', 'held', 'poop', 'poopImpact', 'poopScreen', 'poopWalk', 'poopFly'] },
    { tag: '窗口停靠', items: ['climb','perch-top','perch-bottom','wall-left','wall-right','sequence-follow','sequence-window'] },
    { tag: '高阶', items: ['fly','fall', 'sequence-hunt', 'sequence-skim', 'sequence-dive', 'sequence-drop'] },
  ];
  const reliefClips = {
    poopImpact:{label:'冲屏喷溅',anim:'idle',dur:6100,at:1260},
    poopScreen:{label:'朝屏幕排便（轻）',anim:'idle',dur:2200,at:1260},
    poopWalk:{label:'边走边排便',anim:'walk',dur:3600,at:1800},
    poopFly:{label:'飞行中排便',anim:'fly',dur:4000,at:2000}
  };
  const EXTRA = {
    'hold-front':{label:'正面 · 提起左翼'},
    'hold-head':{label:'抓头 · 拉长脖子'},
    'hold-foot':{label:'抓脚 · 侧面倒挂'},
    'hold-footFront':{label:'抓脚 · 正面倒挂'},
    'hold-wing':{label:'抓翼 · 侧身悬挂'},
    'hold-body':{label:'托住身体'},
    'hold-tail':{label:'抓尾 · 前倾平衡'},
    'sequence-pointer': {label:'▶ 靠近 · 悬停 · 抚摸 · 快晃'},
    'chin': {label:'挠下巴 · 仰头蹭手'},
    'sequence-window': {label:'▶ 缩放 · 切窗 · 遮挡落地'},
    'wall-left': {label:'左边抓墙'}, 'wall-right': {label:'右边抓墙'},
    'perch-top': {label:'窗口顶边'}, 'perch-bottom': {label:'窗口底边'},
    'sequence-follow': {label:'▶ 跟窗（小跑→滑翔→落地抖羽）'},
    'sequence-hunt': {label:'▶ 守候 · 点啄 · 小鱼', watch:'wait', strike:'pick'},
    'sequence-skim': {label:'▶ 潜行 · 掠水 · 小鱼', watch:'stalk', strike:'skim'},
    'sequence-dive': {label:'▶ 潜行 · 俯冲 · 大泥鳅分两口', watch:'stalk', strike:'dive'},
    'sequence-drop': { label: '▶ 拎起 → 松手 → 落地', dur: 3000 },
  };

  const { meal } = window.NH.Hunting.createHunting([]);
  function labelOf(key) {
    if (HeronArt.turns[key]) return HeronArt.turns[key].label;
    if (reliefClips[key]) return reliefClips[key].label;
    if (EXTRA[key]) return EXTRA[key].label;
    if (key === 'eat_fed') return '吃投喂（嘴里叼鱼）';
    if (key === 'held') return '被拎起（钟摆晃腿）';
    const st = STATES[key] || STATES.forage.phases[key];
    if (st && st.label) return st.label;
    if (key === 'forage-watch') return '捕食·盯梢（末尾蓄力）';
    if (key === 'forage-strike') return '捕食·弹射出击';
    if (key === 'forage-eat') return '捕食·吞咽';
    return key;
  }

  // 仅由播放时钟推进，骨骼编辑、洋葱皮和倒拖不会触发声音。
  const soundtrack = window.HeronAudio.create();
  let cueTime = -1, previousPose = null;
  function resetSound(ms=-1) {
    soundtrack.stopAll?.();
    cueTime=ms;
    previousPose=null;
  }
  function syncSound(ms,pose,drop) {
    const from=cueTime, prev=previousPose;
    cueTime=ms;
    previousPose={legPhase:pose.legPhase,wingFlap:pose.wingFlap};
    if (!$('soundSync').checked || document.hidden || ms<=from) return;
    const {key,dur,meal,turn}=cur;
    const cue=(at,name)=>{if(from<at && at<=ms) soundtrack.play(name)};
    const repeat=(at,period,name,end=dur)=>{
      const n=Math.max(0,Math.floor((from-at)/period)+1);
      if(at+n*period<=end) cue(at+n*period,name);
    };
    if (cur.special==='grip') {
      cue(90,cur.voice);cue(dur-95,'perch');return;
    }
    if (cur.special==='hunt' || key==='forage-watch') {
      const start=window.NH.Leap.schedule(cur.special==='hunt'?2620:dur,()=>.5);
      if(start!=null) cue(start+window.NH.Leap.duration*1000,'ripple');
    }
    if (cur.special==='hunt') cue(2620+.72*480,'splash');
    if (meal) for(const step of meal) {
      if (step.phase==='satisfied') continue;
      cue((cur.special==='hunt'?3100:0)+step.at,step.phase==='gulp'?'gulp':'rustleOne');
    }
    if (drop) {
      const at=cur.at??600;
      cue(at,'spray');
      cue(at+1000*drop.travel,key==='poopImpact'?'splat':'plop');
      if(key==='poopImpact') cue(at+1750,'drip');
    }
    if(prev && pose.fly>.12 && pose.beatPower>.2 &&
       Math.sin(prev.wingFlap)>0 && Math.sin(pose.wingFlap)<=0) soundtrack.play('flapOne');
    if(prev && pose.stride>.1 && Math.floor(pose.legPhase/Math.PI)>Math.floor(prev.legPhase/Math.PI))
      soundtrack.play('step');
    if(turn) {cue(.35*dur,turn.air?'flapOne':'rustleOne');return}
    switch(key){
      case 'sleep':cue(880,'rustleOne');repeat(1640,4800,'snore');break;
      case 'wake':cue(.46*dur,'rustleOne');cue(.73*dur,'peep');break;
      case 'climb':repeat(0,10000/17,'grip');break;
      case 'wall-left':case 'wall-right':cue(0,'grip');cue(1210,'rustleOne');break;
      case 'perch-top':case 'perch-bottom':cue(0,'perch');break;
      case 'sequence-window':cue(2550,'flapOne');cue(2870,'land');break;
      case 'sequence-follow':cue(3080,'perch');cue(3230,'rustle');break;
      case 'sequence-drop':cue(0,'lift');cue(600+1000*Math.sqrt(300/2300),'land');break;
      case 'sequence-pointer':cue(2140,'purr');cue(3020,'rustleOne');break;
      case 'fly':case 'poopFly':cue(0,'flapOne');cue(.956*dur,'land');break;
      case 'fall':cue(dur-60,'land');break;
      case 'forage-strike':cue(.72*dur,'splash');break;
      case 'play':repeat(.86*720,720,'land');break;
      case 'peck':cue(.25*dur,'grip');cue(.75*dur,'grip');break;
      case 'preen':repeat(235,207,'rustleOne',2450);break;
      case 'courtship':repeat(1150,1900,'buzz');break;
      case 'beg':cue(180,'hungry');cue(1570,'hungry');break;
      case 'call':if(from<.4*dur && .4*dur<=ms) soundtrack.play('kwak',true);break;
      case 'chin':case 'held':case 'petted':case 'alert':cue(0,cur.voice);break;
      case 'idle':case 'look':case 'headShake':case 'tailFlick':case 'tilt':case 'shift':case 'stretch':
      case 'shoulderPreen':cue(.4*dur,'rustleOne');cue(.6*dur,'rustleOne');break;
      case 'wingReach':case 'peerDown':case 'skyWatch':case 'nodOff':
      case 'ruffle':case 'yawn':cue(.28*dur,cur.voice);break;
    }
  }

  const voices = {
    spray:'喷射', splat:'撞屏喷溅', plop:'落地溅开', drip:'滴落', step:'脚步', grip:'抓握',
    stretch:'抓头 · 上扬', upside:'抓脚 · 倒挂', wingGrip:'抓翼 · 扑腾', tailGrip:'抓尾 · 双啾', lift:'托起 · 低鸣',
    purr:'挠下巴 · 咕噜', land:'落地 · 轻扑', perch:'停窗 · 爪尖', ripple:'鱼跃 · 水滴', level:'升级 · 和弦',
    kwak:'夜鹭鸣叫', greet:'招呼', peep:'轻啾', hungry:'讨食', squawk:'惊叫', buzz:'求偶',
    gulp:'吞咽', splash:'水花', snore:'鼾声', rustle:'理羽', rustleOne:'轻擦羽毛', flap:'振翅', flapOne:'拍翅一次',
  };
  function buildControls() {
    for (const [id,label] of Object.entries(voices)) $('voices').appendChild(new Option(label,id));
    let audio;
    const sync=$('soundSync');
    sync.checked=false;
    try {
      const gain=localStorage.getItem('nh_volume');
      if(gain!==null) soundtrack.setVolume(Number(gain));
      sync.checked=localStorage.getItem('nh_studio_sound')==='1' && Number(gain??1)>0;
    } catch {}
    sync.onchange=()=>{
      try { localStorage.setItem('nh_studio_sound',sync.checked?'1':'0'); } catch {}
      resetSound(skFrac*cur.dur);
      if(sync.checked) {
        if(soundtrack.volume===0) soundtrack.setVolume(.7);
        soundtrack.resume();
      }
    };
    document.addEventListener?.('visibilitychange',()=>resetSound(skFrac*cur.dur));
    $('listen').onclick = () => {
      try {
        audio ||= window.HeronAudio.create();
        if (!audio.resume()) throw Error('Audio unavailable');
        audio.play($('voices').value);
      } catch { $('status').textContent = '无法试听，请检查音频输出'; }
    };
    for (const g of [...GROUPS,{ tag:"捕食", items:["forage-watch","forage-strike","forage-eat"] }]) {
      const group = document.createElement("optgroup"); group.label = g.tag;
      for (const key of g.items) group.appendChild(new Option(labelOf(key), key));
      $("actions").appendChild(group);
    }
    const library = $("library");
    for (const group of $("actions").children) {
      const section = document.createElement("details");
      const title = document.createElement("summary");
      title.textContent = group.label + "　" + group.children.length;
      section.append(title);
      section.open = library.children.length < 2;
      for (const option of group.children) {
        const row = document.createElement("button");
        row.dataset.key = option.value;
        row.textContent = row.title = option.textContent;
        row.onclick = () => play(option.value);
        section.append(row);
      }
      library.append(section);
    }
    $("search").oninput = e => {
      const q = e.target.value.trim().toLowerCase();
      for (const section of library.children) {
        let count = 0;
        for (const row of section.querySelectorAll("button")) {
          row.hidden = ![section.firstChild.textContent,row.title,row.dataset.key].join(" ").toLowerCase().includes(q);
          if (!row.hidden) count++;
        }
        section.hidden = !count;
        section.open = !!q || !!section.querySelector('[aria-current="true"]') || section === library.firstChild;
      }
      library.dataset.empty = !library.querySelector("button:not([hidden])");
    };
    $("zoom").onchange = () => { PET_SIZE = 1.5*parseInt($("zoom").value,10); };
    $("actions").onchange = e => play(e.target.value);
    $("restart").onclick = () => play(cur.key);
    $("sp").oninput = e => { speed = Number(e.target.value); $("spv").textContent = speed.toFixed(2) + "×"; };
    $("lp").onchange = e => { cur.loop = loopOn = e.target.checked; };
  }
  function play(key) {
    resetSound();
    for (const row of $("library").querySelectorAll("button")) {
      row.setAttribute("aria-current", String(row.dataset.key === key));
      if (row.dataset.key === key) row.parentElement.open = true;
    }
    $("actions").value = key; skFrac = 0; skPlaying = true; last = 0;
    const sound = STATES[key]?.sound || ({ sleep:'snore', ruffle:'rustle', 'forage-eat':'gulp',
      'forage-watch':'splash', 'forage-strike':'splash', 'sequence-hunt':'splash', 'sequence-drop':'squawk' })[key];
    const part={'hold-front':'wing','hold-footFront':'foot'}[key] || key.slice(5);
    const reaction=key.startsWith('hold-') ? window.HeronAudio.grips[part] : null;
    const voice = reaction || ({chin:'purr','sequence-drop':'land',held:'lift',wake:'peep',
      poop:'spray',poopScreen:'spray',poopImpact:'splat',poopWalk:'spray',poopFly:'spray',
      walk:'step',follow:'step',shift:'step',climb:'grip','wall-left':'grip','wall-right':'grip',
      'perch-top':'perch','perch-bottom':'perch','sequence-follow':'perch','sequence-window':'land',
      'sequence-pointer':'purr',fall:'land',play:'land',peck:'grip',yawn:'purr',stretch:'rustle',
      'sequence-hunt':'splash','sequence-skim':'splash','sequence-dive':'splash',
    })[key] || sound || (HeronArt.turns[key]?.air?'flap':'rustleOne');
    $('voices').value = voice;
    dust = []; impact = impactVel = 0;
    const now = performance.now();

    if (reliefClips[key]) {
      cur = {key,...reliefClips[key],special:'relief',loop:loopOn,t0:now};
    } else if(key.startsWith('hold-')){
      cur={key,anim:'held',label:labelOf(key),special:'grip',dur:3200,loop:loopOn,t0:now};
    }else if (custom(key)) {
      const clip=custom(key);
      cur={key,anim:key,clip,label:clip.name,dur:2000,baseDur:2000,loop:loopOn,t0:now};
    } else if (HeronArt.turns[key]) {
      const turn = HeronArt.turns[key];
      skeletonMode = false;
      cur = {key,turn,anim:key,label:turn.label,dur:turn.dur,baseDur:turn.dur,loop:loopOn,t0:now};
    } else if (key === 'sequence-pointer' || key === 'sequence-window' || key === 'chin') {
      const chin = key === 'chin';
      cur = {key,label:labelOf(key),anim:chin?'petted':'idle',dur:chin?2200:4000,loop:loopOn,special:key,t0:now};
    } else if (key === 'wall-left' || key === 'wall-right') {
      cur = {key,label:labelOf(key),anim:'idle',dur:4000,loop:loopOn,special:'wall',t0:now,baseDur:0};
    } else if (key.startsWith('perch-') || key === 'sequence-follow') {
      cur = {key,label:labelOf(key),anim:'idle',dur:4000,loop:loopOn,special:'perch',t0:now};
    } else if (EXTRA[key]?.strike) {
      cur = { key, label: labelOf(key), anim: 'hunt-watch', dur: 2620 + 480 + 2300 + 500, loop: loopOn, special: 'hunt', t0: now, baseDur: 0 };
    } else if (key === 'sequence-drop') {
      cur = { key, label: labelOf(key), anim: 'held', dur: 3000, loop: loopOn, special: 'drop', t0: now, baseDur: 0 };
      dust = [];
    } else if (key.startsWith('forage-')) {
      const ph = key.split('-')[1];
      const dur = ph === 'watch' ? 3600 : ph === 'strike' ? 480 : 2300;
      cur = { key, label: labelOf(key), anim: 'hunt-' + ph, dur, loop: loopOn, special: null, phase: ph, t0: now, baseDur: dur };
      dust = [];
    } else {
      const st = STATES[key] || {};
      const dur = Array.isArray(st.duration) ? st.duration[1] : (typeof st.duration === 'number' ? st.duration : 3000);
      let d0 = key === 'held' ? 3000 : st.previewMs || dur;
      const b0 = d0;
      if (tweaks[key] && tweaks[key].dur && key !== 'held') d0 = tweaks[key].dur;
      cur = { key, label: labelOf(key), anim: key, dur: d0, loop: loopOn, special: null, t0: now, baseDur: b0 };
    }
    if (!cur.special) cur.dur = tweaks[cur.anim]?.dur || cur.baseDur;
    if (cur.special === 'hunt' || cur.phase === 'eat' || key === 'eat_fed') {
      const large = key === 'sequence-dive';
      cur.food = {id:large ? 'loach' : 'fish', aquatic:true, size:large ? 2 : 1};
      cur.meal = meal(cur.food);
    }
    cur.voice=voice;
    buildTuner(); refreshKeyList();
  }

  // ---- 尺寸 ----
  function resize() {
    const box = document.getElementById('stageBox').getBoundingClientRect();
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(200, box.width); H = Math.max(200, box.height);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    groundY = H - 64; cx = W * 0.5;
  }
  window.addEventListener('resize', resize);

  // ---- 主循环 ----
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - (last || now)) / 1000));
    last = now;
    if (skPlaying) {
      skFrac += dt * speed * 1000 / cur.dur;
      if (skFrac >= 1) {
        if (loopOn) { resetSound(); skFrac %= 1; dust = []; cur._landed = false; }
        else { skFrac = 1; pause(); buildTuner(); }
      }
      updateTime();
    }
    const ms = skFrac * cur.dur;
    render(ms / 1000, ms, skPlaying ? dt * speed : 0, ms);
  }

  // 按绝对时间重建指针轨迹，倒拖不继承上一次播放的速度、冷却或悬停时间。
  function replayPointer(p,t) {
    const m = {};
    const path = [[0,300,0],[.55,94,0],[2.05,-25,-34],[2.16,-8,-34],[2.29,14,-34],
      [2.85,85,0],[3.01,-92,0],[3.1,98,0],[3.19,-72,0],[3.8,290,0]];
    let x = path[0][1], y = 0;
    for (const [at,u,v] of path) {
      if (at > t) {
        const k = U.ease.inOut((t-m.at)/(at-m.at));
        x = U.lerp(x,u,k); y = U.lerp(y,v,k); break;
      }
      x = u; y = v;
      HeronArt.trackPointer(m,x,y,at,Math.hypot(x,y),v < -24);
    }
    const focus = U.ease.inOut(U.clamp((300-Math.abs(x))/210,0,1));
    HeronArt.pointerMotion(p,m,t,{focus,curiosity:focus*U.ease.inOut(Math.min(1,t/.82)),
      retreat:0,dx:Math.tanh(x/120),dy:Math.tanh(y/135)});
    return {x:cx+x*PET_SIZE/112,y:groundY+(y-96)*PET_SIZE/112};
  }

  function replayWindow(p,t) {
    const ease = (start,end) => U.ease.inOut(U.clamp((t-start)/(end-start),0,1));
    const width = ease(.22,.9)-ease(1.03,1.53);
    const height = Math.min(96,H*.17);
    const fall = U.clamp((t-2.55)/.32,0,1);
    const air = ease(2.55,2.74)-ease(2.76,2.98);
    HeronArt.lerpPose(p,HeronArt.poseTarget('fall',t-2.55),air);
    HeronArt.windowMotion(p,t,{size:t,resize:Math.sin(Math.PI*ease(.22,.9))-Math.sin(Math.PI*ease(1.03,1.53)),
      change:1.62,lost:2.55,dock:2.87});
    const y = groundY-height;
    ctx.save(); ctx.strokeStyle = '#39869e'; ctx.lineWidth = 2;
    ctx.strokeRect(cx-120,y,215+96*width,height+20);
    const cover = ease(2.15,2.55);
    ctx.fillStyle = '#acccdf';
    ctx.fillRect(cx+220-228*cover,y-36,240,height+64);
    ctx.strokeRect(cx+220-228*cover,y-36,240,height+64);
    ctx.restore();
    return {x:cx-12+48*width,y:y+height*fall*fall};
  }

  function render(t, tMs, dt, now, ghost = false) {
    if (!ghost) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    }

    // 演示用的场景元素
    let anim = cur.anim, durMs = cur.dur, animT = t, petX = cx, petY = groundY, facing = -1;
    let pondX = cx + 64;
    let mood = cur.key === 'petted' ? 'heart' : null;
    const scale = PET_SIZE/112, water = groundY - 15*scale;

    if(cur.special==='grip'){
      const front=['hold-front','hold-footFront'].includes(cur.key), part=cur.key==='hold-front'?'wing':cur.key.slice(5);
      const start=HeronArt.basePose();
      const points={foot:[-11,0],footFront:[19,0],head:[26,-172],wing:front?[-45,-110]:[-40,-124],body:[39,-103],tail:[-84,-120]};
      const [x,y]=points[part],g=HeronArt.gripAt(start,x,y,front);
      const lift=(g.part==='foot'?265:105)*PET_SIZE/178;
      const f=front?1:-1, scale=PET_SIZE/178;
      const ease=z=>U.ease.inOut(U.clamp(z,0,1));
      const travel=z=>90*Math.sin(4*z)*(ease(z/.5)-ease((z-1.62)/.7));
      const up=z=>ease(z/.5)-ease((z-2.6)/.6);
      const n=Math.max(1,Math.ceil(t*60)),sampleDt=t/n;
      let pose=start,pin={x,y};
      for(let i=1;i<=n;i++){
        const z=i*sampleDt, vx=(travel(z)-travel(z-sampleDt))/Math.max(sampleDt,.001);
        g.lift=lift*up(z)/scale;g.clearance=g.lift;
        g.vy=-lift*(up(z)-up(z-sampleDt))/Math.max(sampleDt,.001)/scale;
        const held=HeronArt.gripPose(HeronArt.poseTarget('held',z,{speed:Math.abs(vx)}),g,z,Math.abs(vx));
        pose=HeronArt.lerpPose({...start},held,up(z));
        pin=HeronArt.suspend(pose,g,sampleDt,vx*f,0);

      }
      const gx=cx+x*scale*f+travel(t),gy=groundY-(HeronArt.footLift(PET_SIZE))+y*scale-lift*up(t);
      const ox=gx-pin.x*scale*f,oy=gy-pin.y*scale;
      if(front)HeronArt.drawFrontBack(ctx,ox,oy,PET_SIZE,pose,pal,false);
      else HeronArt.draw(ctx,ox,oy,PET_SIZE,f,pose,pal);
      ctx.save();ctx.beginPath();ctx.arc(gx,gy,6,0,Math.PI*2);ctx.fillStyle='#ffad3b';ctx.fill();ctx.strokeStyle='#593815';ctx.lineWidth=2;ctx.stroke();ctx.restore();
      if(!ghost && dt>0) syncSound(tMs,pose);
      info.textContent=cur.label+' · 橙点为抓取位置';return;
    }
    if (cur.special === 'hunt') {
      if (tMs < 2620) { anim = 'hunt-watch'; durMs = 2620; }
      else if (tMs < 3100) { anim = 'hunt-strike'; durMs = 480; animT = t-2.62; }
      else if (tMs < 5400) { anim = 'hunt-eat'; durMs = 2300; animT = t-3.1; }
      else { anim = 'idle'; durMs = 3000; animT = t-5.4; }
      facing = 1;
    } else if (cur.special === 'drop') {
      // 0–0.5s 被拎着（吊在高处晃）→ 松手 → 重力下落 + 弹跳 + 压缩 + 扬尘
      const T = tMs / 1000;
      facing = -1;
      if (T < 0.6) {
        anim = 'held'; durMs = 3000; animT = T; petY = groundY - 150; petX = cx + Math.sin(T * 5) * 10;
      } else if (T < 2.6) {
        const ft = T - 0.6;
        anim = 'fall'; durMs = 1000; animT = ft;
        const g = 2300, y0 = 150, v0 = 0;
        let y = 0.5 * g * ft * ft;
        if (y >= y0) {
          // 落地后的小弹跳
          const tb = Math.sqrt(2 * y0 / g);
          const vb = g * tb;
          const t2 = ft - tb;
          const y2 = y0 - (vb * 0.32) * t2 + 0.5 * g * t2 * t2;
          if (y2 < y0 && t2 < 2 * vb * 0.32 / g) { y = y2; anim = 'fall'; animT = tb + t2; }
          else {
            y = y0; anim = 'idle'; animT = t2; 
            if (!cur._landed) { cur._landed = true; impactVel += 6; for (let i = 0; i < 6; i++) dust.push({ x: cx + (i % 2 ? 1 : -1) * U.rand(8, 24), y: groundY, vx: (i % 2 ? 1 : -1) * U.rand(24, 70), vy: U.rand(-26, -6), life: 0, max: 0.5, size: 4 }); }
          }
        }
        if (T < 0.65) cur._landed = false;
        petY = groundY - (y0 - y);
      } else { anim = 'idle'; durMs = 3000; animT = T - 2.6; petY = groundY; if (cur.loop && T > 2.98) cur._landed = false; }
      if (T < 0.62) cur._landed = false;
      if (cur.loop && tMs / 1000 > 2.99) cur._landed = false;
    }

    if (cur.turn) {
      anim = cur.turn.air ? 'fly' : 'idle';
      if (cur.turn.air) petY -= 76;
    }
    const showPond = cur.special === 'hunt' || anim.startsWith('hunt-');
    if (showPond) {
      facing = 1; petX = cx - 30; pondX = petX + PET_SIZE * HeronArt.strikeReach;
    }
    const drag = U.ease.inOut(U.clamp((t-1.35)/.4,0,1)) - U.ease.inOut(U.clamp((t-1.95)/.4,0,1));
    if (cur.key === 'fall') petY -= 140*(1-U.clamp(t*1000/durMs,0,1)**2);

    if (cur.key === 'held') { petY = groundY - 110; petX = cx - 60 + drag*120; }
    if (cur.key === 'fly') {
      const prog = U.clamp(t / (cur.dur / 1000), 0, 1);
      petX = U.lerp(70, W - 70, U.ease.inOut(prog));
      facing = 1;
      petY = groundY - 150 * Math.pow(Math.sin(Math.PI * U.clamp((prog - 0.03) / 0.94, 0, 1)), 0.9);
      mood = 'note';
    }
    const impactShot = cur.key === 'poopImpact';
    let drop, steps;
    if (cur.special === 'relief') {
      const flight = cur.anim === 'fly';
      facing = flight ? 1 : -1;
      const point = ms => {
        const k = ms/cur.dur;
        if (flight) return [U.lerp(95,W-95,U.ease.inOut(k)),
          groundY-110*Math.sin(Math.PI*U.clamp((k-.03)/.94,0,1))**.9];
        if (cur.anim === 'walk') return [cx+facing*species.motion.walkSpeed*
          (HeronArt.pace(ms/1000,true)-HeronArt.pace(cur.at/1000,true)),groundY];
        return [cx,groundY];
      };
      [petX,petY] = point(tMs);
      if (cur.anim === 'walk') steps = {moving:true,legPhase:Math.abs(petX-point(0)[0])*Math.PI*2*.58/(26*PET_SIZE/178)};
      if (tMs >= cur.at) drop = HeronArt.dropPoint(cur.key,...point(cur.at),PET_SIZE,facing,groundY,W,H);
    }
    // ---- 姿态 ----
    const target = cur.clip ? HeronArt.clipPose(cur.key,animT*1000/durMs) : HeronArt.poseTarget(anim, animT, { tMs: animT * 1000, durationMs: durMs, recoil: false,
      ...steps, hover:!!cur.turn?.air, chin:cur.key === 'chin', speed:1200*Math.sqrt(drag*(1-drag)) });
    let pointer;
    if (cur.key === 'sequence-pointer') pointer = replayPointer(target,t);
    if (cur.key === 'sequence-window') ({x:petX,y:petY} = replayWindow(target,t));
    const climbing = cur.key === 'climb';
    const wall = cur.special === 'wall' || climbing;
    const travel = climbing ? -17*t : 0;
    if (wall || cur.special === 'perch') {
      ctx.save(); ctx.strokeStyle = '#39869e'; ctx.lineWidth = 2; ctx.beginPath();
      if (wall) {
        facing = cur.key === 'wall-left' ? 1 : -1;
        const carry = Math.sin(Math.PI*U.clamp((t-1)/1.5,0,1));
        const anchor = climbing ? {x:cx,y:groundY-48+travel}
          : {x:cx+carry*24, y:groundY-48-carry*24};
        ({x:petX,y:petY} = HeronArt.wallOrigin(anchor,facing,PET_SIZE));
        ctx.moveTo(anchor.x,36); ctx.lineTo(anchor.x,H-28);
        if (!climbing) HeronArt.perchMotion(target,'wall',{carry});
      } else {
        const bottom = cur.key === 'perch-bottom';
        const follow = cur.key === 'sequence-follow';
        const run = U.clamp(t-.4,0,1), glide = U.clamp((t-1.4)/1.2,0,1);
        const landing = U.ease.inOut(U.clamp((t-2.6)/.48,0,1));
        if (follow) {
          facing = 1;
          petX += -100 + run*65 + U.ease.inOut(glide)*130;
          petY -= 36*U.ease.inOut(Math.min(1,glide*4))*(1-landing);
          const step = HeronArt.basePose(), air = HeronArt.basePose();
          HeronArt.perchMotion(step,'top',{phase:'run',t,legPhase:run*Math.PI*4,moving:true});
          HeronArt.perchMotion(air,'top',{phase:'glide',t,landing});
          const ease = (a,b) => U.ease.inOut(U.clamp((t-a)/(b-a),0,1));
          HeronArt.lerpPose(target,step,ease(.4,.62)-ease(1.4,1.61));
          HeronArt.lerpPose(target,air,ease(1.4,1.61)-ease(2.8,3.08));
          target.legPhase = step.legPhase; target.wingFlap = air.wingFlap;
          HeronArt.perchMotion(target,'top',{settle:(t-3.08)/.43});
          HeronArt.windowMotion(target,t,{dock:3.08});
        } else HeronArt.perchMotion(target,bottom ? 'bottom' : 'top');
        const mid = petX + (follow ? 42*Math.sin(glide*Math.PI) : 0);
        const end = bottom ? 36 : H-16;
        ctx.moveTo(mid-125,end); ctx.lineTo(mid-125,groundY);
        ctx.lineTo(mid+125,groundY); ctx.lineTo(mid+125,end);
      }
      ctx.stroke(); ctx.restore();
    }
    if(mirrored && !cur.turn && !cur.special){
      facing*=-1;
      if(showPond) pondX=petX-PET_SIZE*HeronArt.strikeReach;
      if(cur.key==='fly')petX=W-petX;
    }
    const originY = wall ? petY : petY-HeronArt.footLift(PET_SIZE);
    const progress = U.clamp(animT*1000/durMs,0,1);
    HeronArt.huntMotion(target,anim,EXTRA[cur.key],progress);
    HeronArt.alignBill(target,anim,progress,originY-water,PET_SIZE);
    if(!cur.clip) HeronArt.applyKeyframes(anim,progress,target);
    if (cur.turn && ghost) {
      ctx.save();
      ctx.globalAlpha *= .22;
      HeronArt.drawTurn(ctx,petX,originY,PET_SIZE,target,pal,cur.turn,progress);
      ctx.restore();
      return;
    }
    if (anim === 'hunt-eat' || anim === 'eat_fed') {
      target.prey = HeronArt.heldPrey(anim,cur.food,cur.food.size,animT,durMs);
      const step = cur.meal.findLast(e => e.at <= animT*1000);
      if (step) HeronArt.swallowMotion(target,step,animT*1000-step.at);
    }
    if (ghost) {
      ctx.save(); ctx.globalAlpha = 0.22;
      HeronArt.draw(ctx, petX, originY, PET_SIZE, facing, target, pal);
      ctx.restore(); return;
    }

    // 常见的情绪图标（演示）
    if (cur.key === 'call' || cur.key === 'play') mood = 'note';
    if (cur.key === 'beg' || cur.key === 'forage-eat') mood = 'fish';
    if (cur.key === 'alert') mood = 'exclaim';
    if (cur.key === 'courtship') mood = 'heart';
    if (cur.key === 'poop') mood = null;
    if (cur.key === 'wake') mood = 'question';

    impactVel += (-impact * 190 - impactVel * 15) * dt; impact += impactVel * dt;
    if (impact > 0.9) { impact = 0.9; impactVel *= -0.3; }
    // 拟态以时间轴直接采样，避免短促的弹颈和回摆被二次平滑。
    if (anim==='sleep' || anim==='wake' || cur.clip || cur.turn || !skPlaying || frames().length || MIMIC.includes(anim)) curPose = { ...target };
    const kFast = 1 - Math.exp(-dt * 22), kLag = 1 - Math.exp(-dt * 11);
    for (const k of Object.keys(target)) {
      if (!skPlaying || k === 'prey' || k === 'hop') continue;
      if (anim === 'hunt-strike' || anim === 'hunt-eat' || k === 'legPhase' || k === 'wingFlap') { curPose[k] = target[k]; continue; }
      curPose[k] += (target[k] - curPose[k]) * ((['headDX', 'headDY', 'headTilt', 'neckExtend', 'tailTilt', 'lookX'].includes(k)) ? kLag : kFast);
    }
    curPose.hop = target.hop; curPose.prey = target.prey; curPose.eyeBlink = target.eyeBlink; curPose.sleep = target.sleep;
    const sq = U.clamp(impact, -0.5, 0.9);
    const drawPose = Object.assign({}, curPose, { wallGrip:wall, wallTravel:travel, squashX: curPose.squashX * (1 + sq * 0.34), squashY: curPose.squashY * (1 - sq * 0.30) });

    // ---- 背景水面 ----
    if (showPond) {
      ctx.save();
      ctx.fillStyle = 'rgba(120,175,225,0.4)'; ctx.strokeStyle = 'rgba(150,195,240,0.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(pondX,water,104*scale,17*scale,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
      if (anim === 'hunt-watch') {
        // 预览按时间轴采样，不影响实机鱼池调度。
        const { Leap } = window.NH;
        const start = Leap.schedule(durMs, () => .5);
        const age = start == null ? -1 : animT-start/1000;
        const travel = 180 * .18 * scale / 2;
        if (age >= 0 && age < Leap.duration) {
          const { u, height, angle } = Leap.sample(age);
          ctx.save();
          ctx.beginPath(); ctx.rect(0,0,W,water); ctx.clip();
          HeronArt.drawSwimmer(ctx,{id:1,kind:cur.food?.id || 'fish',dir:1,
            airborne:true,height,angle,size:cur.food?.size || 1},
            pondX + (2*u-1)*travel,water,t,pal,scale);
          ctx.restore();
        }
        HeronArt.drawSplash(ctx,pondX-travel,water,age,false,scale);
        HeronArt.drawSplash(ctx,pondX+travel,water,age-Leap.duration,true,scale);
      }
      if (anim === 'hunt-strike' || anim === 'hunt-eat') {
        const age = anim === 'hunt-strike' ? animT-.72*durMs/1000 : animT+.28*.48;
        HeronArt.drawSplash(ctx,pondX,water,age,true,scale);
      }
      ctx.restore();
    }

    if (!wall) {
      const shadowY = cur.key === 'sequence-window' && t < 2.55 ? petY : groundY;
      const air = U.clamp((shadowY - petY) / 240, 0, 1), sw = 1 - air * .32;
      ctx.save(); ctx.fillStyle = 'rgba(20,22,28,' + (.2*(1-air*.7)).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(petX, shadowY+1,46*sw,8.5*sw,0,0,Math.PI*2); ctx.fill(); ctx.restore();
    }

    let still;
    if (cur.key === 'poop' && tMs >= 600) {
      still = HeronArt.dropPoint('poopStill',petX,petY,PET_SIZE,facing,groundY);
      HeronArt.drawDrop(ctx,still,(tMs-600)/1000);
    }

    if (dt>0) syncSound(tMs,drawPose,drop||still);
    if (!cur.special && $("onion").checked && !skPlaying) {
      const ks = frames();
      const prev = ks.filter(k => k.t < skFrac - 1e-7).pop();
      const next = ks.find(k => k.t > skFrac + 1e-7);
      for (const f of [prev?.t ?? skFrac - 3 * stepSize(), next?.t ?? skFrac + 3 * stepSize()]) {
        if (f >= 0 && f <= 1) render(f * cur.dur / 1000, f * cur.dur, 0, now, true);
      }
    }
    if (cur.special === 'relief') HeronArt.reliefPose(drawPose,cur.key,tMs-cur.at);
    if (drop && !impactShot && cur.key !== "poopScreen") HeronArt.drawDrop(ctx,drop,(tMs-cur.at)/1000);
    if (impactShot || cur.key === 'poopScreen') {
      const into = tMs < 1740;
      const age = (tMs-cur.at)/1000;
      const front = drop && (impactShot || age < drop.travel);
      if (drop && !front) HeronArt.drawDrop(ctx,drop,age);
      const from = into ? facing : 0, to = into ? 0 : facing;
      const key = HeronArt.turnKey(from,to,true,false);
      const k = (tMs-(into ? 380 : 1740))/HeronArt.turnDuration(key);
      if (k >= 0 && k < 1) HeronArt.drawTurn(ctx,petX,originY,PET_SIZE,drawPose,pal,{key,from,to,back:true},k);
      else if (into && k >= 1) HeronArt.drawFrontBack(ctx,petX,originY,PET_SIZE,drawPose,pal,true);
      else HeronArt.draw(ctx,petX,originY,PET_SIZE,facing,drawPose,pal);
      if (front) HeronArt.drawDrop(ctx,drop,age);
    } else if (cur.turn) {
      HeronArt.drawTurn(ctx,petX,originY,PET_SIZE,drawPose,pal,cur.turn,progress);
    } else if (pointer || cur.key === 'chin' || (['petted','call'].includes(cur.key) && !skeletonMode)) {
      HeronArt.drawFrontBack(ctx,petX,originY,PET_SIZE,drawPose,pal,false);
      if (pointer) {
        ctx.save(); ctx.beginPath(); ctx.arc(pointer.x,pointer.y,6,0,Math.PI*2);
        ctx.fillStyle='#ffae52'; ctx.fill(); ctx.strokeStyle='#483a32'; ctx.stroke(); ctx.restore();
      }
    } else {
      rig.pose=drawPose;
      HeronArt.draw(ctx, petX, originY, PET_SIZE, facing, drawPose, pal, (skeletonMode) ? rig : null);
    }

    lastFacing = facing; lastPetX = petX; lastPetY = originY; lastDurMs = durMs;
    if (skeletonMode && !cur.special) drawSkeleton();

    // 尘土
    for (let i = dust.length - 1; i >= 0; i--) {
      const p = dust[i]; p.life += dt; if (p.life > p.max) { dust.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= (1 - 2 * dt); p.vy *= (1 - 1.6 * dt);
      ctx.save(); ctx.globalAlpha = 1 - p.life / p.max; ctx.fillStyle = 'rgb(214,206,190)';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.6 + p.life / p.max * 1.3), 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }

    // 情绪图标（按用户要求不显示头顶气泡）
    // if (mood) drawMoodIcon(mood, petX - facing * 12, petY - PET_SIZE - 46 - Math.max(0, curPose.neckLift) * 40, now);

    // 信息
    const st = STATES[cur.key];
    if(cur.clip){info.textContent=cur.label+' · '+cur.dur+' ms';return}
    info.innerHTML = '<b>' + cur.label + '</b> &nbsp;' + (cur.special ? '' : 'anim: ' + cur.anim + ' · ' + Math.round(cur.dur) + 'ms') +
      (st && st.neck ? '<br>脖子形态：' + st.neck : '');
  }

  function drawMoodIcon(kind, x, y, now) {
    const pop = 1 + Math.sin(now / 180) * 0.04;
    ctx.save(); ctx.translate(x, y); ctx.scale(pop, pop);
    ctx.beginPath(); ctx.arc(0, 0, 21, 0, Math.PI * 2); ctx.fillStyle = '#fffdf6'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = '#15171c'; ctx.stroke();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = 2.5;
    if (kind === 'heart') {
      ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.moveTo(0, 10);
      ctx.bezierCurveTo(-18, -2, -8, -15, 0, -5); ctx.bezierCurveTo(8, -15, 18, -2, 0, 10); ctx.fill(); ctx.stroke();
    } else if (kind === 'fish') {
      ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(14, -7); ctx.lineTo(14, 7); ctx.closePath(); ctx.fillStyle = '#9fc4e8'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-2, 0, 10, 6.5, -0.05, 0, Math.PI * 2); ctx.fillStyle = '#9fc4e8'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#15171c'; ctx.beginPath(); ctx.arc(-7, -1.5, 1.8, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'exclaim') {
      ctx.fillStyle = '#ff8a2a'; ctx.beginPath(); ctx.rect(-3.5, -12, 7, 15); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 9.5, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (kind === 'question') {
      ctx.font = '800 22px "PingFang SC", "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#3b4a63'; ctx.fillText('?', 0, 0);
    } else if (kind === 'sun') {
      ctx.fillStyle = '#ffc83d'; ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'note') {
      ctx.fillStyle = '#3b4a63'; ctx.beginPath(); ctx.ellipse(-5, 8, 4.6, 3.6, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-1, 7); ctx.lineTo(-1, -9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-1, -9); ctx.quadraticCurveTo(7, -8, 8, 0); ctx.stroke();
    }
    ctx.restore();
  }


  // ================= 骨骼 / 关键帧编辑器 =================
  function skJoints() {
    const S = PET_SIZE / 178, p = rig.pose || curPose, f = lastFacing >= 0 ? 1 : -1;
    const ct = Math.cos(p.tilt || 0), st = Math.sin(p.tilt || 0);
    const bcy = -118 - (p.bob || 0) - (p.hop || 0) + (p.crouch || 0) * 14;
    const body = { x: lastPetX + f * (p.bodyDX || 0) * S, y: lastPetY + bcy * S };
    const local = (x,y) => ({
      x: body.x + f*S*(x*p.squashX*ct - y*p.squashY*st),
      y: body.y + S*(x*p.squashX*st + y*p.squashY*ct),
    });
    const h = HeronArt.headAnchor(p), head = local(h.x,h.y);
    const neck = local(...rig.neck);
    const tip = HeronArt.billTip(p);
    const beak = { x:lastPetX + f*S*tip.x, y:lastPetY + S*tip.y };
    const tail = local(-86, (p.tailTilt || 0)*25);
    const foot=([x,y])=>({x:lastPetX+f*S*x,y:lastPetY+S*y});
    const near=local(...rig.near),far=local(...rig.far);
    if(Math.hypot(near.x-far.x,near.y-far.y)<22)far.y=near.y-24;
    return {local,body,neck,head,beak,tail,near,far,front:foot(rig.front),rear:foot(rig.rear),S,f};
  }
  function drawSkeleton() {
    const J = skJoints();
    ctx.save();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,122,40,0.87)';
    const link = (a, b) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
    link(J.front,J.body);link(J.body,J.tail);link(J.head,J.beak);link(J.body,J.near);
    ctx.beginPath();ctx.moveTo(J.body.x,J.body.y);
    ctx.quadraticCurveTo(2*J.neck.x-(J.head.x+J.body.x)/2,2*J.neck.y-(J.head.y+J.body.y)/2,J.head.x,J.head.y);ctx.stroke();
    ctx.setLineDash([4,3]);ctx.strokeStyle="#226897";link(J.body,J.far);link(J.rear,J.body);ctx.setLineDash([]);
    skHandles = {};
    const items = [['头',J.head],['颈',J.neck],['喙',J.beak],['身体',J.body],['近翼',J.near],['远翼',J.far],['尾巴',J.tail],['前脚',J.front],['后脚',J.rear]];
    for (const [name, pt] of items) {
      skHandles[name] = pt;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = skDrag && skDrag.name === name ? '#ffd479' : 'rgba(255,255,255,0.94)'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = ['远翼','后脚'].includes(name)?'#226897':'#ff7a28'; ctx.stroke();
      ctx.fillStyle = ['远翼','后脚'].includes(name)?'#174972':'#7a3200'; ctx.font = '700 11px "PingFang SC", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const offset = name === "身体" ? 22*J.f : name === "近翼" ? 12*J.f : name==="远翼" ? -18*J.f : 0;
      ctx.fillText(name, pt.x + offset, pt.y + (name === "身体" ? 4 : name.endsWith("脚")||name==="尾巴" ? 24 : -17));
    }
    ctx.restore();
  }
  function dragPose(e) {
    const { name, x, y, pose, S, f } = skDrag;
    const dx = (e.clientX - x) * f / S, dy = (e.clientY - y) / S;
    const next = { ...pose };
    function add(k,d) {
      const p = TUNER.find(p => p.k === k);
      next[k] = U.clamp(Math.round(((pose[k] || 0) + d) * 100) / 100,p.min,p.max);
    }
    if (name === "头" || name === "颈") {
      const { tilt, squashX, squashY } = skDrag;
      const xLocal = (dx*Math.cos(tilt) + dy*Math.sin(tilt))/squashX;
      const yLocal = (dy*Math.cos(tilt) - dx*Math.sin(tilt))/squashY;
      if (name === "颈") {
        add("neckX",xLocal); add("neckY",yLocal);
      }
      else { add("neckExtend", xLocal/30); add("neckLift", -(yLocal+8*xLocal/30)/58); }
    }
    if (name === "喙") {
      const a=skDrag.billAngle;
      add("headTilt",Math.atan2(dy*Math.cos(a)-dx*Math.sin(a),84+dx*Math.cos(a)+dy*Math.sin(a)));
    }
    if (name === "身体") { add("hopAdd",-dy); add("bodyDX",dx); }
    if (name.endsWith("翼")) {
      const side=name==="近翼"?"near":"far";
      const a=skDrag.angle;
      add(side+"Lift",(dx*Math.sin(a)-dy*Math.cos(a))/skDrag.radius);
      add(side+"Out",(-dx*Math.cos(a)-dy*Math.sin(a))/36);
    }
    if (name === "尾巴") add("tailTilt",(dy*Math.cos(skDrag.tilt)-dx*Math.sin(skDrag.tilt))/(25*skDrag.squashY));
    if (name.endsWith("脚")) {
      const side=name==="前脚"?"footB":"footA";
      add(side+"X",dx); add(side+"Y",-dy);
    }
    editPose(next,Object.keys(next).filter(k=>next[k]!==pose[k])); buildTuner();
  }
  const stepSize = () => 1000 / Number($("fps").value) / cur.dur;
  function updateTime() {
    $("lanes").style.setProperty("--time",skFrac*100+"%");
    $("needle").style.left = skFrac * 100 + "%";
    $("sk-tv").textContent = `F${Math.round(skFrac/stepSize())}  ·  ${Math.round(skFrac*cur.dur)} / ${cur.dur} ms  ·  ${frames().length} ◆`;
    $("ease").disabled = !!cur.special || skPlaying || !at(skFrac);
    if (!skPlaying) $("ease").value = at(skFrac)?.ease || "linear";
    $("delete").disabled = !!cur.special || skPlaying || !at(skFrac);
    for (const b of $("sk-keys").querySelectorAll("button")) b.classList.toggle("on", Math.abs(Number(b.dataset.t)-skFrac)<1e-7);
  }
  function updateButtons() {
    $("undo").disabled = !undo.length; $("redo").disabled = !redo.length;
    $("sk-play").textContent = skPlaying ? "暂停" : "播放";
    if (skeletonMode && !cur.special) $("status").textContent="蓝色虚线为远翼和后脚 · 按住 ⌥ 选重叠点";
    $("sk-toggle").classList.toggle("on",skeletonMode && !cur.special);
    for (const id of ["sk-add","copy","onion","sk-toggle"]) $(id).disabled = !!cur.special;
    $("mirror").disabled=!!(cur.special||cur.turn);
    $("mirror").textContent=$("mirror").disabled?"自动朝向":mirrored?"已镜像 ⇄":"镜像 ⇄";
    $("sk-toggle").disabled = !!cur.special || !!cur.turn;
    $("paste").disabled = !!cur.special || !clipboard;
    for (const id of ["sk-clear","prev-key","next-key"]) $(id).disabled = !!cur.special || !frames().length;
    updateTime();
  }
  function pause() { resetSound(skFrac*cur.dur); skPlaying = false; updateButtons(); }
  function seek(t) {
    skFrac = U.clamp(t,0,1); pause(); buildTuner();
  }
  function refreshKeyList() {
    lanes();
    const track = $("sk-keys"); track.replaceChildren($("needle"));
    for (const k of frames()) {
      const b = document.createElement("button"); b.dataset.t = k.t; b.style.left = k.t * 100 + "%";
      b.title = `${Math.round(k.t*cur.dur)} ms · 拖动改时间`;
      b.onclick = e => { if (e.detail === 0) seek(k.t); }; track.appendChild(b);
    }
    $("status").textContent = cur.clip ? "拖动关节或滑块自动写帧" : cur.turn ? "转身 · 拖动时间轴，用右侧参数写帧" : cur.special ? "流程只读 · 选择单个动作编辑" : "双击插帧 · 拖菱形改时 · 暂停看洋葱皮";
    updateButtons();
  }
  function setupSkeleton() {
    $("mirror").onclick=()=>{mirrored=!mirrored;$("mirror").textContent=mirrored?"已镜像 ⇄":"镜像 ⇄";};
    $("sk-toggle").onclick = () => {  skeletonMode = !skeletonMode; seek(skFrac);lanes(); };
    $("sk-play").onclick = () => {
      if (skPlaying) seek(skFrac);
      else { if (skFrac >= 1) {skFrac = 0;resetSound()} skPlaying = true; updateButtons(); }
    };
    $("prev").onclick = () => seek(skFrac-stepSize());
    $("next").onclick = () => seek(skFrac+stepSize());
    $("fps").onchange = updateTime;
    $("t-json").onfocus = () => { if (autoKey()) pause(); };
    $("t-jsondet").ontoggle = () => { if ($("t-jsondet").open && autoKey()) seek(skFrac); };

    $("prev-key").onclick = () => seek(frames().filter(k => k.t < skFrac-1e-7).pop()?.t ?? 0);
    $("next-key").onclick = () => seek(frames().find(k => k.t > skFrac+1e-7)?.t ?? 1);
    $("undo").onclick = () => restore(undo,redo); $("redo").onclick = () => restore(redo,undo);
    $("ease").onchange = e => {
      const value = e.target.value; mutate(() => { at(skFrac).ease = value; });
    };
    $("sk-add").onclick = () => mutate(() => put(sample(skFrac)));
    $("copy").onclick = () => { seek(skFrac); clipboard = sample(skFrac); updateButtons(); $("status").textContent = "已复制姿态 · 可跨动作粘贴"; };
    $("paste").onclick = () => mutate(() => put({ ...clipboard }));
    $("delete").onclick = () => mutate(() => frames().splice(frames().indexOf(at(skFrac)),1));
    $("sk-clear").onclick = () => mutate(() => { tweaks.__keys[cur.anim] = []; });
    const track = $("sk-keys"); let drag;
    function position(e) {
      const r = track.getBoundingClientRect();
      return U.clamp((e.clientX - r.left) / r.width,0,1);
    }
    track.onpointerdown = e => {
      if (e.button !== 0) return;
      const key = at(Number(e.target.dataset.t)); seek(key ? key.t : position(e));
      drag = { key, before:snapshot(), x:e.clientX, marker:e.target };
      track.setPointerCapture(e.pointerId);
    };
    track.onpointermove = e => {
      if (!drag) return;
      if (!drag.key) { seek(position(e)); return; }
      if (!drag.moved && Math.abs(e.clientX-drag.x)<3) return;
      drag.moved = true; const t = position(e);
      if (at(t) && at(t) !== drag.key) return;
      drag.key.t = t; frames().sort((a,b) => a.t-b.t);
      drag.marker.style.left = t*100+"%"; drag.marker.dataset.t = t; seek(t);
    };
    track.onlostpointercapture = () => {
      if (drag?.moved) { remember(drag.before); pushTweaks(); refreshKeyList(); } drag = null;
    };
    track.ondblclick = () => $("sk-add").click();
    canvas.onpointerdown = e => {
      if (!skeletonMode || cur.special || e.button !== 0) return;
      const r = canvas.getBoundingClientRect();
      const hits=Object.entries(skHandles).map(([id,p])=>[id,Math.hypot(p.x-e.clientX+r.left,p.y-e.clientY+r.top)])
        .filter(([,d])=>d<20).sort((a,b)=>a[1]-b[1]);
      const name=hits[e.altKey&&hits.length>1?1:0]?.[0];
      if (!name) return;
      seek(skFrac); const { S,f } = skJoints();
      skDrag = { name,S,f,tilt:curPose.tilt,squashX:curPose.squashX,squashY:curPose.squashY,x:e.clientX,y:e.clientY,pose:sample(skFrac),before:snapshot() };
      const joint=rig[name==="近翼"?"near":"far"];
      skDrag.billAngle=curPose.headTilt+.65*curPose.tilt;
      skDrag.angle=curPose.tilt+Math.atan2(-joint[1]-15,10-joint[0]);
      skDrag.radius=1.35*Math.hypot(joint[1]+15,joint[0]-10);
      canvas.setPointerCapture(e.pointerId); e.preventDefault();
    };
    canvas.onpointermove = e => { if(skDrag)dragPose(e); };
    canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = () => { if(skDrag){remember(skDrag.before); } skDrag=null; };
    window.addEventListener("keydown",e => {
      if ($("gapDialog").open || $("clipDialog").open || drag || skDrag || e.target.matches("textarea,select,input[type=number],input[type=search]")) return;
      const map = e.metaKey || e.ctrlKey ? { z:e.shiftKey ? "redo" : "undo",y:"redo",c:"copy",v:"paste" }
        : { " ":"sk-play",arrowleft:"prev",arrowright:"next",delete:"delete",backspace:"delete",k:"sk-add" };
      const id = map[e.key.toLowerCase()];
      if (id && $(id)) { e.preventDefault(); $(id).click(); }
    });
  }

  const custom = key => tweaks.__clips?.[key];
  function libraryClips(){
    $("myClips")?.remove(); $("clipOptions")?.remove();
    const section=document.createElement("details"), title=document.createElement("summary");
    const group=document.createElement("optgroup");
    const entries=Object.entries(tweaks.__clips||{});
    section.id="myClips"; section.open=true; section.append(title);
    title.textContent="我的动作　"+entries.length;
    group.id="clipOptions"; group.label="我的动作";
    for(const [key,c] of entries){
      const b=document.createElement("button");
      b.dataset.key=key; b.textContent=b.title=c.name;
      b.onclick=()=>play(key); section.append(b); group.append(new Option(c.name,key));
    }
    $("library").prepend(section); $("actions").prepend(group);
    $("search").value=""; $("search").oninput({target:$("search")});
  }
  function changeLibrary(fn){
    const before=snapshot(), key=fn();
    window.NH_TWEAKS=tweaks;
    libraryClips(); play(key); seek(custom(key) ? .5 : 0); remember(before); pushTweaks();
  }
  function setupDIY(){
    let operation;
    for(const id of ["create","duplicate","rename"]) $(id).onclick=()=>{
      operation=id;pause();
      $("dialogTitle").textContent=$(id).textContent;
      $("clipName").value=id==="create"?"我的动作 "+(Object.keys(tweaks.__clips||{}).length+1):cur.label+(id==="duplicate"?" 副本":"");
      $("templateLabel").hidden=id!=="create";
      $("clipDialog").showModal(); $("clipName").select();
    };
    $("cancelName").onclick=()=>$("clipDialog").close();
    $("clipForm").onsubmit=e=>{
      e.preventDefault();const name=$("clipName").value.trim(); if(!name)return;
      $("clipDialog").close();
      changeLibrary(()=>{
        if(operation==="rename"){custom(cur.key).name=name;return cur.key}
        const key="clip-"+crypto.randomUUID(), copy=operation==="duplicate", id=cur.anim;
        (tweaks.__clips||={})[key]={name,source:copy?(cur.clip?cur.clip.source:id):null};
        tweaks[key]=copy?{...tweaks[id],dur:cur.dur}:{dur:2000};
        if(copy) {
          const keys=structuredClone(frames());
          if(!keys.length){const {dur,...pose}=tweaks[key]; if(Object.keys(pose).length)for(const t of [0,1])keys.push({t,pose:{...pose},ease:"smooth"})}
          (tweaks.__keys||={})[key]=keys;
          tweaks[key]={dur:cur.dur};
          (tweaks.__motion||={})[key]=tweaks.__motion[id]??1;
        }
        else if($("template").value==="greet"){
          const rest={neckLift:0,headTilt:0,wingLift:0,eyeBlink:0};
          (tweaks.__keys||={})[key]=[[0,rest],[.26,{neckLift:.68,headTilt:-.18}],[.42,{wingLift:.66}],[.5,{neckLift:.38,headTilt:.25,eyeBlink:1}],[.59,{eyeBlink:0}],[.72,{wingLift:.16}],[1,{...rest}]].map(([t,pose])=>({t,pose,ease:"smooth"}));
        }
        skeletonMode=true; return key;
      });
    };
    $("removeClip").onclick=()=>{
      if(!cur.clip||!confirm("删除「"+cur.label+"」？可以撤销。"))return;
      changeLibrary(()=>{for(const g of [tweaks,tweaks.__keys,tweaks.__clips,tweaks.__motion])if(g)delete g[cur.key];return "idle"});
    };
    $("audition").onclick=async()=>{
      const key=cur.key;
      try{
        await flush(); if(loadFailed||pending)throw Error();
        const ok=await window.NHShell?.playClip(key);
        $("status").textContent=ok?"已发送到桌宠":"请从桌宠打开工坊试播";
      }catch{$("status").textContent="未能同步，请重试"}
    };
    $("modelReset").onclick=()=>mutate(()=>delete tweaks.__model);
    for(const [key,name,max] of [["neck","颈宽",9],["chest","前胸",14],["belly","腹部",12],["crown","头羽",9],["plume","冠羽长度",12]]){
      const label=document.createElement("label"), slider=document.createElement("input"), value=document.createElement("output");
      Object.assign(slider,{type:"range",min:-max,max,step:1,id:"model-"+key});
      label.append(name,slider,value);$("modelFields").append(label);
      let before;
      slider.oninput=()=>{before||=snapshot();(tweaks.__model||={})[key]=slider.valueAsNumber;value.value=slider.value;pushTweaks()};
      slider.onchange=()=>{if(before)remember(before);before=null};
    }
    new ResizeObserver(resize).observe($("stageBox"));
  }
  function syncDIY(){
    for(const [key,v] of Object.entries(HeronArt.model())){
      const el=$("model-"+key);el.value=el.nextSibling.value=v;
    }
    $("projectName").textContent=(cur.clip?"我的动作　/　":"动作库　/　")+cur.label;
    for(const id of ["rename","removeClip","audition"])$(id).hidden=!cur.clip;
    $("duplicate").disabled=!!(cur.special||cur.turn||cur.phase||cur.key==="eat_fed");
  }
  // 只记录发生变化的通道，其他部位沿自己的时间插值。
  function putClip(pose,only){
    const ks=(tweaks.__keys||={})[cur.anim]||=[];
    if(!only&&!Object.keys(pose).length)pose={neckLift:0,headTilt:0,wingLift:0,eyeBlink:0};
    const fields=Object.keys(pose).filter(k=>k!=="dur"&&k!=="gain"&&(!only||only.includes(k)));
    const frame=t=>{
      let f=at(t); if(!f){f={t,pose:{},ease:"smooth"};ks.push(f)} return f;
    };
    const def=tweaks[cur.anim]||{};
    for(const k of fields){
      if(!ks.some(f=>k in f.pose)){
        const v=def[k]??(TUNER.find(p=>p.k===k)?.mul?1:0);
        frame(0).pose[k]=frame(1).pose[k]=v;
      }
      frame(skFrac).pose[k]=pose[k];
    }
    ks.sort((a,b)=>a.t-b.t);
  }
  function lanes(){
    const box=$("lanes");box.replaceChildren();
    box.hidden=$("laneHelp").hidden=!cur.clip||(!frames().length);
    $("sk-keys").style.marginLeft=box.hidden?"10px":"95px";
    $("sk-keys").style.marginRight=box.hidden?"10px":"17px";
    if(box.hidden)return;
    for(const {k,label} of TUNER){
      const keys=frames().filter(f=>k in f.pose);
      if(!keys.length)continue;
      const row=document.createElement("div"), title=document.createElement("span"), line=document.createElement("div");
      row.className="lane";title.textContent=label;row.append(title,line);box.append(row);
      const position=e=>{const r=line.getBoundingClientRect();return U.clamp((e.clientX-r.left)/r.width,0,1)};
      line.onpointerdown=e=>{if(e.target===line)seek(position(e))};
      for(const f of keys){
        const b=document.createElement("button");line.append(b);b.style.left=f.t*100+"%";b.title=label+" · "+f.pose[k];
        const remove=()=>{delete f.pose[k];if(!Object.keys(f.pose).length)frames().splice(frames().indexOf(f),1)};
        b.oncontextmenu=e=>{e.preventDefault();mutate(remove)};
        b.onpointerdown=e=>{
          if(e.button!==0)return;
          seek(f.t);b.setPointerCapture(e.pointerId);const x=e.clientX;
          b.onpointermove=m=>{b.style.left=position(m)*100+"%"};
          b.onpointerup=m=>{
            b.onpointermove=null;
            const t=position(m),dest=at(t);
            if(Math.abs(m.clientX-x)<3||dest&&k in dest.pose){refreshKeyList();return}
            mutate(()=>{
              const val=f.pose[k];remove();
              if(dest)dest.pose[k]=val;else frames().push({t,pose:{[k]:val},ease:f.ease});
              frames().sort((a,b)=>a.t-b.t);skFrac=t;
            });
          };
        };
      }
    }
  }


  async function openSettings() {
    const dialog=$('gapDialog');
    if(dialog.open) return;
    $('gapError').textContent='';
    $('gapSave').disabled=true;
    dialog.showModal();
    try {
      $('gapSeconds').value=await window.NHShell.getActionGap();
      $('gapSave').disabled=false;
      $('gapSeconds').focus();
    } catch { $('gapError').textContent='请在夜鹭桌宠应用内打开设置。'; }
  }
  $('settings').onclick=openSettings;
  window.NHShell?.onSettings?.(openSettings);
  $('gapCancel').onclick=()=>$('gapDialog').close();
  $('gapForm').onsubmit=async e=>{
    e.preventDefault();
    try {
      if(!await window.NHShell.setActionGap($('gapSeconds').valueAsNumber)) throw Error();
      $('gapDialog').close();
    } catch { $('gapError').textContent='保存失败，请检查间隔后重试。'; }
  };
  buildControls();
  setupDIY();
  setupTuner();
  setupSkeleton();
  resize();
  (async () => {
    try {
      const j = window.NHShell && window.NHShell.loadTweaks ? await window.NHShell.loadTweaks() : null;
      tweaks = j ? JSON.parse(j) : {};
      if (!tweaks || typeof tweaks !== "object" || Array.isArray(tweaks) ||
          (tweaks.__keys != null && (typeof tweaks.__keys !== "object" || Array.isArray(tweaks.__keys) ||
          Object.values(tweaks.__keys).some(ks => !Array.isArray(ks) || ks.some(k => !Number.isFinite(k?.t)))))) throw Error();
    } catch {
      tweaks = {}; loadFailed = true;
      $("t-tip").textContent = "无法读取原存档，已停止保存。请检查存档后重新打开。";
    }

    window.NH_TWEAKS = tweaks;
    for (const group of [tweaks,tweaks.__keys]) {
      if (!group) continue;
      for (const phase of ["watch","strike","eat"]) {
        const old = group["forage-" + phase];
        if (old && !group["hunt-" + phase]) group["hunt-" + phase] = structuredClone(old);
      }
    }
    for (const ks of Object.values(tweaks.__keys || {})) if (Array.isArray(ks)) ks.sort((a,b) => a.t-b.t);
    libraryClips(); play("look");

    requestAnimationFrame(frame);
  })();
})();
