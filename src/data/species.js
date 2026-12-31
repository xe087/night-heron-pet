// 行为数据：夜鹭（Nycticorax nycticorax）—— 数值依据见 docs/night-heron-behavior.md
// 改这个文件就能调角色，不需要碰逻辑代码。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.NH = root.NH || {}; root.NH.DATA = root.NH.DATA || {}; root.NH.DATA.species = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  return {
    id: 'night-heron',
    name: '夜鹭',
    alias: '夜师傅',
    scientificName: 'Nycticorax nycticorax',
    intro: '昼伏夜出的胖鹭。白天缩着脖子发呆，黄昏才精神起来，站在水边一动不动等鱼送上门。',

    // 时段活跃系数（黎明/黄昏/夜晚活跃，白天犯困）——据 Audubon / Birds of the World
    active: { dawn: 1.0, day: 0.28, dusk: 1.0, night: 0.85 },

    // 画风参考「小鸟i小鸟i」：粗黑描边、扁平填色、圆滚滚、橙红眼圈
    palette: {
      outline: '#15171c',
      crown: '#5b84c2',      // 头顶/后颈：按参考画风用蓝色（比背羽更饱和一点），不再是黑色
      back: '#6d88b4',       // 蓝灰背
      wing: '#8ea8cf',       // 浅一点的翅
      belly: '#f5f0e3',      // 米白肚
      bellyShade: '#e4ddcb',
      beak: '#434852',
      beakLower: '#2c3038',
      eyeIris: '#ff5a26',    // 橙红虹膜（成年夜鹭的红眼）
      eyeRing: '#ffb347',
      eyePupil: '#14161a',
      legs: '#f0b23a',
      cheek: '#f7cf7a',
    },

    // 移动参数（逻辑像素/秒）
    motion: {
      walkSpeed: 44,
      stalkSpeed: 12,
      hopHeight: 30,
      dragGravity: 2200,
      followSpeed: 60,
    },

    // 需求衰减（每游戏小时）
    needs: {
      satietyDecayAwake: 5.5,
      satietyDecaySleep: 2.2,
      energyDecayAwake: 4.6,
      energyGainSleep: 30,
      moodDecayAwake: 2.4,
      moodGainSleep: 4,
      sleepEnterEnergy: 28,
      wakeEnergy: 86,
    },

  };
});
