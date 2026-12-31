// 食物 / 猎物表：夜鹭是机会主义捕食者（鱼为主，兼吃虾、蛙、昆虫、蚯蚓等）
// huntWeight > 0 表示会在自然捕食里出现；所有条目都可以通过右键菜单喂食。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.NH = root.NH || {}; root.NH.DATA = root.NH.DATA || {}; root.NH.DATA.foods = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  return [
    { id: 'fish', aquatic: true, size: 1,    name: '小鱼',     emoji: '🐟', satiety: 26, exp: 8,  huntWeight: 50, difficulty: 1, favorite: true,  desc: '主食，占食谱大头。' },
    { id: 'loach', aquatic: true, size: 2,   name: '泥鳅',     emoji: '🐠', satiety: 22, exp: 8,  huntWeight: 14, difficulty: 2, favorite: true,  desc: '滑溜溜，不太好抓。' },
    { id: 'shrimp',  name: '小河虾',   emoji: '🦐', satiety: 13, exp: 5,  huntWeight: 14, difficulty: 0, favorite: false, desc: '甲壳类，算是零食。' },
    { id: 'frog',    name: '青蛙',     emoji: '🐸', satiety: 24, exp: 12, huntWeight: 9,  difficulty: 2, favorite: true,  desc: '偶尔换换口味的大餐。' },
    { id: 'insect',  name: '水生昆虫', emoji: '🪲', satiety: 9,  exp: 3,  huntWeight: 10, difficulty: 0, favorite: false, desc: '一小口，聊胜于无。' },
    { id: 'worm',    name: '蚯蚓',     emoji: '🪱', satiety: 8,  exp: 2,  huntWeight: 3,  difficulty: 0, favorite: false, desc: '雨后地上的小点心。' },
    { id: 'lizard',  name: '小蜥蜴',   emoji: '🦎', satiety: 18, exp: 10, huntWeight: 0,  difficulty: 2, favorite: true,  desc: '菜单里有，但不常在桌面上出现。' },
  ];
});
