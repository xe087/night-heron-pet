// 行为状态机的「数据表」——所有状态、时长、阶段、可打断规则都写在这里，改这里 = 改行为。
// pet.js 读取此表驱动时间线；docs/night-heron-state-machine.md 是它的文字版说明。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.NH = root.NH || {}; root.NH.DATA = root.NH.DATA || {}; root.NH.DATA.states = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // duration: [min,max] 毫秒随机 | 数字 | null 表示「不超时，由条件/指令结束」
  // alertInterrupt: 鼠标在附近快速划过时能否把当前状态打断成 alert
  // interruptible: 用户指令（摸头/喂食/拎起/叫一声/逗它玩）能否打断（petted/feed/play/call/grab 都允许，除 held/fall 外基本都可以）
  return {
    manual: ['poop','walk','follow','climb','beg','courtship','alert','idle','look','tilt','oneFoot','billTap','billWipe','wingReach','peerDown','skyWatch','nodOff','shoulderPreen','ruffle','peck','shift','headShake','tailFlick','yawn','preen','stretch'],
    states: {
      // ———— 自主行为（由大脑 utility 打分选择） ————
      idle:      { label: '发呆',     anim: 'idle',      duration: [2600, 5200], alertInterrupt: true,  neck: '缩颈团子' },
      wingReach: { label: '展翅伸腿', anim: 'wingReach', duration: 2750, alertInterrupt: true },
      peerDown: { label: '俯身细看', anim: 'peerDown', duration: 2600, alertInterrupt: true },
      skyWatch: { label: '仰头追影', anim: 'skyWatch', duration: 2850, alertInterrupt: true },
      nodOff: { label: '眯眼打盹', anim: 'nodOff', duration: 3650, alertInterrupt: true },
      shoulderPreen: { label: '回头理肩羽', anim: 'shoulderPreen', duration: 3150, alertInterrupt: true },
      tilt:      { label: '歪头看',   anim: 'tilt',      duration: [1500, 2300], alertInterrupt: true,  neck: '缩颈、头歪向一边' },
      ruffle:    { label: '抖毛',     anim: 'ruffle',    duration: 1200,         alertInterrupt: true,  neck: '缩颈蓬毛、全身抖一抖' },
      peck:      { label: '原地啄两下', anim: 'peck',    duration: 1300,         alertInterrupt: true,  neck: '低头轻啄地面' },
      shift:     { label: '换脚重心', anim: 'shift',     duration: [1500, 2200], alertInterrupt: true,  neck: '缩颈，左右挪重心' },
      headShake: { label: '甩头',     anim: 'headShake', duration: 480,          alertInterrupt: true,  neck: '缩颈、头左右甩三下' },
      oneFoot: { label:'单脚小憩', anim:'oneFoot', duration:5200, alertInterrupt:true, neck:'收脚，点头打盹后睁眼' },
      billTap: { label:'轻叩鸟喙', anim:'billTap', duration:1850, alertInterrupt:true, neck:'轻轻开合鸟喙三次' },
      billWipe: { label:'擦擦嘴', anim:'billWipe', duration:2300, alertInterrupt:true, neck:'低头贴地，两次侧擦' },
      tailFlick: { label: '翘尾',     anim: 'tailFlick', duration: 760,          alertInterrupt: true,  neck: '缩颈、尾巴快速弹两下' },
      yawn:      { label: '打哈欠',   anim: 'yawn',      duration: 1500,         alertInterrupt: true,  neck: '脖子前伸、张嘴眯眼' },
      look:      { label: '张望',     anim: 'look',      duration: [1700, 3000], alertInterrupt: true,  neck: '探颈扫视 → 歪头定睛', previewMs: 2200 },
      preen:     { label: '理羽',     anim: 'preen',     duration: [2600, 3800], alertInterrupt: true,  neck: '分区域扭转啄梳（翅下/胸腹/背部）', sound: 'rustle' },
      stretch:   { label: '伸懒腰',   anim: 'stretch',   duration: 1700,         alertInterrupt: true,  neck: '完全伸长（前上方）' },
      call:      { label: '鸣叫',     anim: 'call',      duration: 1150,         alertInterrupt: true,  neck: '伸长上扬', sound: 'kwak' },
      walk:      { label: '散步',     anim: 'walk',      duration: [2600, 4600], alertInterrupt: true,  neck: '缩颈，头前后点动' },
      follow:    { label: '跟随鼠标', anim: 'follow',    duration: [2400, 3600], alertInterrupt: true,  neck: '缩颈，头朝目标' },
      beg:       { label: '讨食',     anim: 'beg',       duration: [2800, 4200], alertInterrupt: true,  neck: '两次探喙 → 仰头等食', previewMs: 3600, sound: 'hungry' },
      play:      { label: '蹦跳',     anim: 'play',      duration: 1500,         alertInterrupt: true,  neck: '缩颈，起跳伸展' },
      courtship: { label: '求偶展示', anim: 'courtship', duration: 4200,         alertInterrupt: false, neck: '伸直蓬毛 → 前倾鞠躬', previewMs: 3800, sound: 'buzz' },
      fly:       { label: '飞行',     anim: 'fly',       duration: [3600, 5200], alertInterrupt: false, neck: '完全缩回（飞行态）', sound: 'flap' },
      sleep:     { label: '睡觉',     anim: 'sleep',     duration: null, previewMs: 6650, alertInterrupt: false, neck: '单脚站立，回头藏喙入肩羽' },
      poop:      { label: '拉屎',     anim: 'poop',      duration: 1100,         neck: '下蹲翘尾' },
      climb:     { label: '爬屏幕边', anim: 'climb',     duration: [4500, 9000], neck: '竖起身子、双脚抓住屏幕边缘往上/下爬' },
      forage: {
        label: '捕食', anim: 'hunt', duration: null, alertInterrupt: false,
        neck: '飞到最低处水池 → 原地盯梢（压低前伸）→ 蓄力回缩 → 冲向鱼啄击',
        phases: {
          approach: { label: '飞/走到水池边', duration: 1400 },
          watch:    { label: '原地盯梢等待', duration: [3200, 6500] },
          strike:   { label: '冲向鱼啄击',   duration: 480 },
          eat:      { label: '吞咽',         duration: 2300 },
        },
        maxAttempts: 2, cooldownSec: 100,   // 捕完一次要等 100 秒才会再想去抓鱼（池塘"刷新"节奏）
      },

      // ———— 用户/事件触发（反应态） ————
      petted:  { label: '被摸头',  anim: 'petted',  duration: 1250, neck: '缩颈眯眼', sound: 'peep' },
      eat_fed: { label: '吃投喂',  anim: 'eat_fed', duration: 2100, neck: '仰头接鱼 → 掂正 → 仰头吞', sound: 'gulp' },
      wake:    { label: '醒来',    anim: 'wake',    duration: 1100, alertInterrupt: true, neck: '先伸长再缩回' },
      alert:   { label: '警觉',    anim: 'alert',   duration: 1250, neck: '惊跳伸颈 → 回弹定住', sound: 'squawk' },
      held:    { label: '被拎起',  anim: 'held',    duration: null, neck: '缩颈，头乱看', sound: 'squawk' },
      fall:    { label: '下落',    anim: 'fall',    duration: null, neck: '缩颈，腿后拖' },
    },
    cooldowns: { fly: 48, courtship: 150, alert: 8, poop: 60, climb: 70, sleep: 45 },
  };
});
