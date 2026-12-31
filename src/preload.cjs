// 预加载：只暴露最小 API 给渲染层
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('NHShell', {
  exitFinished() { ipcRenderer.send('pet:exit-finished'); },
  getActionGap() { return ipcRenderer.invoke('pet:get-gap'); },
  setActionGap(n) { return ipcRenderer.invoke('pet:set-gap',n); },
  onSettings(cb) { ipcRenderer.on('pet:open-settings',()=>cb()); },
  onCursor(cb) { ipcRenderer.on('pet:cursor', (_e, p) => cb(p)); },
  onAction(cb) { ipcRenderer.on('pet:action', (_e, a) => cb(a)); },
  onDisplay(cb) { ipcRenderer.on('pet:display', (_e, d) => cb(d)); },
  onPlatforms(cb) { ipcRenderer.on('pet:platforms', (_e, list, walls) => cb(list,walls)); ipcRenderer.send('pet:surfaces-ready'); },
  onTweaks(cb) { ipcRenderer.on('pet:tweaks', (_e, json) => cb(json)); },
  setTweaks(json) { return ipcRenderer.invoke('pet:tweaks', json); },
  playClip(key) { return ipcRenderer.invoke('pet:play-clip',key); },
  onClip(cb) { ipcRenderer.on('pet:clip',(_e,key)=>cb(key)); },
  loadTweaks() { return ipcRenderer.invoke('pet:load-tweaks'); },
  setIgnore(ignore) { ipcRenderer.send('pet:set-ignore', ignore); },
  showMenu(status) { ipcRenderer.send('pet:menu',status); },
  setTimeMode(mode) { ipcRenderer.send('pet:time-mode', mode); },
  setAudioState(st) { ipcRenderer.send('pet:audio-state', st); },
  setSleepLock(on) { ipcRenderer.send('pet:sleep-lock', !!on); },
  setPondState(st) { ipcRenderer.send('pet:pond-state', st); },
  save(data) { return ipcRenderer.invoke('pet:save', data); },
  load() { return ipcRenderer.invoke('pet:load'); },
});
