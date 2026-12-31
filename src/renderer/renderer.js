// 渲染层：把核心引擎（pet）的状态画成一只圆滚滚的夜鹭，并处理鼠标互动 + 声音。
// 无 UI 设计：没有状态条、没有数字面板 —— 状态全靠它的动作、叫声、眼神来读。
// 动画按 12 条原则做：挤压拉伸 / 预备动作 / 跟随与重叠 / 弧线 / 缓入缓出 / 次要动作 / 夸张。
// 只依赖 Canvas 2D + 极少量 DOM（气泡），60fps；页面不可见时完全不画。
(function () {
  'use strict';
  const { Util: U, Pet, HeronArt, Escape, Transit } = window.NH;
  const species = window.NH.DATA.species;
  const foods = window.NH.DATA.foods;
  const shell = window.NHShell || null;

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');

  // ---------- 尺寸 ----------
  let W = window.innerWidth, H = window.innerHeight, DPR = 1;
  const PET_SIZE = 112;                       // 再小一点点（原 132）
  const BODY_UP = PET_SIZE * 0.663;           // 身体中心相对脚底地面的高度（与 heron-art 的 STAND_H 对应）
  const drawSize = PET_SIZE;                  // 固定原尺寸，不再自动缩放
  const footLift = HeronArt.footLift(drawSize);
  let bottomInset = H;                        // 可用区域底边（Dock 上沿）在整屏坐标里的 y
  let groundY = bottomInset;   // 紧贴 Dock 上沿（屏幕可用区域的最底端）
  let petX = W * 0.64, petY = groundY, facing = -1;
  // 移动朝向立即生效，画面独立追赶；连续掉头不会回写旧方向。
  let viewMode = 'side', drawnFacing = facing, turn = null;
  function setFacing(d) { facing = d >= 0 ? 1 : -1; }
  function updateTurn(now) {
    if(mode==='held'&&hold){turn=null;return}
    if (mode === 'wall' || gripping() || animName === 'hunt-strike') {
      turn = null; viewMode = 'side'; drawnFacing = facing; return;
    }
    if (turn && now >= turn.start + turn.duration) {
      viewMode = turn.view; drawnFacing = turn.dir; turn = null;
    }
    if (turn || mode === 'held' || mode === 'fall') return;
    // 先完成停靠收翼，避免两种视角的展翼轮廓在落脚时重叠。
    if (mode === 'ground' && now/1000-windowEvents.dock < .4) return;
    const air = mode === 'hover' || animName === 'fly';
    const view = air ? 'side' : wishView();
    const from = viewMode === 'side' ? drawnFacing : 0;
    const to = view === 'side' ? facing : 0;
    if (from === to && view === viewMode) return;
    const back = viewMode === 'back' || view === 'back' ||
      (from && to && !air && !(cursor.seen && Math.sign(cursor.x-petX) === facing));
    const key = HeronArt.turnKey(from,to,back,air);
    const duration = HeronArt.turnDuration(key);
    turn = { key, from, to, view, dir:facing, back, duration, start:now };
  }
  function wishView() {
    if (mode !== 'ground') return viewMode;
    const a = pet.activity;
    if (a.id === 'poop' && a.relief && !a.relief.cancelled)
      return a.t >= 380 && a.t < 1740 ? 'back' : 'side';
    if (pet.state.sleepLock || a.id === 'sleep') return 'side';
    if (a.id === 'petted' && chinPet) return 'side';
    if (['petted', 'courtship', 'beg', 'call', 'yawn', 'play'].includes(a.id)) return 'front';
    // 光标靠近只驱动眼神和头部，保留侧向。
    return 'side';
  }
  let snack = null, pendingAction = null;
  let pondX = W*.28, pondYRatio = 0, pondHidden = false, pondDrag = null, swallow = null;
  const fish = { active:false, x:0, y:0 };

  // ---------- 物理与动画状态 ----------
  let pet = null;
  let mode = 'ground';                        // ground | held | fall
  let hold=null, releaseRoll=0, entrance=null, departure=null;
  let dragging = false, dragMoved = false, dragStarted = false;
  let dragTarget = { x: 0, y: 0 }, grabOff = { x: 0, y: 0 }, downPos = { x: 0, y: 0 };
  let vel = { x: 0, y: 0 };                   // 当前速度（px/s）
  let fallV = { x: 0, y: 0 };
  let swing = 0, swingVel = 0;                // 被拎/下落时身体的钟摆角
  let legSwing = 0, legSwingVel = 0;          // 腿的摆动（滞后于身体）
  let impact = 0, impactVel = 0;              // 落地/被抓住的挤压弹簧
  let flyFrom = { x: 0, y: 0 }, flyTo = { x: 0, y: 0, surface: null }, flyHeight = 170;
  let platforms = [], walls = [], inspectUntil=0, perchStatus="";
  let support = null;                         // 当前脚下站着的平面 {id,kind,x1,x2,y}
  let forceFlyTarget = null;                  // 菜单指定：'top' 窗口顶 / 'ground' 地面
  let approach = { fromX: 0, fromY: 0, toX: 0, toY: 0, air: false };
  let strike = { fromX: 0, toX: 0 };
  let restTime = 0;
  let climb = { wall: 'right', dir: -1 };
  let hover = null, settledAt = -Infinity, carry = 0;
  const windowEvents = {};
  let gesture = {}, chinPet = false;
  let lastShakeSquawk = 0;
  let lastWingSin = 0;
  let lastPreenBeat = -1;
  let walkPhase = 0, walkPrevX = 0, movedThisFrame = 0;
  let chinT = 0, chinCd = 0, lastCx = -9999, lastCy = -9999;
  let cursor = { x: -9999, y: -9999, seen: false };
  const attention = { focus:0, curiosity:0, retreat:0 };
  let startled = false, slope = 0, hoverLand = 0;
  let lastIgnore = null, renewedAt = 0, releasedAt = null;
  let glanceSpeed = 1, glanceReach = 1;
  let animName = 'idle', animStart = performance.now(), animDuration = 2000;
  const smoothedPose = HeronArt.basePose();
  let audition = null;
  let curPose = { ...smoothedPose };
  let mood = { kind: null, at: 0, until: 0 };
  const poops = [];
  let blinkAt = performance.now() + 2400, blinkT = 0;
  let zzzAt = 0, lastFrame = 0;
  let particles = [];

  // ================= 声音（Web Audio 程序合成，不依赖音频文件） =================
  const Sfx = window.HeronAudio.create();
  Sfx.setMuted(true);
  const { Perch } = window.NH;

  // ================= 可站立的水平面 =================
  function groundSurface() { return { id: 'ground', kind: 'ground', x1: 26, x2: W - 26, y: groundY }; }
  function winSurfaces() {
    return platforms.map((p) => {
      const x1 = Math.max(8, p.x1) + 8, x2 = Math.min(W - 8, p.x2) - 8;
      return { pid:p.pid, source:p.source, lineId:p.lineId, id: 'p' + (p.id != null ? p.id : Math.round(p.x1) + '_' + Math.round(p.x2) + '_' + Math.round(p.y)), winId: p.winId != null ? p.winId : null, dx: p.dx, dy: p.dy, kind: 'window', x1, x2, y: p.y };
    }).filter((s) => s.x2 - s.x1 >= 48 && s.y <= groundY && s.y >= 126);
  }
  const gripping = () => mode === "ground" && support?.source === "wall";
  function wallPoint(w) {
    const anchor = w.anchor || Perch.contact(w);
    return HeronArt.wallOrigin(anchor,w.facing,drawSize);
  }
  function dropTarget() {
    return Perch.nearby(winSurfaces(), petX, petY, Math.hypot(vel.x,vel.y));
  }
  function wallNear(x,y) {
    return walls.find(w => {
      const pt = wallPoint(w);
      return Math.abs(x-pt.x)<46 && Math.abs(y-pt.y)<55;
    });
  }
  function allSurfaces() { return winSurfaces().concat([groundSurface()]); }
  function landingSurface(x, prevY, newY) {
    return Perch.crossing(allSurfaces(), x, prevY, newY);
  }
  function pickFlyTarget(force) {
    if(force==='ground')return {x:U.clamp(petX,56,W-56),y:groundY,surface:groundSurface()};
    const cur = support || groundSurface();
    const wins = winSurfaces().filter(sf => sf.id !== cur.id &&
      (force === "top" ? sf.source === "top" : sf.y < groundY - 8));
    if (!force) wins.push(...walls.filter(w => w.id !== cur.id));
    const gr = groundSurface();
    let target = null;
    const wantTop = force === 'top' ? true : force === 'ground' ? false : (Math.random() < 0.62);
    if (wantTop && wins.length) {
      // 打分挑目标：越宽、越靠前（正在用的窗口）、离得越近越喜欢
      const ranked = wins.map((sf, idx) => {
        const width = sf.source === "wall" ? sf.y2-sf.y1 : sf.x2-sf.x1, mid = sf.x ?? (sf.x1+sf.x2)/2;
        const weight = 0.5 + width / 500 + (idx === 0 ? 1.0 : idx === 1 ? 0.45 : 0) + (Math.abs(mid - petX) < 700 ? 0.35 : 0);
        return { sf, weight };
      });
      const picked = U.weightedPick(ranked);
      target = picked ? picked.sf : wins[0];
    } else if (cur.kind !== 'ground') {
      target = gr;
    } else if (wins.length) {
      target = wins[0];
    } else {
      target = gr;
    }
    if (!target) target = gr;
    if (target.source === "wall") return { ...wallPoint(target), surface:target };
    const pad = Math.min(34,(target.x2-target.x1)*.36);
    const lo = target.x1 + pad, hi = target.x2 - pad;
    let tx = U.rand(lo, hi), tries = 0;
    while (Math.abs(tx - petX) < Math.min(130, (hi - lo) * 0.3) && tries++ < 8) tx = U.rand(lo, hi);
    return { x: tx, y: target.y, surface: target };
  }

  // ================= 启动 =================
  async function boot() {
    let saved = null;
    if (shell) { try { saved = await shell.load(); } catch (e) { saved = null; } }
    pet = Pet.createPet({ species, foods, timeOpts: { startHour: 17.2, cycleSeconds: 720 }, restore: saved });
    try {
      pondHidden = localStorage.getItem('nh_pond_hidden') === '1';
      const pr = parseFloat(localStorage.getItem('nh_pond_ratio'));
      if (Number.isFinite(pr) && pr > 0 && pr < 1) pondX = W * pr;
      pondX = U.clamp(pondX, 110, W - 110);
      const pyr = parseFloat(localStorage.getItem('nh_pond_y_ratio'));
      pondYRatio = Number.isFinite(pyr) ? U.clamp(pyr, 0, 1) : 0;
    } catch (e) { /* ignore */ }
    if (saved && saved.time && saved.time.hour != null) pet.time.hour = saved.time.hour;
    if (shell) shell.setTimeMode(pet.time.mode);
    try {
      const sv = localStorage.getItem('nh_volume');
      if (sv != null) Sfx.setVolume(Number(sv));
      Sfx.setMuted(localStorage.getItem('nh_muted_v2') !== '0');
    } catch (e) { /* ignore */ }
    pushAudioState();
    if (shell && shell.loadTweaks) {
      try { const tj = await shell.loadTweaks(); window.NH_TWEAKS = tj ? JSON.parse(tj) : {}; } catch (e) { window.NH_TWEAKS = {}; }
      shell.onClip?.(key => {
        const clips = window.NH_TWEAKS?.__clips;
        audition = clips?.[key] ? {key,start:performance.now(),duration:window.NH_TWEAKS[key]?.dur || 2000} : null;
      });
      if (shell.onTweaks) shell.onTweaks((json) => { try { window.NH_TWEAKS = JSON.parse(json); } catch (e) { /* ignore */ } });
    }
    if (shell && shell.setSleepLock) shell.setSleepLock(!!pet.state.sleepLock);
    if (pet.command('setPondHidden', { hidden: pondHidden })) { /* 初始水池状态 */ }
    if (shell && shell.setPondState) shell.setPondState({ hidden: pondHidden });
    wirePetEvents();

    petX = Math.min(W * 0.64, W - 80); petY = groundY; support = groundSurface();
    setAnimFromActivity();
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('mousedown', () => Sfx.resume());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        if (pet.fishingCue()) { e.preventDefault(); if (!e.repeat) helpStrike(); }
      }
    });
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('blur', cancelDrag);
    window.addEventListener('pointercancel',cancelDrag);
    document.addEventListener('visibilitychange',()=>{if(document.hidden) cancelDrag()});
    if (shell) {
      shell.onCursor(p => {
        cursor.x=p.x;cursor.y=p.y;cursor.seen=true;
        // 系统界面可能吃掉 mouseup，留出正常派发的时间后再兜底。
        if (p.leftDown===false && (dragging || pondDrag)) {
          releasedAt ??= performance.now();
          if (performance.now()-releasedAt>90) cancelDrag();
        } else releasedAt=null;
        if (!dragging && !pondDrag && lastIgnore===false && !interactiveAt(p.x,p.y))
          setPassThrough(true);
      });
      shell.onAction(onShellAction);
      if(shell.getActionGap) pet.setActionGap(await shell.getActionGap());
      shell.onDisplay((d) => { if (d && d.bottom) bottomInset = d.bottom; W = (d && d.width) || W; H = (d && d.height) || H; resize(); });
      if (shell.onPlatforms) shell.onPlatforms((list, sides) => {
        const lines = Array.isArray(list) ? list : list?.platforms || list?.lines || [];
        // 采样器按窗口顺序输出可见顶边，首条变化仅作回望提示，不重绑平台。
        const first = platforms[0];
        platforms = lines.filter(s => s.source !== "wall");
        if ((support?.kind === 'window' || hover) && first && platforms[0] &&
            (first.winId !== platforms[0].winId || first.pid !== platforms[0].pid)) {
          windowEvents.change = performance.now()/1000;
        }
        const vertical = sides || list?.walls || lines.filter(s => s.source === "wall");
        walls = vertical.map(w => ({ ...w, kind:"window" })).filter(w => {
          const pt = wallPoint(w);
          return pt.y >= 126 && pt.y <= groundY && pt.x >= 34 && pt.x <= W-34;
        });
      });
    } else {
      window.addEventListener('mousemove', (e) => { cursor.x = e.clientX; cursor.y = e.clientY; cursor.seen = true; });
    }
    if (shell) setInterval(() => shell.save(pet.serialize()), 20000);
    window.addEventListener('beforeunload', () => { if (shell && pet) shell.save(pet.serialize()); });
    if(shell){
      const kind=Transit.pick(false,storage);
      const dir=Math.random()<.5?-1:1;
      entrance={kind,dir,start:null};
      facing=drawnFacing=dir;
    }
    requestAnimationFrame(loop);
  }

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    const oldGround = groundY;
    groundY = Math.max(120, bottomInset || H);
    pondX = U.clamp(pondX,110,W-110);
    if (mode === 'ground' && support && support.kind === 'ground') { petY = groundY; }
    else if (mode === 'held') { dragTarget.y = Math.min(groundY, dragTarget.y + (groundY - oldGround)); }
    petX = U.clamp(petX, 50, W - 50);
  }

  function pushAudioState() {
    try { localStorage.setItem('nh_volume', String(Sfx.volume)); localStorage.setItem('nh_muted_v2', Sfx.muted ? '1' : '0'); } catch (e) { /* ignore */ }
    if (shell && shell.setAudioState) shell.setAudioState({ volume: Sfx.volume, muted: Sfx.muted });
  }

  // ================= 核心事件 =================
  let storage;
  try { storage = window.localStorage; } catch { /* 仅当前会话 */ }
  const notebook = window.NH.FieldJournal.create(storage);
  let journalUntil = 0;
  function observe(event, detail) {
    const title = notebook.record(event, detail);
    if (title) spawnText(U.clamp(petX, 90, W-90), Math.max(60, petY-190), '解锁 · '+title, '#ffe09c');
  }
  function helpStrike() {
    const a = pet.activity;
    if (!pet.command('strikeTap')) return;
    const perfect = a.meta.tapBonus >= 0.35;
    spawnText(pondX, waterY()-42, perfect ? '正中！' : a.meta.tapBonus ? '好配合' : '早了 · 交给夜鹭', perfect ? '#ffdd86' : '#cceeff');
    spawnParticle('ripple', fish.x || pondX, waterY(), {vx:0, vy:0, max:0.45, size:8});
  }
  function splashPond() {
    if (pondHidden) return;
    if (pet.command('clean', { kind: 'pond' })) {
      Sfx.play('splash');
      for (let k = 0; k < 8; k++) spawnParticle('drop', pondX + U.rand(-22, 22), waterY(), { vx: U.rand(-70, 70), vy: U.rand(-150, -60), max: U.rand(0.45, 0.7), size: U.rand(2, 3.4), color: 'rgba(150,200,240,0.95)' });
      spawnParticle('ripple', pondX, waterY(), { vx: 0, vy: 0, max: 0.8, size: 8 });
      showMood('exclaim');
    }
  }
  // 水池可自由拖动：X 绝对坐标，Y 用「距底部 → 顶端」的 0..1 比例保存，随地面/屏幕自适应。
  const POND_TOP = 60;
  function pondMaxY() { return Math.max(POND_TOP + 1, groundY - 15); }
  function waterY() { return U.lerp(pondMaxY(), POND_TOP, U.clamp(pondYRatio, 0, 1)); }
  function pondOnGround() { return waterY() >= groundY - 22; }
  function pondFloatingY() { return U.clamp(waterY() + 15, 70, groundY); }
  function pondFloatingSupport() { const y = pondFloatingY(); return { id: 'pond-float', kind: 'pond', x1: 50, x2: W - 50, y }; }
  function pondContains(x,y) {
    if (pondHidden) return false;
    const dx = (x-pondX)/112, dy = (y-waterY())/24;
    return dx*dx + dy*dy <= 1;
  }
  function pondHit(x,y) {
    if (pondHidden) return false;
    return fish.active && (Math.hypot((x-pondX)/2.25,y-waterY())<32 ||
      (fish.active && Math.hypot(x-fish.x,y-fish.y)<24));
  }
  function savePondPrefs() {
    try {
      localStorage.setItem('nh_pond_ratio', (pondX / Math.max(1, W)).toFixed(4));
      localStorage.setItem('nh_pond_y_ratio', U.clamp(pondYRatio, 0, 1).toFixed(4));
      localStorage.setItem('nh_pond_hidden', pondHidden ? '1' : '0');
    } catch (e) { /* ignore */ }
  }
  function setPondHidden(hidden) {
    pondHidden = !!hidden;
    if (pondHidden) pondDrag = null;
    if (pet) pet.command('setPondHidden', { hidden: pondHidden });
    savePondPrefs();
    if (shell && shell.setPondState) shell.setPondState({ hidden: pondHidden });
    lastIgnore = null;
    try { canvas.style.cursor = pondHidden ? 'default' : (pondContains(cursor.x, cursor.y) ? 'grab' : 'default'); } catch (e) { /* ignore */ }
  }
  function cue() {
    if (pondHidden) return;
    const c = pet.fishingCue();
    if (!c || c.kind === 'wait') return;
    const tease = c.kind === 'tease', perfect = c.bonus >= 0.35;
    const color = tease ? '#a9dcf7' : perfect ? '#ffcf58' : '#ffe5a5';
    const label = tease ? '试探 · 等一等' : perfect ? '咬口 · 正好！' : c.bonus ? '咬口 · 点一下' : '蓄力';
    ctx.save(); ctx.translate(fish.x, fish.y);
    ctx.strokeStyle = color; ctx.lineWidth = perfect ? 3 : 2;
    if (tease) ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.arc(0, 0, perfect ? 13 : 19, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]); ctx.textAlign = 'center'; ctx.font = 'bold 13px sans-serif';
    ctx.lineWidth = 4; ctx.strokeStyle = '#203c44'; ctx.strokeText(label, 0, -30);
    ctx.fillStyle = color; ctx.fillText(label, 0, -30); ctx.restore();
  }

  function wirePetEvents() {
    pet.bus.on('activity', () => {
      setAnimFromActivity();
      const event = {petted:'pet', sleep:'sleep', fly:'flight', play:'play'}[pet.activity.id];
      if (event) observe(event);
    });
    pet.bus.on('phase', () => setAnimFromActivity());
    pet.bus.on('mood', (m) => showMood(m.kind));
    pet.bus.on('poop', onPoop);
    pet.bus.on('sound', ({type}) => {
      if(type==='kwak' && pet.activity.id==='call') pet.activity.meta.callPending=true;
      else if(type==='squawk' && hold) Sfx.play(window.HeronAudio.grips[hold.part] || 'lift');
      else if(type==='peep' && chinT>1) Sfx.play('purr');
      else Sfx.play(type);
    });
    pet.bus.on("fishLeap", e => {
      if (pondHidden) return;
      if (e.phase !== "air") leapSplash(e.phase === "splash", swimX(e), "ripple");
    });
    pet.bus.on("swallow", e => { swallow = { ...e, start:performance.now() }; });
    pet.bus.on('catch', e => { onCatch(e); observe('fish',{ ...e.prey, perfect:pet.activity.meta.tapBonus>=0.35 }); });
    pet.bus.on('miss', () => onMiss());
    pet.bus.on('fed', ({food,overlay}) => {
      snack = {food, start:performance.now(), overlay, gulp:false};
      observe('feed');
      spawnHearts(3);
      const bp = beakPos();
      spawnParticle('toss', petX + facing * 22, petY - PET_SIZE - 64, { kind: food.id, tx: bp.x, ty: bp.y, vx: 0, vy: 0, max: 0.3 });
    });
    pet.bus.on('newPrey', (e) => {
      catchLabel('新猎物 +' + (e.bonus || 5) + 'exp', 24);
    });
    pet.bus.on('levelup', (e) => {
      Sfx.play('level');
      spawnText(px(), petY - PET_SIZE - 16, '⭐ Lv.' + e.level, '#ffd479');
      for (let i = 0; i < 8; i++) spawnParticle('star', px() + U.rand(-36, 36), py() + U.rand(-28, 28));
    });
  }

  function flee(){
    if(mode==='held'||departure)return;
    hover=support=null;mode='ground';fish.active=false;
    forceFlyTarget=null;
    pet.setActivity('fly',{escape:true,startled:true});
  }
  function setAnimFromActivity() {
    const a = pet.activity;
    const now = performance.now();
    swallow = null; chinPet = false;
    // 中途被拎起时保留抓取原点，失去支撑则从此刻的位置振翅离开。
    if(a.id!=='forage' && a.id!=='fly' && mode==='ground' &&
       (support?.kind==='pond' || (fish.active && !support))){
      fish.active=false;
      if(Math.abs(petY-groundY)>5){flee();return}
      support=groundSurface();
    }
    if (mode === "hover" && ["fly","forage"].includes(a.id)) { mode = "ground"; hover = null; }
    if(animName==='fly' && !fish.active && a.id!=='fly' && a.id!=='forage' && mode==='ground'){
      if(Math.hypot(petX-flyTo.x,petY-flyTo.y)>12){flee();return}
      support=flyTo.surface;
      Sfx.play(support?.kind==='window'?'perch':'land');
      if(support?.kind==='window')windowEvents.dock=now/1000;
    }
    // 离开爬墙：松手从墙上掉下来
    if (animName === 'climb' && a.id !== 'climb' && mode === 'wall') {
      mode = 'fall';
      fallV.x = climb.wall === 'left' ? 70 : -70; fallV.y = -40; support = null;
      pet.command('fallNow');
      return;
    }
    if (a.id === 'climb' && animName !== 'climb') {
      const edge = (pet.state.place && pet.state.place.edge) || (petX < W / 2 ? 'left' : 'right');
      climb.wall = edge; climb.dir = -1; climb.travel=0;
      climb.fromX=petX;climb.fromY=petY;climb.enter=0;
      mode = 'wall'; support = null;
      const from=viewMode==='side'?drawnFacing:0;
      setFacing(edge === 'left' ? 1 : -1);
      const key=HeronArt.turnKey(from,facing,viewMode==='back',false);
      climb.turn=from===facing ? null : HeronArt.turns[key];
    }
    let sub = a.anim, dur = a.duration === Infinity ? 3000 : a.duration;

    if (a.id === 'forage') {
      if (a.phase === 'approach') {
        if (!fish.active) {
          const dir = pondX >= petX ? 1 : -1;
          const spotX = U.clamp(pondX - dir * (PET_SIZE * HeronArt.strikeReach + 35), 70, W - 70);
          const onGround = !!(support && support.kind === 'ground');
          const floating = !pondOnGround();
          const toY = floating ? pondFloatingY() : groundY;
          approach = { fromX: petX, fromY: petY, toX: spotX, toY, air: floating || !onGround || Math.abs(petX - spotX) > 300, floating };
          Object.assign(fish,{ active:true, x:pondX, y:waterY() });
        }
        sub = approach.air ? 'fly' : 'walk';
        dur = a.meta.approachMs;
        setFacing(approach.toX >= approach.fromX ? 1 : -1);
        support = null;
      } else if (a.phase === 'watch') {
        if (approach.toX != null && !(a.meta.attempts > 0)) petX = approach.toX;
        if (pondOnGround()) { petY = groundY; support = groundSurface(); }
        else { support = pondFloatingSupport(); petY = support.y; }
        setFacing(pondX >= petX ? 1 : -1);
        sub = 'hunt-watch'; dur = a.meta.watchMs;
        fish.active = true; updateFish();
      } else if (a.phase === 'strike') {
        fish.y = waterY();
        strike.hitFx = false; strike.fromX = petX; strike.toX = fish.x || pondX;
        const dir = strike.toX >= petX ? 1 : -1;
        setFacing(dir);
        strike.toX -= dir * PET_SIZE * HeronArt.strikeReach;
        sub = 'hunt-strike'; dur = (a.meta && a.meta.strikeMs) || 480;
      } else if (a.phase === 'eat') {
        sub = 'hunt-eat'; dur = 2300;
      }
    } else if (a.id === 'fly') {
      startled = animName === 'alert' || !!a.meta?.shy || !!a.meta?.startled || attention.retreat > .48;
      flyFrom = { x: petX, y: petY };
      const tg = a.meta.escape ? {
        x:Escape.refuge(petX,W,cursor.seen?cursor.x:W/2),y:groundY,surface:groundSurface()
      } : pickFlyTarget(forceFlyTarget);
      forceFlyTarget = null;
      if(a.meta.escape){
        dur=a.duration=U.clamp(820+Math.hypot(tg.x-petX,tg.y-petY)*.76,940,1800);
        Sfx.play('flapOne');
      }
      flyTo = tg;
      const dist = Math.hypot(tg.x - petX, tg.y - petY);
      flyHeight = U.clamp(70 + dist * 0.10, 80, 160);
      flyHeight = Math.min(flyHeight, Math.max(40, Math.min(flyFrom.y, flyTo.y) - 58));
      setFacing(tg.x >= petX ? 1 : -1);
      impactVel += 2.4;   // 起跳前的压低蓄力
      support = null;
    }
    if (a.id !== 'forage' && fish.active) fish.active = false;
    glanceSpeed = U.rand(.78,1.18); glanceReach = U.rand(.53,1.05);
    if (sub==='wake') restTime = animName==='sleep' ? Math.max(0,(now-animStart)/1000) : 0;
    animName = sub; animStart = now; animDuration = dur;
  }

  // ================= 情绪图标气泡（无文字） =================
  function showMood(kind) {
    if (!kind) return;
    const now = performance.now();
    if (mood.kind === kind && now < mood.until) { mood.until = now + 1500; return; }
    mood = { kind, at: now, until: now + 1500 };
  }
  function drawMood(now) {
    return; // 用户要求：不显示头顶情绪气泡（内部 mood 状态保留，不影响行为/音效）
    if (!mood.kind) return;
    const life = (now - mood.at) / 1500;
    if (life >= 1) { mood.kind = null; return; }
    let sc;
    if (life < 0.12) sc = U.ease.outBack(life / 0.12);
    else if (life > 0.85) sc = 1 - (life - 0.85) / 0.15;
    else sc = 1;
    sc = Math.max(0.02, sc);
    // 气泡放在头顶偏后上方，并随脖子抬高一起上移 —— 不压住头和嘴
    let bx, by;
    {
      const k = drawSize / PET_SIZE;
      const h = headPoint();
      bx = U.clamp(h.x-facing*(h.y<76?58:18),30,W-30);
      by = Math.max(28,h.y-54*k-Math.sin(now/260)*2);

    }
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(sc, sc);
    // 气泡
    ctx.beginPath();
    const bw = 21, bh = 19, r = 12;
    ctx.moveTo(-bw + r, -bh); ctx.lineTo(bw - r, -bh); ctx.quadraticCurveTo(bw, -bh, bw, -bh + r);
    ctx.lineTo(bw, bh - r); ctx.quadraticCurveTo(bw, bh, bw - r, bh);
    ctx.lineTo(6, bh); ctx.lineTo(1, bh + 8); ctx.lineTo(-3, bh);
    ctx.lineTo(-bw + r, bh); ctx.quadraticCurveTo(-bw, bh, -bw, bh - r);
    ctx.lineTo(-bw, -bh + r); ctx.quadraticCurveTo(-bw, -bh, -bw + r, -bh);
    ctx.closePath();
    ctx.fillStyle = '#fffdf6'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = '#15171c'; ctx.lineJoin = 'round'; ctx.stroke();
    drawMoodIcon(mood.kind);
    ctx.restore();
  }
  function drawMoodIcon(kind) {
    const o = '#15171c';
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = 2.5; ctx.strokeStyle = o;
    if (kind === 'heart') {
      ctx.fillStyle = '#ff6b6b'; drawHeart(ctx, 0, -1, 9); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 9, 0, 0, Math.PI * 2); ctx.fillStyle = '#ff6b6b'; ctx.fill();
    } else if (kind === 'fish') {
      ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(14, -7); ctx.lineTo(14, 7); ctx.closePath();
      ctx.fillStyle = '#9fc4e8'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-2, 0, 10, 6.5, -0.05, 0, Math.PI * 2); ctx.fillStyle = '#9fc4e8'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = o; ctx.beginPath(); ctx.arc(-7, -1.5, 1.8, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'exclaim') {
      ctx.fillStyle = '#ff8a2a';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-3.5, -12, 7, 15, 3.5) : ctx.rect(-3.5, -12, 7, 15); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 9.5, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (kind === 'note') {
      ctx.fillStyle = '#3b4a63';
      ctx.beginPath(); ctx.ellipse(-5, 8, 4.6, 3.6, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-1, 7); ctx.lineTo(-1, -9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-1, -9); ctx.quadraticCurveTo(7, -8, 8, 0); ctx.stroke();
    } else if (kind === 'sweat') {
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.bezierCurveTo(9, -2, 9, 8, 0, 8); ctx.bezierCurveTo(-9, 8, -9, -2, 0, -12); ctx.closePath();
      ctx.fillStyle = '#7fb6ff'; ctx.fill(); ctx.stroke();
    } else if (kind === 'star') {
      ctx.fillStyle = '#ffd24a'; ctx.strokeStyle = '#15171c';
      ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd24a'; drawStar(ctx, 0, 0, 7.5, 5); ctx.fill();
    } else if (kind === 'sparkle') {
      ctx.fillStyle = '#ffd24a';
      drawStar(ctx, -3, -2, 8, 4); ctx.fill();
      ctx.fillStyle = '#fff3b0'; drawStar(ctx, 7, 6, 4.5, 4); ctx.fill();
    } else if (kind === 'no') {
      ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, Math.PI * 2); ctx.fillStyle = '#ff6b6b'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-5.5, -5.5); ctx.lineTo(5.5, 5.5); ctx.strokeStyle = '#fffdf6'; ctx.lineWidth = 3; ctx.stroke();
    } else if (kind === 'sun') {
      ctx.fillStyle = '#ffc83d'; ctx.strokeStyle = '#e0a21a'; ctx.lineWidth = 2.2;
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 8.5, Math.sin(a) * 8.5); ctx.lineTo(Math.cos(a) * 12.5, Math.sin(a) * 12.5); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(0, 0, 7.2, 0, Math.PI * 2); ctx.fillStyle = '#ffc83d'; ctx.fill(); ctx.stroke();
    } else if (kind === 'question') {
      ctx.font = '800 22px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#3b4a63'; ctx.fillText('?', 0, 0);
    } else if (kind === 'poop') {
      ctx.fillStyle = '#8a6a4a';
      ctx.beginPath(); ctx.ellipse(0, 5, 10, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, -2, 7, 4.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, -8, 4, 3.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  // ================= 便便 =================
  function onPoop({kind='poopStill'} = {}) {
    const floor = kind === 'poopFly' ? groundY : petY;
    poops.push({...HeronArt.dropPoint(kind,petX,petY,drawSize,drawnFacing,floor,W,H),
      at:performance.now(),size:U.rand(.85,1.1),falling:true});
    if (poops.length > 12) poops.shift();
  }
  function drawPoops(now,front=false) {
    for (let i = poops.length - 1; i >= 0; i--) {
      const p = poops[i];
      const impactShot = p.kind === 'poopImpact';
      if ((impactShot || (p.kind === 'poopScreen' && p.falling)) !== front) continue;
      const age = (now - p.at) / 1000;
      if (age > (impactShot ? 4.5 : 45)) { poops.splice(i, 1); continue; }
      const alpha = age > 35 ? 1 - (age - 35) / 10 : 1;
      if (HeronArt.drawDrop(ctx,p,age,alpha) && p.falling) {
        p.falling = false;
        for (let j=0;j<3;j++) spawnParticle('dust',p.x,p.y,{vx:U.rand(-18,18),vy:U.rand(-26,-8),max:.4,size:2.2});
      }
    }
  }

  // ================= 鼠标交互 =================
  function headPoint(p=curPose) {
    const side = viewMode === 'side', scale = drawSize/178;
    const h = side ? HeronArt.headAnchor(p) : {
      x:p.headDX*.3 + U.clamp(p.lookX,-1,1)*2,
      y:-54-p.neckLift*36-p.neckExtend*6+p.headDY*.45+p.sleep*14
    };
    const r = side ? p.tilt : p.tilt*(.35+.45*Math.max(p.fly||0,p.dangle||0));
    const x=h.x*p.squashX, y=h.y*p.squashY;
    return { x:px() + (side?facing:1)*scale*(p.bodyDX+x*Math.cos(r)-y*Math.sin(r)),
      y:petY-(gripping() || mode==='wall' ? 0 : footLift)+scale*(-118-p.bob-p.hop+p.crouch*14+x*Math.sin(r)+y*Math.cos(r)) };
  }
  function pickGrip(x,y) {
    const front=viewMode!=='side', dir=front?1:drawnFacing;
    const g=HeronArt.gripAt(curPose,(x-petX)*178/drawSize*dir,(y-petY+footLift)*178/drawSize,front);
    return Object.assign(g,{dir,x,y,prevX:x,prevY:y});
  }
  function hitTest(x, y) {
    const cx = px();
    if ((mode==='wall'||gripping()) && Math.abs(x-cx+facing*52)<14 &&
        Math.abs(y-petY+27)<27) return true;
    const k = drawSize / PET_SIZE;
    const h = headPoint(), bottom = petY+6;
    if (Math.hypot(x-h.x,y-h.y) <= 28*k) return true;
    const shoulder = petY-78*k;
    const f = U.clamp((shoulder-y)/Math.max(1,shoulder-h.y),0,1);
    if (y>=h.y && y<=shoulder && Math.abs(x-U.lerp(cx,h.x,f))<22*k) return true;
    if(Math.abs(x-cx)<=46*k && y>=petY-104*k && y<=bottom)return true;
    if(Math.abs(x-cx)>drawSize*1.25 || Math.abs(y-petY)>drawSize*2.8)return false;
    return ['head','wing','tail','foot'].includes(pickGrip(x,y).part);

  }

  function cancelDrag() {
    setPassThrough(true);
    releasedAt=null;
    if (pondDrag?.moved) savePondPrefs();
    pondDrag=null;
    if (dragging && dragStarted && mode==='held') onMouseUp();
    hold=null;
    dragging=dragStarted=dragMoved=false;
  }

  function onMouseDown(e) {
    releasedAt=null;
    if (e.button !== 0) return;
    if (['watch', 'strike'].includes(pet.activity.phase) && (hitTest(e.clientX,e.clientY) || pondHit(e.clientX,e.clientY))) {
      helpStrike(); return;
    }
    if (mode !== 'held') {
      // 点地上的便便 → 扫掉；点水洼 → 溅水（小互动）
      for (let i = poops.length - 1; i >= 0; i--) {
        const p = poops[i];
        if (!p.falling && Math.hypot(e.clientX - p.x, e.clientY - (p.y - 4)) < 24 * p.size) {
          poops.splice(i, 1);
          pet.command('clean', { kind: 'poop' });
          for (let k = 0; k < 5; k++) spawnParticle('dust', p.x + U.rand(-10, 10), p.y, { vx: U.rand(-40, 40), vy: U.rand(-40, -10), max: 0.45, size: U.rand(2.5, 4.5) });
          showMood('sparkle');
          return;
        }
      }
      if (!pondHidden && pondContains(e.clientX, e.clientY) && pet.activity.id !== 'forage') {
        // 按住水池可自由拖动到桌面任意位置；松手未移动则视为点水溅水互动。
        pondDrag = { startX: e.clientX, startY: e.clientY, startPondX: pondX, startWaterY: waterY(), moved: false };
        return;
      }
      if (pondHit(e.clientX,e.clientY)) {
        splashPond();
        return;
      }
    }
    if (!hitTest(e.clientX, e.clientY)) return;
    // 蹦跳时点它：跟着点、越点越兴奋（小游戏式互动）
    if (pet.activity.id === 'play' && pet.command('playTap')) {
      impactVel += 1.6; animStart = performance.now();   // 每次点击都从蓄力开始重新跳
      spawnParticle('star', petX + U.rand(-20, 20), petY - PET_SIZE * 0.9 + U.rand(-10, 10), { vx: U.rand(-30, 30), vy: U.rand(-60, -30), max: 0.6 });
      Sfx.play('peep');
      return;
    }
    if (mode !== 'ground' && mode !== 'wall' && mode !== 'hover') return;
    // 先不进入抓取：等真的拖动了（>6px）才算「拎起来」，单击就只是摸头（不再误触发拎起/尖叫/下落）
    hold=pickGrip(e.clientX,e.clientY);
    dragging = true; dragMoved = false; dragStarted = false;
    downPos.x = e.clientX; downPos.y = e.clientY;
    grabOff.x = e.clientX - petX;
    grabOff.y = e.clientY - (petY - drawSize * 0.663);
    dragTarget.x = petX; dragTarget.y = petY;
    vel.x = 0; vel.y = 0;
  }

  function onMouseMove(e) {
    cursor.x = e.clientX; cursor.y = e.clientY; cursor.seen = true;
    if (e.buttons===0 && (pondDrag || dragging)) { cancelDrag(); return; }
    if (pondDrag) {
      const dx = e.clientX - pondDrag.startX, dy = e.clientY - pondDrag.startY;
      if (!pondDrag.moved && Math.hypot(dx, dy) > 4) pondDrag.moved = true;
      if (pondDrag.moved) {
        pondX = U.clamp(pondDrag.startPondX + dx, 110, W - 110);
        const span = Math.max(1, pondMaxY() - POND_TOP);
        pondYRatio = U.clamp((pondMaxY() - (pondDrag.startWaterY + dy)) / span, 0, 1);
      }
      return;
    }
    if (!dragging) return;
    if (!dragMoved && Math.abs(e.clientX - downPos.x) + Math.abs(e.clientY - downPos.y) > 6) {
      dragMoved = true;
      if (!dragStarted && (mode === 'ground' || mode === 'wall' || mode === 'hover')) {
        dragStarted = true;

        hover = null; mode = 'held';
        impactVel -= 2.4;               // 被提起来：身体先被拉长一下
        pet.command('grab');
      }
    }
    if (!dragMoved) return;
    if(hold){hold.x=e.clientX;hold.y=e.clientY}
    dragTarget.x = U.clamp(e.clientX - grabOff.x, 30, W - 30);
    dragTarget.y = U.clamp(e.clientY - grabOff.y + drawSize * 0.663, 8, groundY);
  }

  function onMouseUp(e) {
    if (pondDrag) {
      const d = pondDrag; pondDrag = null;
      if (d.moved) savePondPrefs();
      else splashPond();
      return;
    }
    if (!dragging) return;
    dragging = false;
    if(hold&&dragStarted){
      if(hold.part==='foot')releaseRoll=hold.angle;
      else {
        swing=U.clamp(swing+hold.angle,-1.2,1.2);
        swingVel=U.clamp(swingVel+hold.omega,-7,7);
      }
    }
    hold=null;
    if (!dragMoved) {
      // 点击：只摸头（不触发抓取/尖叫/下落）
      if (mode === 'ground' && pet.command('pet')) { spawnHearts(3); impactVel += 1.1; }
      return;
    }
    if (mode !== 'held') return;
    const near = dropTarget();
    if (near) {
      support = near; pet.command('drop'); land(2); return;
    }
    const wall = wallNear(petX,petY);
    if (wall && Math.hypot(vel.x,vel.y)<380) {
      const pt = wallPoint(wall);
      petX = pt.x; petY = pt.y; carry = 0; windowEvents.dock = performance.now()/1000;
      Sfx.play("perch");
      support = wall; mode = "ground"; setFacing(wall.facing);
      pet.command("drop"); pet.command("landed"); return;
    }

    mode = 'fall';
    fallV.x = U.clamp(vel.x * 0.85, -900, 900);
    fallV.y = U.clamp(vel.y * 0.55, -650, 260);
    pet.command('drop');
  }

  function onContextMenu(e) {
    e.preventDefault();
    if (shell) shell.showMenu(pet.feedStatus());
  }

  function onShellAction(a) {
    if (!a || !a.name || departure) return;
    if(a.name==='depart'){
      const now=performance.now();
      const current=entrance?.frame;
      const x=current?.x ?? petX, y=current?.y ?? petY;
      const dir=x<W/2?-1:1;
      const kind=Transit.pick(true,storage);
      departure={...Transit.plan(kind,true,x,y,W,H,dir),
        from:viewMode==='side'?drawnFacing:0,pose:{...(current?.p ?? curPose)},
        back:viewMode==='back',start:now};
      // 需要地面借力的路线，先从当前高度扑翼落下。
      if (['bounce','peek'].includes(kind) && groundY-y>8) {
        departure.drop=.58; departure.high=y; departure.y=groundY;
      }
      entrance=null;
      shell.save(pet.serialize());
      return;
    }
    if (!pet) return;
    if(!['actionGap','perchStatus','inspectPerches','journal','setVolume','mute','toggleMute','togglePond','resetPond','setTimeMode'].includes(a.name)) entrance=null;
    switch (a.name) {
      case 'actionGap': pet.setActionGap(a.payload); break;
      case 'inspectPerches': inspectUntil=performance.now()+8000; perchStatus=a.payload; break;
      case 'perchStatus': perchStatus=a.payload; break;
      case 'journal': journalUntil = journalUntil > performance.now() ? 0 : performance.now()+12000; break;
      case 'fishTogether':
        if (mode !== 'ground' || pet.state.sleepLock || ['sleep','forage','eat_fed','poop','fly','climb'].includes(pet.activity.id)) { showMood('question'); break; }
        pet.setActivity('forage');
        spawnText(U.clamp(petX,110,W-110), Math.max(55,petY-160), '蓝圈等，金圈点鱼，也可旁观', '#ffdd86'); break;
      case 'pet': if (pet.command('pet')) { spawnHearts(3); impactVel += 1.8; } break;
      case 'play': pet.command('play'); break;
      case 'call': pet.command('call'); break;
      case 'sleep': pet.command('sleep'); break;
      case 'sleepLock': {
        const on = !!(a.payload && a.payload.on);
        pet.command('setSleepLock', { on });
        if (shell && shell.setSleepLock) shell.setSleepLock(on);
        showMood(on ? 'heart' : 'question');
        break;
      }
      case 'wake': pet.command('wake'); break;
      case 'feed': pet.command('feed', a.payload); break;
      case 'perform': {
        const id=a.payload?.id;
        if (!window.NH.DATA.states.manual.includes(id)) break;
        if (!['ground','hover'].includes(mode) || ['fly','forage'].includes(pet.activity.id)) {
          pendingAction=id; showMood('heart'); break;
        }
        pendingAction=null;
        pet.setActivity(id);
        break;
      }
      case 'setTimeMode':
        if (a.payload && a.payload.mode) { pet.command('setTimeMode', a.payload); if (shell) shell.setTimeMode(a.payload.mode); }
        break;
      case 'toggleMute': {
        Sfx.toggle();
        pushAudioState();
        showMood(Sfx.muted ? 'no' : 'note');
        break;
      }
      case 'mute': {
        Sfx.setMuted(a.payload && a.payload.muted != null ? a.payload.muted : true);
        pushAudioState();
        showMood(Sfx.muted ? 'no' : 'note');
        break;
      }
      case 'setVolume': {
        const v = a.payload && typeof a.payload.volume === 'number' ? a.payload.volume : 0.7;
        Sfx.setVolume(v);
        if (v > 0) Sfx.setMuted(false);
        pushAudioState();
        showMood('note');
        break;
      }
      case 'flee': if(mode==='ground'||mode==='hover')flee();break;
      case 'flyTop': if(mode!=='ground'&&mode!=='hover')break;forceFlyTarget = 'top'; pet.setActivity('fly'); break;
      case 'flyGround': if(mode!=='ground'&&mode!=='hover')break;forceFlyTarget = 'ground'; pet.setActivity('fly'); break;
      case 'togglePond': setPondHidden(!pondHidden); break;
      case 'resetPond': pondX = U.clamp(W * 0.28, 110, W - 110); pondYRatio = 0; savePondPrefs(); break;
      // —— 调试指令（截图验证用） ——
      case '__forage': pet.setActivity('forage'); break;
      case '__strike': { pet.setActivity('forage'); const a = pet.activity; a.phase = 'strike'; a.phaseT = 0; pet.bus.emit('phase', { id: 'forage', phase: 'strike' }); break; }
      case '__watch': pet.setActivity('forage'); break;
      case '__fly': forceFlyTarget = Math.random() < 0.6 ? 'top' : 'ground'; pet.setActivity('fly'); break;
      case '__courtship': pet.setActivity('courtship'); break;
      case '__alert': pet.setActivity('alert'); break;
      case '__held': mode = 'held'; dragTarget.x = petX; dragTarget.y = petY; pet.command('grab'); break;
      case '__throw': mode = 'fall'; petY = groundY - 150; fallV.x = 220; fallV.y = -30; pet.command('grab'); pet.command('drop'); break;
      case '__eat': pet.command('feed', { foodId: 'fish' }); break;
      case '__sleep': pet.command('sleep'); break;
      case '__poop': pet.setActivity('poop'); break;
      case '__climb': pet.setActivity('climb'); break;
      case '__walk': pet.setActivity('walk'); break;
      default: break;
    }
  }

  // 保留落脚比例，窗口缩放时与拖动共用同一个目标点。
  // 以窗口采样间隔估速，而不是把一次平台更新当作一帧位移。
  function followSurface(dt, now) {
    const old = hover?.surface || support;
    const wall = old.source === "wall";
    const sf = Perch.resolve(wall ? walls : winSurfaces(), old, wall ? (old.anchor || Perch.contact(old)).y : petX);
    if (!sf) {
      windowEvents.lost = now/1000;
      flee(); return true;
    }
    const resize = wall ? (sf.y2-sf.y1)-(old.y2-old.y1) : (sf.x2-sf.x1)-(old.x2-old.x1);
    const move = wall ? sf.x-old.x : (sf.x1+sf.x2-old.x1-old.x2)/2;
    if (Math.abs(resize) >= 1) {
      windowEvents.size = now/1000; windowEvents.resize = Math.tanh(resize/12);
    }
    if (Math.abs(move) >= 1) {
      windowEvents.move = now/1000; windowEvents.drift = Math.tanh(move/16);
    }
    if (wall) {
      const pt = wallPoint(sf);
      if(Math.hypot(pt.x-petX,pt.y-petY)>75){flee();return true}
      carry = Math.max(carry*Math.exp(-dt*6), Math.min(1,Math.hypot(pt.x-petX,pt.y-petY)/24));
      const blend=1-Math.exp(-dt*26);
      petX=U.lerp(petX,pt.x,blend);petY=U.lerp(petY,pt.y,blend);
      support=sf; setFacing(sf.facing); return true;
    }
    const r = hover?.relX ?? Perch.ratio(old,petX);
    const { x } = Perch.contact(sf,r), dx = x-petX;
    const delta = Math.hypot(x-Perch.anchor(old,r),sf.y-old.y);
    if(delta>110){flee();return true}
    if (!hover && delta < .1) { support = sf; return false; }
    if (!hover) {
      hover = {relX:r, t:0, lastMove:now-80, speed:0, phase:"run"};
      mode = "hover"; support = null;
    }
    hover.surface = sf; hover.t += dt;
    if (delta > .05) {
      // 相邻窗口样本偶尔挤在两帧内，单次尖峰不应触发起飞。
      const speed = delta*1000/U.clamp(now-hover.lastMove,16,180);
      hover.speed = U.lerp(hover.speed,speed,.55);
      hover.lastMove = now;
    }
    const still = now-hover.lastMove > 170;
    const wasFlying = hover.phase === "glide" || hover.phase === "land";
    const gap = Math.hypot(dx,sf.y-petY);
    hover.phase = HeronArt.followPhase({
      phase:hover.phase, dx, dy:sf.y-petY, speed:hover.speed, still,
      resting:pet.state.sleepLock || pet.activity.id === "sleep", moved:delta>.05
    });
    const flying = hover.phase === "glide" || hover.phase === "land";
    if (flying) {
      const lift = hover.phase === "land" ? 0 : U.clamp(12+gap*.23,14,48);
      petX += dx*(1-Math.exp(-dt*9));
      petY += (Math.max(122,sf.y-lift)-petY)*(1-Math.exp(-dt*11));
    } else {
      const speed=hover.phase==='run'?205:570;
      petX+=U.clamp(dx,-speed*dt,speed*dt);
      petY+=U.clamp(sf.y-petY,-570*dt,570*dt);
    }
    if (Math.abs(dx)>2 && hover.phase !== "carry") setFacing(dx);
    const touchdown = hover.phase === "land" && Math.abs(sf.y-petY)<2 && Math.abs(x-petX)<18;
    if (touchdown || (still && gap < 2)) {
      petY = sf.y;
      if (wasFlying) { windowEvents.dock = now/1000; impactVel += 1.8; settledAt = now; spawnDust(2); }
      if (Math.abs(x-petX)<2) {
        petX = x; support = sf; mode = "ground"; hover = null;
      } else hover.phase = "run";
    }
    return true;
  }

  // ================= 落点物理 =================
  function land(strength) {
    const sf = support || groundSurface();
    const vy = Math.abs(fallV.y);
    if(strength===2 || vy>125) Sfx.play(sf.kind==='window'?'perch':'land');
    if (strength === 1 && vy > 210) {
      // 弹一下（二次落地更轻）
      petY = sf.y;
      fallV.y = -vy * 0.32; fallV.x *= 0.55;
      mode = 'fall';
      impactVel += Math.min(6.5, vy * 0.011);
      spawnDust(5);
      return;
    }
    petY = sf.y;
    if (sf.kind === 'window') sf.relX = U.clamp((petX - sf.x1) / Math.max(1, sf.x2 - sf.x1), 0, 1);
    settledAt = performance.now(); mode = 'ground';
    if (sf.kind === 'window') windowEvents.dock = settledAt/1000;
    fallV.x = 0; fallV.y = 0; vel.x = 0; vel.y = 0;
    impactVel += 2.6;
    spawnDust(strength === 2 ? 2 : 3);
    pet.command('landed');
  }

  function spawnDust(n) {
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? 1 : -1;
      spawnParticle('dust', petX + dir * U.rand(6, 22), petY - 1, {
        vx: dir * U.rand(24, 70), vy: U.rand(-26, -6), max: U.rand(0.35, 0.6), size: U.rand(3, 5.5),
      });
    }
  }

  // ================= 移动 / 物理更新 =================
  function updateMovement(dt, now) {
    const a = pet.activity;

    if (mode === 'held') {
      // 速度由指针位移决定，避免悬摆反过来影响下一帧的速度。
      if(hold){
        const k=1-Math.exp(-dt*17);
        vel.x=U.lerp(vel.x,U.clamp((hold.x-hold.prevX)/dt,-2400,2400),k);
        vel.y=U.lerp(vel.y,U.clamp((hold.y-hold.prevY)/dt,-2400,2400),k);
        hold.prevX=hold.x;hold.prevY=hold.y;
      }else{
        petX=dragTarget.x;petY=dragTarget.y;
      }
      // 被拎着左右猛甩：扑翅挣扎、叫一声（0.8s 间隔）
      if (Math.abs(vel.x) > 520 && performance.now() - lastShakeSquawk > 800) {
        lastShakeSquawk = performance.now();
        Sfx.play('squawk');
        impactVel += 1.6;
      }
      return;
    }
    if (!gripping()) carry = 0;
    if (mode === "hover") { followSurface(dt,now); return; }
    hover = null;
    if (mode === 'wall') {
      // 锚点在爪尖。向下移动只反向换爪，身体始终保持直立。
      if(climb.enter<1){
        climb.enter=U.clamp(climb.enter+dt/.46,0,1);
        const k=U.ease.inOut(climb.enter);
        const edge=climb.wall==='left'?6:W-6;
        const origin=HeronArt.wallOrigin({x:edge,y:0},facing,drawSize);
        petX=U.lerp(climb.fromX,origin.x,k);
        petY=U.lerp(climb.fromY,U.clamp(climb.fromY,158,groundY-36),k);
        return;
      }
      const nextY=U.clamp(petY+climb.dir*17*dt,158,groundY-22);
      climb.travel+=nextY-petY;
      petY=nextY;
      if(petY<=158)climb.dir=1;
      if(petY>=groundY-22)climb.dir=-1;
      if (Math.random() < 0.004) climb.dir = -climb.dir;
      return;
    }
    if (mode === 'fall') {
      const prevY = petY;
      fallV.y += 2300 * dt;
      petX += fallV.x * dt;
      let newY = prevY + fallV.y * dt;
      if (petX < 34) { petX = 34; fallV.x = Math.abs(fallV.x) * 0.45; }
      if (petX > W - 34) { petX = W - 34; fallV.x = -Math.abs(fallV.x) * 0.45; }
      if (fallV.y > 0) {
        const sf = landingSurface(petX, prevY, newY);       // 先碰到哪层就落在哪层（窗口顶或地面）
        if (sf) { petY = sf.y; support = sf; land(1); }
        else petY = Math.min(newY, groundY);
      } else petY = newY;
      vel.x = fallV.x; vel.y = fallV.y;
      return;
    }

    if(a.id!=='fly' && !(a.id==='forage' && a.phase==='approach')){
      if (!support || support.kind === "ground") support = groundSurface();
      else if (support.kind !== "pond" && followSurface(dt,now)) return;
      petY = support.y;
    }

    // 飞行：从 (flyFrom) 划弧线到目标平台 (flyTo)
    if (animName === 'fly' && a.id === 'fly') {
      const prog = U.clamp(a.t / animDuration, 0, 1);
      const e = U.ease.inOut(prog);
      petX = U.lerp(flyFrom.x, flyTo.x, e);
      const baseY = U.lerp(flyFrom.y, flyTo.y, e);
      const arc = Math.sin(Math.PI * U.clamp((prog - 0.03) / 0.94, 0, 1));
      petY = baseY - flyHeight * Math.pow(arc, 0.9);
      support = null;
      if (prog >= 1) { petX = flyTo.x; petY = flyTo.y; support = flyTo.surface; if (support?.source !== "wall" && support && support.kind === 'window') support.relX = U.clamp((petX - support.x1) / Math.max(1, support.x2 - support.x1), 0, 1); impactVel += 2.4; }
      return;
    }

    // 捕食：飞/走到最低处的水池边
    if (a.id === 'forage' && a.phase === 'approach') {
      const k = U.clamp(a.phaseT / animDuration, 0, 1);
      const e = U.ease.inOut(k);
      petX = U.lerp(approach.fromX, approach.toX, e);
      const baseY = U.lerp(approach.fromY, approach.toY, e);
      if (approach.air) {
        const h = Math.min(110, 40 + Math.abs(approach.toX - approach.fromX) * 0.12);
        petY = baseY - h * Math.sin(Math.PI * k);
        support = null;
      } else petY = approach.toY;
      if (k >= 1) {
        petX = approach.toX; petY = approach.toY;
        support = approach.floating ? pondFloatingSupport() : groundSurface();
      }
      return;
    }
    // 捕食：直接冲向鱼
    if (a.id === 'forage' && a.phase === 'strike') {
      const k = U.clamp(a.phaseT / animDuration, 0, 1);
      petX = U.lerp(strike.fromX, strike.toX, U.ease.inOut(U.clamp(k/0.68, 0, 1)));
      return;
    }

    if (a.id === 'walk' || a.id === 'follow') {
      const lo = support.x1 + 22, hi = support.x2 - 22;
      if (a.id === 'walk') {
        if (a.meta.shy) {
          setFacing(a.meta.awayDir);
          if ((petX <= lo && facing < 0) || (petX >= hi && facing > 0)) return;
        } else if (petX <= lo) setFacing(1); else if (petX >= hi) setFacing(-1);

        petX = U.clamp(petX + facing * species.motion.walkSpeed * (a.meta.shy ? 1 : HeronArt.pace(a.t/1000)) * dt, lo, hi);
      } else if (cursor.seen) {
        const dx = cursor.x - petX;
        if (Math.abs(dx) > 52) {
          setFacing(dx > 0 ? 1 : -1);
          petX = U.clamp(petX + facing * species.motion.followSpeed * dt, lo, hi);
        }
      }
    }
    petX = U.clamp(petX, 34, W - 34);
  }

  // ================= 姿态合成 =================
  const FAST_KEYS = ['plumeA','plumeB','neckX', 'neckY', 'nearLift', 'farLift', 'nearOut', 'farOut', 'footAX', 'footAY', 'footBX', 'footBY', 'bob', 'tilt', 'squashX', 'squashY', 'crouch', 'wingLift', 'wingOut', 'beakOpen', 'fly', 'beatPower', 'legTrail', 'dangle', 'stride', 'legLift', 'display', 'alert', 'eyeScale', 'fierce', 'kick', 'crestSway', 'crestAdd', 'jitter', 'breath', 'bodyDX', 'hop'];
  const LAG_KEYS = ['headDX', 'headDY', 'headTilt', 'neckExtend', 'neckLift', 'neckBend', 'tailTilt', 'lookX'];
  // 目标差很大时，指数缓动的第一帧仍会跳变。限制每秒最大变化量，接近目标后自然减速。
  const MAX_RATE = {tilt:5, headTilt:6, headDX:260, headDY:330, neckExtend:7, neckBend:220, tailTilt:6, squashX:3, squashY:3, neckLift:9, wingLift:8, wingOut:8, fly:8, legTrail:6, stride:9, dangle:8};
  function easeChannel(p, target, key, weight, dt) {
    const delta = (target[key]-p[key])*weight;
    const limit = MAX_RATE[key];
    p[key] += limit ? U.clamp(delta,-limit*dt,limit*dt) : delta;
  }

  function updateAttention(dt) {
    const d = Math.hypot(cursor.x-petX, cursor.y-petY+PET_SIZE*.8);
    const near = cursor.seen ? U.ease.inOut(U.clamp((360-d)/230,0,1)) : 0;
    const shy = pet.activity.meta?.shy;
    const close = animName === 'petted' ? 0 : U.clamp((82-d)/66,0,1);
    const ease = (v, target, speed) => v + (target-v)*(1-Math.exp(-dt*speed));
    attention.focus = ease(attention.focus, near, near > attention.focus ? 9 : 4);
    attention.curiosity = ease(attention.curiosity, attention.focus, 3.5);
    attention.retreat = ease(attention.retreat, near*(shy ? 1 : close), close ? 10 : 5);
  }

  function updatePose(dt, now) {
    const a = pet.activity;
    const t = a.id === 'forage' ? a.phaseT/1000 : a.id==='fly' ? a.t/1000 : Math.max(0,(now-animStart)/1000);
    if (a.id==='call' && a.meta.callPending && a.t>=a.duration*.4) {
      a.meta.callPending=false;
      Sfx.play('kwak',true);
    }
    const scan = animName==='look';
    const sampleT = scan ? Math.min(2.19,t*glanceSpeed) : t;
    const target = HeronArt.poseTarget(animName, sampleT, {
      restTime, chin:chinPet, speed:Math.hypot(vel.x,vel.y), running:a.meta?.shy, slope, startled,
      tMs:t*1000, durationMs:animDuration, taps:a.meta?.taps || 0, legPhase:walkPhase, moving:movedThisFrame>.05,
      recoil:!!(a.id === 'forage' && a.phase === 'watch' && a.meta.recoil && t*1000 < 450)
    });
    if (scan) {
      target.neckLift *= glanceReach; target.neckBend *= glanceReach;
      target.neckExtend *= glanceReach;
    }
    if (mode === "hover" || (mode === "ground" && a.id !== "forage")) {
      HeronArt.perchMotion(target, (hover?.surface || support)?.source, {
        phase:hover?.phase, t:hover?.t, legPhase:walkPhase, moving:movedThisFrame>.05,
        landing:hoverLand, carry, settle:(now-settledAt)/430
      });
    }
    HeronArt.huntMotion(target,animName,a.meta?.plan,t*1000/animDuration);
    const onWindow = mode === 'hover' || (mode === 'ground' && support?.kind === 'window');
    if (!pet.state.sleepLock && a.id !== 'sleep' && a.id !== 'forage' && (onWindow || mode === 'fall')) {
      HeronArt.windowMotion(target, now/1000, {...windowEvents,
        drift:(windowEvents.drift || 0) * (viewMode === 'side' ? drawnFacing : 1)});
    }
    // 视线先追随，停留再歪头。抓起、睡眠和捕猎时清掉过期手势。
    if (cursor.seen && mode === 'ground' && ['idle','look','walk','follow','petted','beg','alert','tilt','eat_fed'].includes(animName)) {
      const dir = viewMode === 'side' ? drawnFacing : 1;
      const dx = Math.tanh((cursor.x-petX)*dir/120);
      const dy = Math.tanh((cursor.y-petY+PET_SIZE*.8)/135);
      if (dragging || pondDrag || ['petted','eat_fed'].includes(animName)) {
        gesture = {};
        target.lookX = U.lerp(target.lookX,dx,attention.focus*.86);
      } else {
        const h = headPoint();
        const crown = Math.hypot(cursor.x-h.x,cursor.y-h.y+14)<27 && cursor.y<h.y+5;
        HeronArt.trackPointer(gesture,cursor.x,cursor.y,now/1000,Math.hypot(cursor.x-h.x,cursor.y-h.y),crown);
        HeronArt.pointerMotion(target,gesture,now/1000,{...attention,dx,dy,shy:a.meta?.shy || pet.state.affinity<20});
      }
    } else gesture = {};
    HeronArt.alignBill(target, animName, t * 1000 / animDuration, petY - footLift - waterY(), drawSize);
    // 出击啄到水面的那一刻（k=0.72）：水花 + 涟漪，给时机小游戏一个可见落点
    if (animName === 'hunt-strike' && !strike.hitFx) {
      const kk = t / (animDuration / 1000 || 0.48);
      if (kk >= 0.72) {
        strike.hitFx = true;
        leapSplash(true,fish.x || pondX);
      }
    }
    // 用户关键帧（骨骼/时间轴编辑）叠加：在程序姿态之上按时间插值覆盖
    HeronArt.applyKeyframes(animName, animDuration > 0 ? U.clamp(t * 1000 / (window.NH_TWEAKS?.[animName]?.dur || animDuration), 0, 1) : 0, target);

    // 站在较高的细线上时收颈，保持头冠可见；不改变脚下锚点或捕鱼。
    if (support && support.kind==='window' && mode==='ground' && target.neckLift>0) {
      const clearance = headPoint(target).y-29;
      if (clearance<0) target.neckLift = Math.max(0,target.neckLift+clearance/(viewMode==='side'?36:22));
    }
    if(mode==='held'&&hold){
      hold.clearance=(groundY-hold.y)*178/drawSize;
      hold.lift=(downPos.y-hold.y)*178/drawSize;
      hold.startLift??=curPose.neckLift;
      hold.vy=vel.y*178/drawSize;
      HeronArt.gripPose(target,hold,t,Math.hypot(vel.x,vel.y));
    }
    const fed = a.id === 'eat_fed';
    const food = fed ? a.meta.food : animName === 'hunt-eat' ? a.meta.caught : null;
    target.prey = HeronArt.heldPrey(animName,food,fed ? food?.size : a.meta?.plan?.size,t,animDuration);
    if (swallow && (fed || animName === 'hunt-eat')) {
      HeronArt.swallowMotion(target,swallow,now-swallow.start);
    }

    // 飞行、攀爬、抓取和捕猎保留原来的运动，仅叠加接食和吞咽。
    if (snack) {
      const elapsed=Math.max(0,now-snack.start);
      if (elapsed>=1700) snack=null;
      else if (snack.overlay || !fed) {
        const k=elapsed/1700;
        const pulse=Math.sin(Math.PI*U.clamp((k-.48)/.39,0,1));
        target.prey=HeronArt.heldPrey('eat_fed',snack.food,snack.food.size,elapsed/1000,1700);
        target.beakOpen=Math.max(target.beakOpen,.78*Math.sin(Math.PI*Math.min(1,k/.8)));
        target.headTilt-=.32*pulse;
        target.neckLift+=.18*pulse;
        target.eyeBlink=Math.max(target.eyeBlink,pulse);
        if (!snack.gulp && elapsed>=1100) { snack.gulp=true; Sfx.play('gulp'); }
      }
    }
    // 眨眼（不打断正在闭眼的表情）
    if (target.eyeBlink < 0.1) {
      if (now > blinkAt) { blinkT = 0.16; blinkAt = now + U.rand(2400, 5400); }
      if (blinkT > 0) {
        blinkT = Math.max(0, blinkT-dt);
        const phase = 1-blinkT/.16;
        target.eyeBlink = Math.max(target.eyeBlink, U.ease.inOut(Math.min(phase/.38,(1-phase)/.62)));
      }
    } else blinkT = 0;

    // —— 物理弹簧：挤压 / 钟摆 / 腿滞后 ——
    impactVel += (-impact * 190 - impactVel * 15) * dt;
    impact += impactVel * dt;
    if (impact > 0.9) { impact = 0.9; impactVel *= -0.3; }

    const heldOrFall = (mode === 'held' || mode === 'fall');
    const screenDir = viewMode === 'side' ? drawnFacing : 1;
    const targetSwing = heldOrFall && !hold ? U.clamp(vel.x * screenDir * .0011,-.55,.55) : 0;
    swingVel += ((targetSwing - swing) * 110 - swingVel * 12) * dt;
    swing += swingVel * dt;
    const targetLeg = heldOrFall ? U.clamp(swing * 1.5 + swingVel * 0.07, -1.0, 1.0) : 0;
    legSwingVel += ((targetLeg - legSwing) * 80 - legSwingVel * 7) * dt;
    legSwing += legSwingVel * dt;

    // 物理挤压、转向和摆动只叠加一次，不反馈给下一帧。
    curPose = smoothedPose;
    // 平滑：身体快、头/尾慢（重叠动作）
    const kFast = 1 - Math.exp(-dt * 22);
    const kLag = 1 - Math.exp(-dt * (['alert','courtship'].includes(animName)?32:14));
    for (const k of FAST_KEYS) easeChannel(curPose,target,k,kFast,dt);
    for (const k of LAG_KEYS) easeChannel(curPose,target,k,kLag,dt);
    // 停步时只收步幅，保留最后的脚相位，避免腿倒放回零。
    if (target.stride) curPose.legPhase = target.legPhase;
    if (target.fly || curPose.fly < .01) curPose.wingFlap = target.wingFlap;
    if (animName === 'hunt-strike' || animName === 'hunt-eat') Object.assign(curPose, target);
    curPose.prey = target.prey;
    curPose.eyeBlink = target.eyeBlink;
    curPose.sleep = target.sleep;
    if ((animName==='sleep' && t>.18) || animName==='wake') {
      for(const key of ['headDX','headDY','headTilt','neckLift','footAY','footAX'])
        curPose[key]=target[key];
    }

    // 翅膀扇动声与画面对齐：每个下扑周期触发一次单拍风声
    if (animName === 'fly' || mode === 'hover') {
      const ws = Math.sin(curPose.wingFlap || 0);
      if (lastWingSin > 0.05 && ws <= 0.05) Sfx.play('flapOne');
      lastWingSin = ws;
    } else lastWingSin = 0;

    // 理羽啄梳声与画面同步：每 1.1 s 一段，0.28–0.9 s 内每 0.33 s 啄梳一下 → 一声轻羽响
    if (animName === 'preen') {
      const zt = t % 1.1;
      if (zt >= 0.28 && zt < 0.9) {
        // 与 pose 的 nib = sin(6π·τ) 峰值对齐：0.62s 内 6 次啄梳，峰值间隔 0.1033 s
        const bi = Math.floor((zt - 0.28 - 0.052) / 0.1033);
        if (bi >= 0 && bi <= 5) {
          const beat = Math.floor(t / 1.1) * 6 + bi;
          if (beat !== lastPreenBeat) { lastPreenBeat = beat; Sfx.play('rustleOne'); }
        }
      }
    } else lastPreenBeat = -1;

    curPose = { ...smoothedPose };
    for(const k of Object.keys(curPose))if(k.startsWith("pin"))delete curPose[k];
    for(const k of Object.keys(target))if(k.startsWith("pin"))curPose[k]=target[k];
    // 叠加物理量
    curPose.tilt += swing; curPose.legSwing = legSwing;
    // 挤压拉伸（体积近似保持）：落地/被捏压缩，下落被拉长一点点
    const sq = U.clamp(impact, -0.5, 0.9);
    curPose.squashX *= (1 + sq * 0.34);
    curPose.squashY *= (1 - sq * 0.30);
    if(mode==='held'&&hold){
      releaseRoll=0;
      const pin=HeronArt.suspend(curPose,hold,dt,vel.x*hold.dir,vel.y);
      petX=U.clamp(hold.x-hold.dir*pin.x*drawSize/178,22,W-22);
      petY=U.clamp(hold.y-pin.y*drawSize/178+footLift,8,groundY);
    }else if(Math.abs(releaseRoll)>.001){
      releaseRoll*=Math.exp(-dt*14);
      curPose.footRoll=releaseRoll;
    }
  }

  function px() { return petX; }
  function py() { return petY - PET_SIZE * 0.52; }

  // ================= 粒子 =================
  function spawnParticle(type, x, y, opt) {
    particles.push(Object.assign({ type, x, y, vx: U.rand(-20, 20), vy: U.rand(-50, -20), life: 0, max: U.rand(0.8, 1.4), size: 1, text: '', color: '#fff' }, opt || {}));
    if (particles.length > 90) particles.shift();
  }
  function spawnHearts(n) {
    for (let i = 0; i < n; i++) {
      spawnParticle('heart', px() + U.rand(-22, 22), py() - 42 + U.rand(-8, 8), { vx: U.rand(-14, 14), vy: U.rand(-68, -38), max: U.rand(0.8, 1.3), color: '#ff7f6a' });
    }
  }
  function spawnText(x, y, text, color) {
    spawnParticle('text', x, y, { vx: 0, vy: -26, max: 1.6, text, color: color || '#fff' });
  }
  function beakPos() {
    return { x: petX + facing * PET_SIZE * 0.33, y: petY - PET_SIZE * 0.70 };
  }
  const swimX = f => pondX + (f.x-.5)*180;
  function leapSplash(landing,x,sound='splash') {
    spawnParticle('leap',x,waterY(),{vx:0,vy:0,max:.56,landing});
    if (landing) Sfx.play(sound);
  }
  function updateFish() {
    if (!fish.active || pet.activity.phase !== "watch") return;
    const plan = pet.activity.meta.plan;
    const school = pet.state.pond.fish;
    const target = school.find(f => f.id === plan?.fishId) ||
      school.find(f => !f.airborne && f.kind === plan?.prey?.id);
    fish.x = target ? swimX(target) : pondX; fish.y = waterY();
  }
  function catchLabel(text, offset = 0) {
    // 留出起鱼、甩头的空间。池边靠近屏幕边缘时改放身后。
    const ahead = petX + facing*(PET_SIZE+54);
    const x = ahead < 60 || ahead > W-60 ? petX-facing*140 : ahead;
    spawnText(U.clamp(x,60,W-60),Math.max(72,waterY()-54)-offset,text,'#ffe08a');
  }
  function onCatch(e) {
    const prey = e.prey || {};
    const fx = fish.x || pondX, fy = waterY();
    fish.active = false;
    // 水花声已在喙尖接触时触发。
    catchLabel((prey.name || '鱼') + ' +' + (prey.exp || 0) + 'exp');
    for (let i = 0; i < 9; i++) {
      spawnParticle('drop', fx + U.rand(-16, 16), fy - 2, { vx: U.rand(-70, 70), vy: U.rand(-160, -70), max: U.rand(0.5, 0.8), size: U.rand(2, 3.6), color: 'rgba(150,200,240,0.95)' });
    }
    spawnParticle('ripple', fx, fy + 4, { vx: 0, vy: 0, max: 0.9, size: 10 });
  }
  function onMiss() {
    spawnParticle('ripple', fish.x, waterY() + 4, { vx: 0, vy: 0, max: 0.7, size: 6 });
    spawnText(pondX, waterY() - 26, '…跑了', '#cbd3df');
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.max) { particles.splice(i, 1); continue; }
      if (p.type === 'prey') continue;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.type === 'drop' || p.type === 'heart') p.vy += 170 * dt;
      if (p.type === 'dust') { p.vx *= (1 - 2.2 * dt); p.vy *= (1 - 1.6 * dt); }
      if (p.type === 'heart') p.vx *= (1 - 0.6 * dt);
    }
  }

  function drawHeart(c, x, y, s) {
    c.beginPath(); c.moveTo(x, y + s * 0.9);
    c.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.7, y - s * 1.3, x, y - s * 0.35);
    c.bezierCurveTo(x + s * 0.7, y - s * 1.3, x + s * 1.6, y - s * 0.2, x, y + s * 0.9);
    c.fill();
  }
  function drawStar(c, x, y, r, n) {
    c.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const rr = i % 2 ? r * 0.45 : r; const a = -Math.PI / 2 + i * Math.PI / n;
      c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.closePath(); c.fill();
  }

  function drawParticles(front) {
    for (const p of particles) {
      const k = p.life / p.max;
      const alpha = 1 - k;
      if (p.type === 'leap') {
        if (!front && !pondHidden) HeronArt.drawSplash(ctx,p.x,p.y,p.life,p.landing);
        continue;
      }
      const isFront = p.type !== 'ripple' && p.type !== 'drop';
      if (isFront !== front) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      if (p.type === 'heart') { ctx.fillStyle = p.color; drawHeart(ctx, p.x, p.y, 6 + 1.6 * Math.sin(p.life * 10)); }
      else if (p.type === 'star') { ctx.fillStyle = '#ffd479'; drawStar(ctx, p.x, p.y, 6, 3); }
      else if (p.type === 'drop') { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); }
      else if (p.type === 'dust') {
        ctx.fillStyle = 'rgba(214,206,190,' + (0.75 * alpha).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.6 + k * 1.3), 0, Math.PI * 2); ctx.fill();
      } else if (p.type === 'ripple') {
        ctx.strokeStyle = 'rgba(220,240,255,' + (0.8 * alpha).toFixed(2) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 16 + 44 * k, 3.5 + 8 * k, 0, 0, Math.PI * 2); ctx.stroke();
      } else if (p.type === 'toss') {
        // 投喂的鱼从上方画弧落进嘴里
        const e = U.ease.inQuad(Math.min(1, k));
        const x = U.lerp(p.x, p.tx, e);
        const y = U.lerp(p.y, p.ty, e) - Math.sin(Math.PI * Math.min(1, k)) * 18;
        const S = (PET_SIZE / 178) * 1.15;
        ctx.translate(x, y); ctx.scale(S * (facing < 0 ? -1 : 1), S); ctx.rotate(-0.9 + k * 1.6);
        HeronArt.drawPrey(ctx, { kind: p.kind || 'fish', progress: 0, wiggle: k * 2 }, species.palette, true);
      } else if (p.type === 'text') {
        ctx.font = '700 14px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#15171c';
        ctx.strokeText(p.text, p.x, p.y); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y);
      } else if (p.type === 'zzz') {
        ctx.font = '700 ' + p.size + 'px "PingFang SC", sans-serif';
        ctx.fillStyle = 'rgba(235,240,250,' + (0.9 * alpha).toFixed(2) + ')';
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.restore();
    }
  }

  // ================= 主循环 =================
  function drawTransit(now){
    const r=departure || entrance;
    r.start ??= now;
    const out=!!departure;
    const plan=out?r:Transit.plan(r.kind,false,petX,groundY,W,H,r.dir);
    const elapsed=Math.max(0,(now-r.start)/1000);
    const delay=out ? .32 : 0;
    const drop=r.drop||0;
    const q=Transit.sample(plan,Math.max(0,elapsed-delay-drop));
    if(drop && elapsed<delay+drop){
      const z=U.clamp((elapsed-delay)/drop,0,1);
      q.y=U.lerp(r.high,groundY,U.ease.inOut(z));
      q.p=HeronArt.poseTarget('fly',z*drop,{durationMs:drop*1000,tMs:z*drop*1000,slope:1});
      q.air=1-z;
    }
    r.frame=q;
    ctx.setTransform(DPR,0,0,DPR,0,0);
    ctx.clearRect(0,0,W,H);
    if(q.done){
      if(out){
        if(!r.sent){r.sent=true;shell.exitFinished()}
      }else{
        entrance=null;animStart=now;lastFrame=0;
        Object.assign(smoothedPose,q.p);
        curPose={...smoothedPose};
      }
      return out;
    }
    const turnK=out?U.clamp(elapsed/delay,0,1):1;
    if(!pondHidden)drawPond(pondX,waterY(),out?1-U.clamp(elapsed/.55,0,1):1);
    if(!out || Math.abs(r.y-groundY)<5){
      ctx.save();ctx.fillStyle='rgba(28,36,53,'+(.17*(1-q.air*.83))+')';
      ctx.beginPath();ctx.ellipse(q.x,groundY-3,drawSize*(.33-.12*q.air),5,0,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    const pose=turnK<1?HeronArt.lerpPose({...r.pose},q.p,U.ease.inOut(turnK)):q.p;
    if(turnK<1 && r.from!==r.dir){
      const key=HeronArt.turnKey(r.from,r.dir,r.back,false);
      HeronArt.drawTurn(ctx,q.x,q.y-footLift,drawSize,pose,species.palette,HeronArt.turns[key],turnK);
    }else HeronArt.draw(ctx,q.x,q.y-footLift,drawSize,r.dir,pose,species.palette);
    return true;
  }
  function loop(now) {
    requestAnimationFrame(loop);
    if((departure || entrance) && drawTransit(now))return;
    if (document.hidden) { lastFrame = now; return; }
    const rawDt = lastFrame ? (now - lastFrame) / 1000 : 0.016;
    if (rawDt < 0.008) return;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    lastFrame = now;

    pet.setPointer(cursor.seen ? cursor.x : -9999, cursor.y, petX, petY, now);
    // 光标停在嘴/下巴处不动 1 秒 → 挠下巴（眯眼享受）
    if (chinCd > 0) chinCd = Math.max(0, chinCd - dt);
    if (!dragging && !pondDrag && cursor.seen && mode === 'ground' && !pet.activity.meta.shy && chinCd <= 0) {
      const moved = Math.hypot(cursor.x - lastCx, cursor.y - lastCy);
      lastCx = cursor.x; lastCy = cursor.y;
      const h = headPoint(), bx = h.x + (viewMode==='side'?facing*12:0), by = h.y+17;
      if (moved < 2.5 && !(now/1000-gesture.stroke < .65) && Math.hypot(cursor.x - bx, cursor.y - by) < 34) {
        chinT += dt;
        if (chinT > 1.0) {
          chinCd = 15;
          if (pet.command('pet', { kind: 'chin' })) {
            // 核心在 activity 事件发出后才延长挠下巴时长。
            chinPet = true; animDuration = pet.activity.duration;
            spawnHearts(4); showMood('heart'); impactVel += 1.5;
          }
          chinT=0;
        }
      } else chinT = 0;
    } else { lastCx = cursor.x; lastCy = cursor.y; chinT = 0; }
    const prevX=petX,prevY=petY,previousMode=mode;
    pet.update(dt * 1000);
    if (pendingAction && ['ground','hover'].includes(mode) && !['fly','forage'].includes(pet.activity.id)) {
      const id=pendingAction; pendingAction=null; pet.setActivity(id);
    }
    if(pet.activity.id==='alert' && pet.activity.t>190 && pet.activity.t<290 &&
       pet.state.pointer.dist<135 && !dragging && !pet.state.sleepLock)flee();
    updateMovement(dt, now);
    // Safety net for discontinuous platform changes between two samples.
    if(Escape.discontinuous(previousMode,mode,petX-prevX,petY-prevY,dt) && !dragging){
      petX=prevX;petY=prevY;flee();
    }
    const flying = animName === 'fly';
    slope = flying ? U.lerp(slope, Math.tanh((petY-prevY)/(dt*210)), 1-Math.exp(-dt*15)) : 0;
    hoverLand = mode === 'hover' ? U.lerp(hoverLand, hover.phase === 'land' ? 1 : 0, 1-Math.exp(-dt*10)) : 0;
    updateAttention(dt);
    // 走路/跟随：腿的步频跟实际位移走（不滑步）；停住时腿也停下
    movedThisFrame = Math.abs(petX - walkPrevX);
    walkPrevX = petX;
    if (hover?.phase === "run" || animName === 'walk' || animName === 'follow') walkPhase += movedThisFrame * (Math.PI * 2 * 0.58 / (26 * PET_SIZE / 178));
    updateTurn(now);
    const action = pet.activity;
    const ready = action.id === 'poop' ? viewMode === 'back' :
      viewMode === 'side' && drawnFacing === facing &&
      (action.id === 'fly' ? petY < groundY-20 : movedThisFrame > .01);
    pet.updateRelief(mode === 'ground' && !turn && !gripping() && ready);
    pet.setPlace({ edge: (mode === 'ground' && support && support.kind === 'ground') ? (petX < 120 ? 'left' : petX > W - 120 ? 'right' : null) : null, x: petX, y: petY, W, mode });
    updateHover();
    updateParticles(dt);
    updateFish(dt);
    updatePose(dt, now);
    const r = action.relief;
    if (r?.active && mode === 'ground') HeronArt.reliefPose(curPose,r.kind,action.t-r.at);
    spawnAmbient(now);
    draw(now);
  }

  function interactiveAt(x,y) {
    return (mode!=='fall' && mode!=='held' && hitTest(x,y)) ||
      (!pondHidden && pondContains(x,y)) ||
      poops.some(p=>!p.falling && Math.hypot(x-p.x,y-p.y+4)<24*p.size);
  }
  function setPassThrough(ignore) {
    const now=performance.now();
    if (ignore===lastIgnore && (ignore || now-renewedAt<100)) return;
    lastIgnore=ignore;
    renewedAt=now;
    shell?.setIgnore(ignore);
  }
  function updateHover() {
    const over=cursor.seen && interactiveAt(cursor.x,cursor.y);
    setPassThrough(!(dragging || pondDrag || over));
    canvas.style.cursor=pondDrag?'grabbing':over?'grab':'default';
  }

  let snoreAt = 0;
  function spawnAmbient(now) {
    if (pet.activity.id === 'sleep' && curPose.sleep>.95 && now > zzzAt) {
      zzzAt = now + 1100;
      spawnParticle('zzz', px() + 20 * facing + U.rand(-4, 6), petY - PET_SIZE - 2, { vx: 7, vy: -20, max: 1.8, text: 'Z', size: U.randInt(12, 17) });
    }
    if (pet.activity.id === 'sleep' && curPose.sleep>.95 && now > snoreAt) {
      snoreAt = now + 4800;
      Sfx.play('snore');
    }
  }

  function draw(now) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (!pondHidden) {
      drawPond(pondX,waterY(),1);
      const jumper = pet.state.pond.fish.find(f => f.visible && f.airborne);
      if (jumper) {
        // 水线遮住尚未出水或已入水的部分。
        ctx.save();
        ctx.beginPath(); ctx.rect(0,0,W,waterY()); ctx.clip();
        HeronArt.drawSwimmer(ctx,jumper,swimX(jumper),waterY(),now/1000,species.palette);
        ctx.restore();
      }
      // 盯梢最后 0.5 秒：鱼边扩出一圈圈水纹提示「要出手了」（点一下 / 空格能帮它提高成功率）
      if (pet.activity.id === 'forage' && pet.activity.phase === 'watch') {
        const remain = pet.activity.meta.watchMs - pet.activity.phaseT;
        if (remain < 520 && fish.active) {
          const ph = (performance.now() % 520) / 520;
          ctx.save();
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = 'rgba(235,248,255,0.95)'; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.ellipse(fish.x, fish.y + 3, 6 + 26 * ph, 2 + 6 * ph, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
      }
    }

    if(now<inspectUntil || mode==='held'){
      ctx.save();
      const inspecting=now<inspectUntil;
      for(const s of winSurfaces()){
        if(!inspecting && (petX<s.x1 || petX>s.x2 || Math.abs(petY-s.y)>66))continue;
        const l=inspecting?s.x1:Math.max(s.x1,petX-68);
        const r=inspecting?s.x2:Math.min(s.x2,petX+68);
        ctx.globalAlpha=inspecting ? .84 : .45;
        ctx.beginPath();ctx.moveTo(l,s.y-1);ctx.lineTo(r,s.y-1);
        ctx.lineWidth=3;ctx.strokeStyle='#1a3546';ctx.stroke();
        ctx.lineWidth=1.6;ctx.strokeStyle=s.source==='line'?'#68ffce':'#ffca70';ctx.stroke();
      }
      if(inspecting){
        ctx.globalAlpha=.94;ctx.font='14px system-ui';ctx.textAlign='left';
        const msg='金色 窗口边缘    青色 内部横线    '+perchStatus;
        ctx.fillStyle='#183146';ctx.fillRect(18,44,ctx.measureText(msg).width+26,36);
        ctx.fillStyle='#fff';ctx.fillText(msg,31,67);
      }
      ctx.restore();
    }
    drawParticles(false);
    drawPoops(now);

    if (mode === 'wall') {
      const pivot=climb.turn ? .6 : 0;
      if (climb.enter<pivot) {
        HeronArt.drawTurn(ctx,petX,petY-footLift,drawSize,curPose,species.palette,climb.turn,climb.enter/pivot);
      } else {
        const gripWeight=U.ease.inOut((climb.enter-pivot)/(1-pivot));
        HeronArt.draw(ctx,petX,petY-footLift*(1-gripWeight),drawSize,facing,
          {...curPose,wallGrip:true,gripWeight,wallTravel:climb.travel},species.palette);
      }
    } else if (gripping()) {
      HeronArt.draw(ctx, petX, petY, drawSize, support.facing, { ...curPose, wallGrip:true, faceSquash:1 }, species.palette);
    } else {
      // 影子：落在脚下所在的平面上（地面或窗口顶），跳/飞时变小变淡
      const shadowY = hover?.surface.y ?? (mode === 'ground' && support ? support.y : groundY);
      const air = U.clamp((shadowY - petY) / 240, 0, 1);
      const sw = (1 - air * 0.32) * (drawSize / PET_SIZE);
      ctx.save();
      ctx.fillStyle = 'rgba(20,22,28,' + (0.20 * (1 - air * 0.7)).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(px(), shadowY + 1, 44 * sw, 8.5 * sw, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawCreature(now);
    }


    if (mode === 'held') {
      const target = dropTarget();
      if (target) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(Math.max(target.x1,petX-46),target.y-1);
        ctx.lineTo(Math.min(target.x2,petX+46),target.y-1);
        ctx.strokeStyle = '#153848bd'; ctx.lineWidth = 5; ctx.stroke();
        ctx.strokeStyle = '#74f5d9'; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.restore();
      }
    }
    drawParticles(true);
    drawPoops(now,true);

    drawMood(now);
    cue();
    if (now < journalUntil) notebook.draw(ctx, U.clamp(petX-130,8,W-268),
      U.clamp(petY > 365 ? petY-355 : petY+16, 8, H-198), now, pet.state.affinity);
  }

  function drawCreature(now) {
    const side = (dir,p) => HeronArt.draw(ctx, px(), petY-footLift, drawSize, dir, p, species.palette);
    const center = (back,p) => HeronArt.drawFrontBack(ctx, px(), petY-footLift, drawSize, p, species.palette, back);
    if (audition) {
      const {key,start,duration} = audition;
      const t = Math.max(0,now-start);
      if (t < duration && window.NH_TWEAKS?.__clips?.[key] && !dragging) {
        const pose = HeronArt.clipPose(key,t/duration);
        const fade = Math.min(100,duration*.15);
        const blend = U.ease.inOut(Math.min(t/fade,(duration-t)/fade,1));
        return side(drawnFacing,HeronArt.lerpPose({...curPose},pose,blend));
      }
      audition = null;
    }
    if (!turn) return viewMode === 'side' ? side(drawnFacing,curPose) : center(viewMode === 'back',curPose);
    const k = U.clamp((now-turn.start)/turn.duration,0,1);
    HeronArt.drawTurn(ctx,px(),petY-footLift,drawSize,curPose,species.palette,turn,k);
  }

  function drawPond(x, y, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(48,133,180,0.73)';
    ctx.strokeStyle = 'rgba(175,215,250,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, 104, 17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(230,245,255,0.55)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(x - 16, y - 2, 22, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x + 22, y + 3, 16, 2.8, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  boot();
})();
