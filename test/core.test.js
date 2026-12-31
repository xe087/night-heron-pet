'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const Time = require('../src/core/time.js');
const Needs = require('../src/core/needs.js');
const Progression = require('../src/core/progression.js');
const Hunting = require('../src/core/hunting.js');
const Brain = require('../src/core/brain.js');
const { createPet, DURATION } = require('../src/core/pet.js');
const species = require('../src/data/species.js');
const foods = require('../src/data/foods.js');

function ctx(over) {
  return Object.assign({
    needs: { satiety: 60, energy: 60, mood: 60 },
    period: 'day', active: 0.28,
    cooldowns: { forage: 0, fly: 0, courtship: 0 },
    lastId: null, recent: [], bored: 0,
    pointer: { visible: false, dist: 9999, speed: 0, close: false },
  }, over || {});
}
function scores(c) {
  const b = Brain.createBrain(species);
  return Object.fromEntries(b.activities.map((a) => [a.id, a.score(c)]));
}

test('time: 时段划分与昼夜推进', () => {
  assert.equal(Time.periodOf(5.5).id, 'dawn');
  assert.equal(Time.periodOf(12).id, 'day');
  assert.equal(Time.periodOf(18).id, 'dusk');
  assert.equal(Time.periodOf(2).id, 'night');
  const t = Time.createTime({ mode: 'cycle', cycleSeconds: 240, startHour: 12 });
  t.tick(10);
  assert.ok(Math.abs(t.hour - 13) < 1e-6);
  assert.equal(t.clock(), '13:00');
});

test('needs: 睡觉回精力，吃东西回饱腹且封顶', () => {
  const n = Needs.createNeeds(species.needs, { satiety: 50, energy: 30, mood: 50 });
  n.tick(2, { sleeping: true });
  assert.ok(n.state.energy > 55);
  assert.ok(n.state.satiety < 50);
  n.feed(80);
  assert.equal(n.state.satiety, 100);
});

test('progression: 升级加经验且提升技巧', () => {
  const p = Progression.createProgression();
  p.addExp(120);
  assert.ok(p.state.level >= 2 && p.state.skill >= 1);
  p.addExp(1e9);
  assert.equal(p.state.level, Progression.MAX_LEVEL);
});

test('hunting: 技巧越高成功率越高', () => {
  const h = Hunting.createHunting(foods);
  const fish = foods.find((f) => f.id === 'fish');
  assert.ok(h.chance(fish, 8) > h.chance(fish, 1));
  assert.equal(h.roll({ skill: 3, rng: () => 0.01 }).caught, true);
  assert.equal(h.roll({ skill: 3, rng: () => 0.99 }).caught, false);
});

test('brain: 白天低精力睡觉、夜里饿了捕食', () => {
  const day = scores(ctx({ needs: { satiety: 60, energy: 10, mood: 60 } }));
  assert.ok(day.sleep > day.idle && day.sleep > day.walk);
  const night = scores(ctx({ needs: { satiety: 20, energy: 70, mood: 60 }, period: 'night', active: 0.85 }));
  assert.ok(night.forage > night.idle && night.forage > night.sleep);
});

test('brain: 飞行/求偶/讨食/跟随/警觉的条件', () => {
  const dusk = { period: 'dusk', active: 1 };
  // 黄昏状态好 → 想求偶、想飞
  const c1 = scores(ctx(Object.assign({ needs: { satiety: 70, energy: 70, mood: 80 } }, dusk)));
  assert.ok(c1.courtship > 2 && c1.fly > 0.5);
  // 求偶冷却/情绪差 → 0
  const c2 = scores(ctx(Object.assign({ needs: { satiety: 70, energy: 70, mood: 40 } }, dusk)));
  assert.equal(c2.courtship, 0);
  const c3 = scores(ctx(Object.assign({ cooldowns: { forage: 0, fly: 0, courtship: 50 }, needs: { satiety: 70, energy: 70, mood: 80 } }, dusk)));
  assert.equal(c3.courtship, 0);
  // 饿了 + 鼠标凑近 → 讨食
  const c4 = scores(ctx({ needs: { satiety: 20, energy: 70, mood: 60 }, pointer: { visible: true, dist: 150, speed: 0, close: true } }));
  assert.ok(c4.beg > 1);
  // 鼠标远 → 不讨食
  const c5 = scores(ctx({ needs: { satiety: 20, energy: 70, mood: 60 }, pointer: { visible: true, dist: 500, speed: 0, close: false } }));
  assert.equal(c5.beg, 0);
  // 无聊 + 鼠标不远不近 + 活跃时段 → 跟随
  const c6 = scores(ctx(Object.assign({ needs: { satiety: 60, energy: 60, mood: 60 }, bored: 1, pointer: { visible: true, dist: 320, speed: 100, close: false } }, dusk)));
  assert.ok(c6.follow > 1.2);
});

test('pet: 喂食 / 摸头 / 互动指令 + 声音 + 情绪图标（无文字）', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 12 }, needs: { satiety: 40, energy: 80, mood: 50 } });
  const moods = [], sounds = [], bubbles = [];
  pet.bus.on('mood', (m) => moods.push(m.kind));
  pet.bus.on('sound', (s) => sounds.push(s.type));
  pet.bus.on('bubble', (b) => bubbles.push(b));
  assert.equal(pet.command('feed', { foodId: 'fish' }), true);
  assert.equal(pet.activity.id, 'eat_fed');
  assert.ok(pet.needs.state.satiety > 60);
  assert.equal(pet.progression.state.stats.meals, 1);
  for (let i = 0; i < 16; i++) pet.update(100);      // 吞咽声在仰头吞的相位（~1.45s）才响
  assert.ok(sounds.includes('gulp'));
  assert.ok(moods.includes('fish'));
  assert.equal(pet.command('pet'), true);
  assert.equal(pet.activity.id, 'petted');
  assert.ok(sounds.includes('peep'));
  assert.ok(moods.includes('heart'));
  assert.equal(pet.command('feed', { foodId: 'nope' }), false);
  assert.equal(pet.command('call'), true);
  assert.ok(sounds.includes('kwak'));
  assert.ok(moods.includes('note'));
  assert.equal(bubbles.length, 0, '不再发文字气泡');
});

test('pet: 自动捕食流程（必定命中时）', () => {
  const pet = createPet({
    species, foods, timeOpts: { startHour: 21 }, needs: { satiety: 15, energy: 80, mood: 60 },
    rng: () => 0.001,
  });
  let caught = 0;
  pet.bus.on('catch', () => caught++);
  pet.setActivity('forage');
  assert.equal(pet.activity.phase, 'approach');
  const before = pet.needs.state.satiety;
  for (let i = 0; i < 130; i++) pet.update(100);   // 13 秒内必完成：走向水池1.4s + 盯梢(最长6.5s) + 出击 + 吞咽
  assert.equal(caught, 1);
  assert.ok(pet.needs.state.satiety > before);
  assert.equal(pet.progression.state.stats.huntsWon, 1);
});

test('pet: 拎起 → 落下 → 落地才继续下一个行为', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 12 } });
  assert.equal(pet.command('grab'), true);
  assert.equal(pet.activity.id, 'held');
  // 被拎着不会自己超时换动作
  for (let i = 0; i < 100; i++) pet.update(100);
  assert.equal(pet.activity.id, 'held');
  assert.equal(pet.command('drop'), true);
  assert.equal(pet.activity.id, 'fall');
  for (let i = 0; i < 50; i++) pet.update(100);
  assert.equal(pet.activity.id, 'fall', '落地前不应切走（渲染层会发 landed）');
  assert.equal(pet.command('landed'), true);
  assert.notEqual(pet.activity.id, 'fall');
  assert.equal(pet.command('landed'), false);
  assert.equal(DURATION.fall(), Infinity);
});

test('pet: 鼠标快速划过会警觉并发出叫声', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 21 } });
  pet.setActivity('idle');
  const sounds = [];
  pet.bus.on('sound', (s) => sounds.push(s.type));
  // 连续两次位置（间隔 30ms，移动 150px），很快地划过宠物旁边
  pet.setPointer(300, 500, 300, 600, 1000);
  pet.setPointer(450, 500, 300, 600, 1030);
  pet.update(30);
  assert.equal(pet.activity.id, 'alert');
  assert.ok(!sounds.includes('kak'), '警觉不再发咔咔声');
  assert.ok(pet.state.cooldowns.alert > 0);
});

test('pet: 拉屎（poop）结束后发 poop 事件并进入冷却', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 21 } });
  let pooped = 0;
  pet.bus.on('poop', () => pooped++);
  const urge = pet.state.poopUrge;
  pet.setActivity('poop');
  for (let i = 0; i < 14; i++) pet.update(100);
  assert.equal(pooped, 1);
  assert.ok(pet.state.cooldowns.poop > 0);
  assert.equal(pet.state.poopUrge, Math.max(0, urge - 1));
});

test('pet: 只有吃了东西才有便意，且要消化一阵；没吃不会凭空拉', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 12 }, needs: { satiety: 30, energy: 15, mood: 60 } });
  assert.equal(pet.state.poopUrge, 0, '新出生的鸟没有便意');
  pet.command('feed', { foodId: 'fish' });
  assert.equal(pet.state.poopUrge, 1);
  assert.ok(pet.state.digestMs > 0, '刚吃完要先消化');
  // 消化期间 brain 看到的便意为 0
  const brain = Brain.createBrain(species);
  const poopAct = brain.activities.find((a) => a.id === 'poop');
  const ctxBase = { needs: { satiety: 70, energy: 80, mood: 60 }, cooldowns: { poop: 0 }, poopUrge: 1, bored: 0 };
  assert.ok(poopAct.score(ctxBase) > 0);
  assert.equal(poopAct.score(Object.assign({}, ctxBase, { poopUrge: 0 })), 0, '没有便意时绝不选拉屎');
  // 消化完 → 便意生效（哄睡让它别中途再去捕食，保证可复现）
  pet.command('sleep');
  for (let i = 0; i < 400; i++) pet.update(100);
  assert.equal(pet.state.digestMs, 0);
});

test('pet: 求偶展示会发出嗡嗡声并有冷却', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 18 } });
  const sounds = [];
  pet.bus.on('sound', (s) => sounds.push(s.type));
  pet.setActivity('courtship');
  for (let i = 0; i < 45; i++) pet.update(100);   // 4.5 秒 > 4.2 秒时长 → 自动结束并进冷却
  assert.ok(sounds.filter((s) => s === 'buzz').length >= 2);
  assert.ok(pet.state.cooldowns.courtship > 100);
});

test('pet: 一直睡觉功能（sleepLock）', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 21 }, needs: { satiety: 70, energy: 90, mood: 60 } });
  assert.notEqual(pet.activity.id, 'sleep');
  pet.command('setSleepLock', { on: true });
  assert.equal(pet.activity.id, 'sleep');
  for (let i = 0; i < 300; i++) pet.update(100);     // 30 秒后精力回满也不醒
  assert.equal(pet.activity.id, 'sleep');
  // 摸一下会短暂回应，然后回到睡觉
  pet.command('pet');
  assert.equal(pet.activity.id, 'petted');
  for (let i = 0; i < 30; i++) pet.update(100);
  assert.equal(pet.activity.id, 'sleep');
  // 关掉锁定 → 醒来
  pet.command('setSleepLock', { on: false });
  assert.notEqual(pet.activity.id, 'sleep');
  // 存档记住锁定状态
  pet.command('setSleepLock', { on: true });
  const data = JSON.parse(JSON.stringify(pet.serialize()));
  const pet2 = createPet({ species, foods, restore: data });
  assert.equal(pet2.state.sleepLock, true);
  assert.equal(pet2.activity.id, 'sleep');
});

test('pet: 清理小互动 / 挠下巴 / 每日首次互动奖励', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 21 }, needs: { satiety: 60, energy: 70, mood: 50 } });
  const moods = []; pet.bus.on('mood', (m) => moods.push(m.kind));
  assert.equal(pet.command('clean', { kind: 'poop' }), true);
  assert.equal(pet.command('clean', { kind: 'poop' }), false, '清理有 3 秒冷却');
  assert.equal(pet.progression.state.stats.cleanings, 1);
  assert.equal(pet.command('pet', { kind: 'chin' }), true);
  assert.equal(pet.activity.duration, 2200, '挠下巴享受更久');
  assert.ok(moods.includes('sun'), '当天第一次互动发太阳图标');
  const suns = moods.filter((x) => x === 'sun').length;
  pet.update(3000);
  pet.command('play');
  assert.equal(moods.filter((x) => x === 'sun').length, suns, '同一天不再重复给每日奖励');
});

test('pet: 捕鱼时机小游戏（strikeTap 加成）', () => {
  const H = require('../src/core/hunting.js');
  const foods2 = foods;
  const h = H.createHunting(foods2);
  const fish2 = foods2.find((f) => f.id === 'fish');
  assert.ok(h.roll({ skill: 1, rng: () => 0.99, bonus: 0.35 }).chance > h.roll({ skill: 1, rng: () => 0.99, bonus: 0 }).chance);

  const pet = createPet({ species, foods, timeOpts: { startHour: 21 }, needs: { satiety: 15, energy: 80, mood: 60 }, rng: () => 0.001 });
  pet.setActivity('forage');
  assert.equal(pet.command('strikeTap'), false, '不是出击阶段无效');
  pet.update(1400);                       // approach 结束 → watch
  assert.equal(pet.activity.phase, 'watch');
  for (let i = 0; i < 40 && pet.activity.phase === 'watch'; i++) pet.update(200);   // 盯完 → strike (phaseT=0)
  assert.equal(pet.activity.phase, 'strike');
  pet.update(346);                        // 480ms 出击的啄击帧（k=0.72，±120ms 甜区）
  assert.equal(pet.command('strikeTap'), true);
  assert.equal(pet.activity.meta.tapBonus, 0.35);
});

test('pet: 偏好的食物额外加心情', () => {
  const mk = () => createPet({ species, foods, timeOpts: { startHour: 12 }, needs: { satiety: 30, energy: 80, mood: 50 } });
  const a = mk(); a.command('feed', { foodId: 'frog' });      // favorite
  const b = mk(); b.command('feed', { foodId: 'insect' });    // 非 favorite
  assert.ok(a.needs.state.mood >= b.needs.state.mood + 3.5, '偏好食物心情 +4 额外');
});

test('pet: 蹦跳时点击互动（playTap）', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 12 }, needs: { satiety: 60, energy: 80, mood: 50 } });
  const moods = []; pet.bus.on('mood', (m) => moods.push(m.kind));
  pet.command('play');
  assert.equal(pet.activity.id, 'play');
  assert.equal(pet.activity.meta.taps, 0);
  const m0 = pet.needs.state.mood;
  for (let i = 0; i < 3; i++) assert.equal(pet.command('playTap'), true);
  assert.equal(pet.activity.meta.taps, 3);
  assert.ok(pet.needs.state.mood >= m0 + 1);
  assert.ok(moods.includes('sparkle'));
  for (let i = 0; i < 3; i++) assert.equal(pet.command('playTap'), true);
  assert.equal(pet.command('playTap'), false, '最多 6 下');
  pet.update(1600);
  assert.notEqual(pet.activity.id, 'play');
  assert.equal(pet.command('playTap'), false, '不在蹦跳时无效');
});

test('progression: 新猎物图鉴收集（首次 +5exp，不重复）', () => {
  const p = Progression.createProgression();
  assert.equal(p.recordCatch('fish'), true);
  assert.equal(p.recordCatch('fish'), false);
  assert.equal(p.recordCatch('frog'), true);
  assert.equal(p.caughtCount(), 2);
  const data = JSON.parse(JSON.stringify(p.serialize()));
  const p2 = Progression.createProgression();
  p2.restore(data);
  assert.equal(p2.caughtCount(), 2);
  assert.equal(p2.recordCatch('fish'), false, '读档后旧猎物不算新');
});

test('pet: 飞行/捕食/爬墙等锁定状态不被摸头喂食插队', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 21 }, needs: { satiety: 40, energy: 80, mood: 60 } });
  pet.setActivity('fly');
  assert.equal(pet.command('pet'), false);
  assert.equal(pet.command('feed', { foodId: 'fish' }), false);
  assert.equal(pet.command('play'), false);
  assert.equal(pet.command('call'), false);
  assert.equal(pet.activity.id, 'fly', '状态保持不被插队');
  pet.setActivity('forage');
  assert.equal(pet.command('pet'), false, '捕食中也不能插队');
  pet.setActivity('idle');
  assert.equal(pet.command('pet'), true, '空闲时正常可摸');
});

test('pet: 存档往返', () => {
  const pet = createPet({ species, foods, timeOpts: { startHour: 18 }, needs: { satiety: 33, energy: 44, mood: 55 } });
  pet.command('feed', { foodId: 'frog' });
  const data = JSON.parse(JSON.stringify(pet.serialize()));
  const pet2 = createPet({ species, foods, restore: data });
  assert.equal(pet2.needs.state.satiety, pet.needs.state.satiety);
  assert.equal(pet2.time.serialize().hour, pet.time.serialize().hour);
  assert.equal(pet2.progression.state.stats.meals, 1);
});

test('自主动作间隔可更新，等待不挡手动指令或睡眠锁，零值恢复原调度',()=>{
  const pet=createPet({species,foods,needs:{energy:80,satiety:80}});
  assert.equal(pet.setActionGap(12),true);
  assert.equal(pet.setActionGap(301),false);
  assert.equal(pet.setActionGap(-1),false);
  const call=pet.setActivity('call');
  const duration=call.duration;
  pet.setActionGap(24);
  assert.equal(call.duration,duration);
  pet.update(duration);
  assert.equal(pet.activity.id,'idle');
  assert.equal(pet.activity.duration,24000);
  pet.update(1700);pet.setActionGap(5);
  assert.equal(pet.activity.duration,5000);
  assert.equal(pet.command('call'),true);
  pet.update(duration);
  pet.setActionGap(0);
  pet.brain.choose=()=>'walk';
  pet.update(20);assert.equal(pet.activity.id,'walk');
  pet.setActionGap(300);pet.state.sleepLock=true;
  pet.setActivity('call');pet.update(duration);
  assert.equal(pet.activity.id,'sleep');
});

test('喂食提示与实际结果一致，间隔内七种食物均能喂且不重复结算',()=>{
  for(const food of foods) {
    const pet=createPet({species,foods,needs:{satiety:97.4}});
    pet.setActionGap(12);
    const feed=()=>pet.command('feed',{foodId:food.id});
    assert.match(pet.feedStatus().reason,/已吃饱/);assert.equal(feed(),false);
    pet.needs.state.satiety=40;
    pet.setActivity('fly');assert.ok(pet.feedStatus().reason);assert.equal(feed(),false);
    pet.setActivity('idle',{waiting:true});assert.equal(pet.feedStatus().reason,'');
    assert.equal(feed(),true);assert.equal(pet.activity.meta.food.id,food.id);
    assert.equal(feed(),false);assert.equal(pet.needs.state.satiety,40+food.satiety);
    assert.equal(pet.progression.state.stats.meals,1);
  }
});

test('五种日常动作进入自主选择，近期做过的动作暂不重复',()=>{
  const brain=Brain.createBrain(species);
  const pet=createPet({species,foods});
  for(const id of ['wingReach','peerDown','skyWatch','nodOff','shoulderPreen']){
    assert.ok(brain.candidates(ctx({recent:[]})).some(a=>a.id===id));
    assert.ok(!brain.candidates(ctx({recent:['walk',id]})).some(a=>a.id===id));
    pet.setActivity(id);
    assert.equal(pet.activity.duration,DURATION[id]());
    assert.equal(pet.activity.anim,id);
  }
});
