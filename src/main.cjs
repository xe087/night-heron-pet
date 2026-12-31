// Electron 外壳：透明置顶全屏覆盖层 + 鼠标穿透切换 + 托盘/右键菜单 + 存档。
// 核心逻辑全部在 src/core（纯 JS，可脱离 Electron 跑测试）——以后换 Tauri/原生壳只替换这个文件。
const { app, BrowserWindow, screen, ipcMain, Menu, Tray, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn, execFile } = require('node:child_process');

// 改显示名时保留原来的存档、动画调整和 Chromium 会话目录。
app.setName('night-heron-pet');
if (app.isPackaged) {
  app.setPath('userData',app.getPath('userData'));
  app.setPath('sessionData',app.getPath('sessionData'));
  app.setName('夜鹭桌宠');
}

const foods = require('./data/foods.js');
const species = require('./data/species.js');

let win = null;
let tray = null;
let previewWin = null;
let cursorTimer = null;
let ignoring = true, pointerUntil = 0;
function releasePointer() {
  pointerUntil=0;
  if (!ignoring && win && !win.isDestroyed()) {
    win.setIgnoreMouseEvents(true,{forward:true});
    ignoring=true;
  }
}

const SAVE_FILE = () => path.join(app.getPath('userData'), 'night-heron-save.json');

// 单次原生采样，窗口变化时每 100ms 更新，静止后每 300ms 更新。
const { createTracker, overlayDisplay } = require('./perches.cjs');
const trackPlatforms = createTracker();
let platformTimer = null;
let lastPlatformsJson = '';
let lastPlatforms = [], lastWalls = [], displayRevision = 0;
const WINLIST = path.join(__dirname, '..', 'assets', 'helpers', 'winlist');
const PERCHES = path.join(__dirname, '..', 'native', 'perches');
let sampling = false, nextScan = 0, nextPoll = 0, activeUntil = 0;
let lineStatus = 'waiting', inspectUntil = 0;
function inspectPerches() {
  inspectUntil = Date.now()+8000;
  nextPoll = nextScan = 0;
  sendAction('inspectPerches',platformStatus());
  pollPlatforms();
}
function platformStatus() {
  const bottoms = lastPlatforms.filter(p => p.source === 'bottom').length;
  const lines = lastPlatforms.filter(p => p.source === 'line').length;
  const state = { denied:'内横线需开启屏幕录制权限', unsupported:'系统不支持内横线',
    unavailable:'内横线采样失败', fallback:'采样异常，仅检测顶边', waiting:'正在检测内横线',
    moving:'窗口移动中', ok:'内横线 ' + lines + ' 段' };
  return '底边 ' + bottoms + ' 段 · ' + (linesEnabled ? state[lineStatus] || '检测中' : '内横线已关闭');
}
let linesEnabled = process.env.PET_LINES !== '0';
function pollPlatforms() {
  if (process.platform !== 'darwin' || sampling || !win || win.isDestroyed()) return;
  const now = Date.now();
  if (now < nextPoll) return;
  nextPoll = now + (now < activeUntil ? 100 : 300);
  const revision = displayRevision;
  const modern = fs.existsSync(PERCHES);
  const helper = modern ? PERCHES : WINLIST;
  if (!fs.existsSync(helper)) return;
  const args = [String(process.pid)];
  if (modern && linesEnabled && Date.now() >= nextScan) {
    args.push('--lines');
    nextScan = now + (now < inspectUntil ? 600 : 1500);
  }
  sampling = true;
  execFile(helper, args, { timeout: 1800 }, (err, stdout) => {
    sampling = false;
    if (!win || win.isDestroyed()) return;
    if (revision !== displayRevision) return pollPlatforms();
    let frame;
    try { frame = err ? null : JSON.parse(stdout); } catch { frame = null; }
    const disp = canvasDisplay();
    let out, walls = [];
    if (modern && Array.isArray(frame?.boxes)) {
      if (!linesEnabled) frame.status = 'off';
      if (frame.status !== 'tops') lineStatus = frame.status;
      if (frame.status === 'denied' || frame.status === 'unsupported') nextScan = Date.now() + 30000;
      out = trackPlatforms(frame, disp);
      walls = trackPlatforms.walls;
    } else if (modern && !frame && fs.existsSync(WINLIST)) {
      lineStatus = 'fallback';
      sampling = true;
      execFile(WINLIST, [String(process.pid)], { timeout: 1500 }, (error, text) => {
        sampling = false;
        if (revision !== displayRevision) return pollPlatforms();
        let list;
        try { list = error ? [] : JSON.parse(text); } catch { list = []; }
        publishPlatforms(legacyTops(list, disp));
      });
      return;
    } else {
      out = legacyTops(frame, disp);
    }
    publishPlatforms(out, walls);
    if(Date.now()<inspectUntil && args.includes('--lines')) sendAction('perchStatus',platformStatus());
  });
}

function legacyTops(list, { bounds: b, workArea: a }) {
  if (!Array.isArray(list)) return [];
  return list.map(w => ({ id: `${w.id}_${w.seg ?? 0}`, winId: w.id, pid: w.pid,
    lineId: 'top', source: 'top', x1: Math.max(0, w.x1 - b.x), x2: Math.min(b.width, w.x2 - b.x), y: w.y - b.y,
  })).filter(p => p.x2 - p.x1 >= 96 && p.y >= 138 && p.y <= a.y + a.height - b.y);
}

function publishPlatforms(out, walls = []) {
  const json = JSON.stringify([out, walls]);
  if (json === lastPlatformsJson || !win || win.isDestroyed()) return;
  activeUntil = Date.now() + 1200;
  nextPoll = 0;
  lastPlatformsJson = json;
  lastPlatforms = out;
  lastWalls = walls;
  win.webContents.send('pet:platforms', out, walls);
}

function canvasDisplay() {
  return overlayDisplay(screen.getPrimaryDisplay(),win.getContentBounds());
}
function sendDisplay() {
  const {bounds:{width,height},bottom}=canvasDisplay();
  win.webContents.send('pet:display',{width,height,bottom});
}

function sendAction(name, payload) {
  if (win && !win.isDestroyed()) win.webContents.send('pet:action', { name, payload });
}

const gapPath = () => path.join(app.getPath('userData'),'action-gap.json');
function readGap() {
  try {
    const n=JSON.parse(fs.readFileSync(gapPath(),'utf8'));
    if(Number.isInteger(n) && n>=0 && n<=300) return n;
  } catch {}
  return 12;
}
ipcMain.handle('pet:get-gap',readGap);
ipcMain.handle('pet:set-gap',(event,n)=>{
  if(event.sender!==previewWin?.webContents || !Number.isInteger(n) || n<0 || n>300) return false;
  const file=gapPath();
  fs.writeFileSync(file+'.tmp',JSON.stringify(n));
  fs.renameSync(file+'.tmp',file);
  sendAction('actionGap',n);
  return true;
});
function openSettings() {
  const page=openPreview().webContents;
  const show=()=>page.send('pet:open-settings');
  if(page.isLoadingMainFrame()) page.once('did-finish-load',show);
  else show();
}

function buildMenu(withFoods,feed) {
  const {manual,states}=require('./data/states.js');
  const commands=manual.map(id=>({label:states[id].label,click:()=>sendAction('perform',{id})}));
  const split=manual.indexOf('idle');
  const template=[
    {label: feed ? `喂食 · 饱腹 ${feed.satiety}/100` : '喂食',
      submenu: foods.map(f=>({label:`${f.emoji} ${f.name}（饱腹 +${f.satiety}）`,click:()=>sendAction('feed',{foodId:f.id})}))},
    {label:'行为命令',submenu:[
      commands[0],
    { label: '摸摸头', click: () => sendAction('pet') },
    { label: '逗它玩（跳一下）', click: () => sendAction('play') },
    { label: '叫一声', click: () => sendAction('call') },
    { label: '一起捕鱼 · 金圈时点鱼', click: () => sendAction('fishTogether') },
      {type:'separator'}, ...commands.slice(1,split),
    { label: '惊逃 · 试一下', click: () => sendAction('flee') },
    { label: '飞到窗口顶上', click: () => sendAction('flyTop') },
    { label: '飞回地面', click: () => sendAction('flyGround') },
      {type:'separator'},
    { label: '一直睡觉（锁定）', type: 'checkbox', checked: sleepLock, click: () => sendAction('sleepLock', { on: !sleepLock }) },
    { label: '哄睡', click: () => sendAction('sleep') },
    { label: '叫醒', click: () => sendAction('wake') },
    ]},
    {label:'日常动作',submenu:commands.slice(split)},
    { label: '观察手记 · 显示 / 收起', click: () => sendAction('journal') },
    {type:'separator'},
    {label:'水池与窗口',submenu:[
    { label: pondHidden ? '放出水池' : '收起水池', click: () => sendAction('togglePond') },
    { label: '水池回到默认位置', click: () => sendAction('resetPond') },
    { label: '显示可站横线 · 8 秒', visible: process.platform === 'darwin', click: inspectPerches },
    { label: '请求屏幕录制权限…', visible: withFoods && linesEnabled && lineStatus === 'denied',
      click: () => execFile(PERCHES,['--request-access'],{timeout:60000},inspectPerches) },
    { label: platformStatus(), enabled: false, visible: withFoods && process.platform === 'darwin' },
    { label: '打开屏幕录制权限设置…', visible: withFoods && linesEnabled && lineStatus === 'denied',
      click: () => require('electron').shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture') },
    { label: '识别窗口内横线（需屏幕录制权限，仅本机内存）', type: 'checkbox',
      visible: process.platform === 'darwin' && fs.existsSync(PERCHES), checked: linesEnabled,
      click: () => { linesEnabled = !linesEnabled; lineStatus = 'waiting'; nextPoll = nextScan = 0; rebuildTray(); pollPlatforms(); } },
    ]},
    {label:'时间与设置',submenu:[
    {
      label: '时间：加速昼夜（12 分钟一天）',
      type: 'checkbox',
      checked: timeMode === 'cycle',
      click: () => sendAction('setTimeMode', { mode: 'cycle' }),
    },
    {
      label: '时间：跟随电脑真实时钟',
      type: 'checkbox',
      checked: timeMode === 'real',
      click: () => sendAction('setTimeMode', { mode: 'real' }),
    },
    { label: '设置 · 自主动作间隔…', click: openSettings },
    ]},
    { label: '动画工坊…', click: () => openPreview() },
    {label:'声音',submenu:[
    { label: '声音开关', type: 'checkbox', checked: !muted, click: () => sendAction('toggleMute') },
    {
      label: '音量：' + Math.round(volume * 100) + '%',
      submenu: [
        { label: '100%（大）', type: 'radio', checked: !muted && Math.abs(volume - 1) < 0.02, click: () => sendAction('setVolume', { volume: 1 }) },
        { label: '75%', type: 'radio', checked: !muted && Math.abs(volume - 0.75) < 0.02, click: () => sendAction('setVolume', { volume: 0.75 }) },
        { label: '50%（中）', type: 'radio', checked: !muted && Math.abs(volume - 0.5) < 0.02, click: () => sendAction('setVolume', { volume: 0.5 }) },
        { label: '25%', type: 'radio', checked: !muted && Math.abs(volume - 0.25) < 0.02, click: () => sendAction('setVolume', { volume: 0.25 }) },
        { type: 'separator' },
        { label: '静音', type: 'radio', checked: muted, click: () => sendAction('mute', { muted: true }) },
      ],
    },
    ]},
    {type:'separator'},
    {label:'退出夜鹭桌宠',click:()=>app.quit()}
  ];
  return Menu.buildFromTemplate(template);
}

let timeMode = 'cycle';
let pondHidden = false;
let muted = true;
let sleepLock = false;
let volume = 0.7;
ipcMain.on('pet:time-mode', (_e, mode) => { timeMode = mode; rebuildTray(); });
ipcMain.on('pet:sleep-lock', (_e, on) => { sleepLock = !!on; rebuildTray(); });
ipcMain.on('pet:pond-state', (_e, st) => {
  if (!st || typeof st.hidden !== 'boolean') return;
  if (pondHidden === st.hidden) return;
  pondHidden = st.hidden;
  rebuildTray();
});
// 动画参数微调（动作预览面板里的滑块）→ 存到 userData/tweaks.json，并实时推给桌宠窗口
const TWEAKS_FILE = () => path.join(app.getPath('userData'), 'tweaks.json');
ipcMain.handle('pet:tweaks', (e, json) => {
  if (e.sender !== previewWin?.webContents) throw Error('编辑窗口已关闭');
  JSON.parse(json);
  const file = TWEAKS_FILE();
  fs.writeFileSync(file+'.tmp',json);
  fs.renameSync(file+'.tmp',file);
  if (win && !win.isDestroyed()) win.webContents.send('pet:tweaks',json);
  return true;
});
ipcMain.handle('pet:play-clip',(e,key)=>{
  if (e.sender !== previewWin?.webContents || !win || win.isDestroyed()) return false;
  win.webContents.send('pet:clip',key);
  return true;
});
ipcMain.handle('pet:load-tweaks', () => {
  try { return fs.readFileSync(TWEAKS_FILE(), 'utf8'); } catch (e) { return null; }
});
ipcMain.on('pet:audio-state', (_e, st) => {
  if (st) {
    if (typeof st.volume === 'number') volume = Math.max(0, Math.min(1, st.volume));
    if (typeof st.muted === 'boolean') muted = !!st.muted;
  }
  rebuildTray();
});

function rebuildTray() {
  if (tray) tray.setContextMenu(buildMenu(false));
}

// 动作预览面板：单独窗口，逐个播放每个状态的动画
function openPreview() {
  if (previewWin && !previewWin.isDestroyed()) { previewWin.show(); previewWin.focus(); return previewWin; }
  previewWin = new BrowserWindow({
    width: 1180, height: 840, minWidth: 860, minHeight: 610,
    title: '夜鹭桌宠 · 动画工坊', backgroundColor: '#eef1f6',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  previewWin.loadFile(path.join(__dirname, 'renderer', 'preview.html'));
  previewWin.on('closed', () => { previewWin = null; });
  return previewWin;
}

// 文件一改，预览窗口立即刷新（实时看到改动）
let watchTimer = null;
function startPreviewWatcher() {
  const dirs = [path.join(__dirname, 'renderer'), path.join(__dirname, 'data'), path.join(__dirname, 'core')];
  for (const d of dirs) {
    try {
      fs.watch(d, { recursive: true }, () => {
        clearTimeout(watchTimer);
        watchTimer = setTimeout(() => {
          if (previewWin && !previewWin.isDestroyed()) {
            previewWin.webContents.reloadIgnoringCache();
          }
        }, 350);
      });
    } catch (e) { /* ignore */ }
  }
}

function createTray() {
  const iconPath = path.join(__dirname, '..', 'assets', 'icons', 'tray.png');
  let img = nativeImage.createFromPath(iconPath);
  if (!img.isEmpty()) {
    img = img.resize({ width: 18, height: 18 });
    if (process.platform === 'darwin') img.setTemplateImage(true);
  }
  tray = new Tray(img);
  tray.setToolTip('夜鹭桌宠');
  rebuildTray();
  tray.on('click', () => rebuildTray());
}

// Ordinary quit and closing the pet itself share one departure. Closing only
// the editor keeps the companion running. A stalled renderer cannot trap quit.
let exiting=false, allowQuit=false, exitTimeout;
function finishExit(){
  if(!exiting || allowQuit)return;
  allowQuit=true;
  clearTimeout(exitTimeout);
  app.quit();
}
function requestExit(event){
  if(allowQuit || process.env.PET_SNAPSHOT || !win || win.isDestroyed() ||
     !win.isVisible() || win.webContents.isCrashed())return;
  event.preventDefault();
  if(exiting)return;
  exiting=true;
  win.setIgnoreMouseEvents(true);
  exitTimeout=setTimeout(finishExit,3800);
  sendAction('depart');
}
app.on('before-quit',requestExit);
ipcMain.on('pet:exit-finished',event=>{
  if(event.sender===win?.webContents)finishExit();
});

function createWindow() {
  const dp = screen.getPrimaryDisplay().bounds;
  win = new BrowserWindow({
    x: dp.x, y: dp.y, width: dp.width, height: dp.height,
    transparent: true, frame: false, hasShadow: false, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    alwaysOnTop: true, acceptFirstMouse: true, backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
    },
  });
  win.on('close',requestExit);
  win.setAlwaysOnTop(true, 'screen-saver', 1);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  let readButton;
  if (process.platform === 'darwin') {
    try {
      const joinStage = require('../native/stage.node');
      readButton=joinStage.leftDown;
      if (Number(process.getSystemVersion().split('.')[0]) >= 13 && !joinStage(win.getNativeWindowHandle())) console.warn('台前调度窗口未匹配');
    } catch (err) { console.warn('无法设置台前调度窗口',err.message); }
  }
  win.setIgnoreMouseEvents(true, { forward: true });
  ignoring = true;

  win.webContents.on('console-message', (e) => console.log(`[renderer] ${e && e.message ? e.message : e}`));

  win.webContents.on('render-process-gone',releasePointer);
  win.webContents.on('did-start-loading',releasePointer);
  win.on('unresponsive',releasePointer);
  win.on('blur',releasePointer);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // 光标位置：20ms 轮询足够跟手，比 60Hz 省 CPU
  cursorTimer = setInterval(() => {
    if (!win || win.isDestroyed()) return;
    // 渲染线程暂停或失联时，透明窗自动让出鼠标。
    if (!ignoring && performance.now() >= pointerUntil) releasePointer();
    if (win.webContents.isDestroyed() || win.webContents.isCrashed()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getContentBounds();
    win.webContents.send('pet:cursor', { x: p.x - b.x, y: p.y - b.y, leftDown:readButton?.() });
  }, 20);

  const reposition = () => {
    if (!win || win.isDestroyed()) return;
    const d = screen.getPrimaryDisplay().bounds;
    displayRevision++;
    nextPoll = nextScan = 0;
    win.setBounds({ x: d.x, y: d.y, width: d.width, height: d.height });
    sendDisplay();
    pollPlatforms();
  };
  win.on('move', () => {
    if (!win || win.isDestroyed()) return;
    displayRevision++;
    nextPoll = nextScan = 0;
    sendDisplay();
    pollPlatforms();
  });
  screen.on('display-metrics-changed', reposition);
  screen.on('display-added', reposition);
  screen.on('display-removed', reposition);

  // 轮询窗口边缘；墙面不混入水平平台列表
  pollPlatforms();
  platformTimer = setInterval(pollPlatforms, 100);

  // 调试截图：PET_SNAPSHOT=out.png，可选 PET_SNAPSHOT_DELAY、PET_SNAPSHOT_CMDS（JSON 数组 [[name, payload], ...]）
  if (process.env.PET_SNAPSHOT) {
    win.webContents.once('did-finish-load', () => {
      const delay = Number(process.env.PET_SNAPSHOT_DELAY || 2500);
      let cmds = [];
      try { cmds = JSON.parse(process.env.PET_SNAPSHOT_CMDS || '[]'); } catch (e) { /* ignore */ }
      setTimeout(() => {
        for (const c of cmds) {
          const fire = () => Array.isArray(c) ? sendAction(c[0], c[1]) : sendAction(c.name, c.payload);
          if (c && !Array.isArray(c) && typeof c.at === 'number') setTimeout(fire, c.at);
          else fire();
        }
      }, 400);
      setTimeout(async () => {
        try {
          const img = await win.webContents.capturePage();
          fs.writeFileSync(process.env.PET_SNAPSHOT, img.toPNG());
        } catch (e) { console.error('snapshot failed', e); }
        app.quit();
      }, delay);
    });
  }
}

// The renderer loads its save asynchronously. Replay the initial surfaces
// only after it has subscribed, even when the desktop stays perfectly still.
ipcMain.on('pet:surfaces-ready', event=>{
  if(event.sender!==win?.webContents)return;
  sendDisplay();
  event.sender.send('pet:platforms',lastPlatforms,lastWalls);
});
ipcMain.on('pet:set-ignore', (_e, ignore) => {
  if (!win || win.isDestroyed() || exiting || _e.sender!==win.webContents) return;
  ignore = !!ignore;
  pointerUntil = ignore ? 0 : performance.now()+350;
  if (ignore === ignoring) return;
  ignoring = ignore;
  // Refresh stale internal rules when the pointer first reaches the bird.
  if(!ignore && linesEnabled && lineStatus==='ok' && Date.now()+800>nextScan) {
    nextPoll = nextScan = 0;
    pollPlatforms();
  }
  // forward:true 在 macOS 和 Windows 上都支持，鼠标穿透时仍能把 mousemove 转给渲染层做命中检测
  win.setIgnoreMouseEvents(ignore, { forward: true });
});

ipcMain.on('pet:menu', (event,feed) => {
  if (!win || win.isDestroyed() || event.sender!==win.webContents) return;
  buildMenu(true,feed).popup({ window: win });
});

ipcMain.handle('pet:save', (_e, data) => {
  try { fs.writeFileSync(SAVE_FILE(), JSON.stringify(data)); return true; } catch (e) { return false; }
});
ipcMain.handle('pet:load', () => {
  try { return JSON.parse(fs.readFileSync(SAVE_FILE(), 'utf8')); } catch (e) { return null; }
});
ipcMain.on('pet:info', (e) => { e.returnValue = { species: species.name, version: app.getVersion() }; });

if (app.isPackaged) {
  if (!app.requestSingleInstanceLock()) app.quit();
  app.on('second-instance', () => { if (app.isReady()) openPreview(); });
  app.on('activate', () => { if (win) openPreview(); });
}
app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock && !app.isPackaged) app.dock.hide();
  if (process.env.PREVIEW_ONLY) {
    // 只开动作预览窗口（不启动桌宠覆盖层），文件改动自动刷新
    if (process.platform === 'darwin' && app.dock) app.dock.show();
    const pw = openPreview();
    startPreviewWatcher();
    pw.webContents.on('did-finish-load', () => { if (process.env.PREVIEW_ONLY_SEL) pw.webContents.sendInputEvent; });
    return;
  }
  if (process.env.PREVIEW_SNAPSHOT) {
    // 调试：只打开预览面板，截图后退出
    const pw = openPreview();
    startPreviewWatcher();
    pw.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          if (process.env.PREVIEW_SNAPSHOT_SK) {
            await pw.webContents.executeJavaScript("document.getElementById('sk-toggle') && document.getElementById('sk-toggle').click();");
            await new Promise((r) => setTimeout(r, 500));
          }
          fs.writeFileSync(process.env.PREVIEW_SNAPSHOT, (await pw.webContents.capturePage()).toPNG());
        } catch (e) { console.error(e); }
        app.quit();
      }, Number(process.env.PREVIEW_SNAPSHOT_DELAY || 1800));
    });
    return;
  }
  createWindow();
  createTray();
  if (app.isPackaged || process.env.HERON_STUDIO === '1') openPreview();
});
app.on('window-all-closed', () => app.quit());
