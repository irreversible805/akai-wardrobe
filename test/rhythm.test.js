'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { sanitizeConfig } = require('../src/logic');
const {
  MINUTE,
  HOUR,
  FOOD_MENU,
  FOOD_CLIPS,
  foodById,
  parseMinutes,
  formatMinutes,
  rhythmConfig,
  dayKeyOf,
  ensureWakeFluctuation,
  sleepEnergyAt,
  buddyStatus,
  normalizeBuddy,
  tickBuddy,
  applyFood,
  mealPeriodFor,
  pickSelfOrder,
  statusText,
  meterLabel,
} = require('../src/rhythm');

const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute, 0, 0).getTime();
const FIXED = { wakeTime: '06:00', mealGapHours: 6, tiredTime: '22:00', rhythmEnabled: true };

function freshBuddy(now, config = FIXED) {
  return normalizeBuddy(null, now, config, () => 0.5);
}

test('rhythm: clock parsing and formatting', () => {
  assert.equal(parseMinutes('06:00'), 360);
  assert.equal(parseMinutes('6:05'), 365);
  assert.equal(parseMinutes('23:59'), 1439);
  assert.equal(parseMinutes('24:00', 360), 360);
  assert.equal(parseMinutes('bad', 360), 360);
  assert.equal(parseMinutes(null, 1320), 1320);
  assert.equal(formatMinutes(360), '06:00');
  assert.equal(formatMinutes(1380), '23:00');
  assert.equal(formatMinutes(1440), '00:00');
});

test('rhythm: config defaults and clamping', () => {
  const base = rhythmConfig({});
  assert.deepEqual(
    { enabled: base.enabled, wakeMinutes: base.wakeMinutes, tiredMinutes: base.tiredMinutes, mealGapHours: base.mealGapHours, bedMinutes: base.bedMinutes },
    { enabled: true, wakeMinutes: 360, tiredMinutes: 1320, mealGapHours: 6, bedMinutes: 1380 },
  );
  assert.equal(rhythmConfig({ rhythmEnabled: false }).enabled, false);
  const custom = rhythmConfig({ wakeTime: '07:30', tiredTime: '23:30', mealGapHours: 4 });
  assert.equal(custom.wakeMinutes, 450);
  assert.equal(custom.tiredMinutes, 1410);
  assert.equal(custom.bedMinutes, 1470);
  assert.equal(custom.mealGapHours, 4);
  assert.equal(rhythmConfig({ mealGapHours: 99 }).mealGapHours, 8);
  assert.equal(rhythmConfig({ mealGapHours: 1 }).mealGapHours, 3);
  assert.equal(rhythmConfig({ wakeTime: 'xx' }).wakeMinutes, 360);
});

test('rhythm: sleep window, wake fluctuation and tired time follow local clock', () => {
  const buddy = { satiety: 80, energy: 80, lastMealAt: at(26, 12, 0), wakeFluct: null };
  // +15 分钟波动固定在 26 日这个作息日
  const dayKey = dayKeyOf(at(26, 12));
  assert.equal(dayKey, '2026-12-26');
  const shift = ensureWakeFluctuation(buddy, dayKey, () => 0.999);
  assert.equal(shift, 15);
  assert.equal(ensureWakeFluctuation(buddy, dayKey, () => 0), 15, 'fluctuation stays fixed for the day');

  // 实际起床 06:15
  const beforeWake = buddyStatus(at(26, 6, 5), FIXED, buddy, () => 0);
  assert.equal(beforeWake.asleep, true);
  assert.equal(beforeWake.tired, false);
  assert.equal(new Date(beforeWake.wakeAt).getHours(), 6);
  assert.equal(new Date(beforeWake.wakeAt).getMinutes(), 15);

  const awake = buddyStatus(at(26, 6, 16), FIXED, buddy, () => 0);
  assert.equal(awake.asleep, false);
  assert.equal(awake.tired, false);

  const evening = buddyStatus(at(26, 21, 59), FIXED, buddy, () => 0);
  assert.equal(evening.asleep, false);
  assert.equal(evening.tired, false);

  const tired = buddyStatus(at(26, 22, 0), FIXED, buddy, () => 0);
  assert.equal(tired.asleep, false);
  assert.equal(tired.tired, true);

  const bed = buddyStatus(at(26, 23, 0), FIXED, buddy, () => 0);
  assert.equal(bed.asleep, true);
  assert.equal(bed.tired, false);
  assert.equal(new Date(bed.bedtimeAt).getHours(), 23);

  // 凌晨 2 点仍属于前一个作息日的睡眠
  const night = buddyStatus(at(26, 2, 0), FIXED, buddy, () => 0);
  assert.equal(night.asleep, true);
  assert.equal(night.dayKey, '2026-12-25');

  // 前一天 5:50 仍是 24 日作息日的睡眠（起床波动 -15 分钟）
  const prevNight = buddyStatus(at(25, 5, 50), FIXED, buddy, () => 0);
  assert.equal(prevNight.asleep, true);
  assert.equal(prevNight.dayKey, '2026-12-24');

  // 波动范围在 ±15 分钟内
  const b2 = { satiety: 80, energy: 80, lastMealAt: at(26, 12), wakeFluct: null };
  assert.equal(ensureWakeFluctuation(b2, 'd1', () => 0), -15);
  assert.equal(ensureWakeFluctuation(b2, 'd2', () => 0.5), 0);
  assert.equal(ensureWakeFluctuation(b2, 'd3', () => 1), 15);
});

test('rhythm: disabled rhythm never sleeps, tires or asks for food', () => {
  const config = { ...FIXED, rhythmEnabled: false };
  const buddy = freshBuddy(at(26, 12), config);
  buddy.lastMealAt = at(26, 0, 0);
  for (const [h, m] of [[2, 0], [6, 30], [12, 0], [22, 30], [23, 30]]) {
    const st = buddyStatus(at(26, h, m), config, buddy, () => 0.5);
    assert.equal(st.enabled, false);
    assert.equal(st.asleep, false);
    assert.equal(st.tired, false);
    assert.equal(st.hungry, false);
  }
});

test('rhythm: hunger after meal gap only while awake', () => {
  const buddy = freshBuddy(at(26, 6, 30));
  buddy.lastMealAt = at(26, 12, 0);
  assert.equal(buddyStatus(at(26, 17, 59), FIXED, buddy, () => 0.5).hungry, false);
  const hungry = buddyStatus(at(26, 18, 0), FIXED, buddy, () => 0.5);
  assert.equal(hungry.hungry, true);
  assert.equal(Math.round(hungry.minutesSinceMeal), 360);
  // 睡着了就不饿
  assert.equal(buddyStatus(at(26, 23, 30), FIXED, buddy, () => 0.5).hungry, false);
  // 间隔可调：4 小时
  const shortGap = { ...FIXED, mealGapHours: 4 };
  assert.equal(buddyStatus(at(26, 15, 59), shortGap, buddy, () => 0.5).hungry, false);
  assert.equal(buddyStatus(at(26, 16, 0), shortGap, buddy, () => 0.5).hungry, true);
});

test('rhythm: normalizeBuddy seeds a sensible first-run state', () => {
  const now = at(26, 15, 0);
  const buddy = normalizeBuddy(null, now, FIXED, () => 0.5);
  assert.equal(buddy.morningDay, '2026-12-26', 'no morning routine on first launch during the day');
  assert.equal(buddy.sleepAnnounced, null);
  assert.ok(buddy.satiety > 0 && buddy.satiety <= 100);
  assert.ok(buddy.energy > 30 && buddy.energy <= 100);
  assert.equal(buddy.totalMeals, 0);
  assert.ok(now - buddy.lastMealAt <= 2 * HOUR);
  const st = buddyStatus(now, FIXED, buddy, () => 0.5);
  assert.equal(st.hungry, false, 'fresh buddy is not hungry right away');

  // 夜里首次启动：正在睡觉，早晨会触发作息流程
  const late = normalizeBuddy(null, at(26, 1, 30), FIXED, () => 0.5);
  assert.equal(late.morningDay, null);
  assert.equal(late.sleepAnnounced, '2026-12-25');
  assert.ok(late.energy < 60);

  // 旧存档没有新字段时不会在白天补做早晨流程
  const upgraded = normalizeBuddy({ satiety: 55, energy: 70, lastMealAt: at(26, 11, 0) }, now, FIXED, () => 0.5);
  assert.equal(upgraded.morningDay, '2026-12-26');
  assert.equal(upgraded.satiety, 55);
  assert.equal(upgraded.energy, 70);
  assert.equal(upgraded.totalMeals, 0);

  // 数值越界会被收敛
  const wild = normalizeBuddy({ satiety: 500, energy: -20, lastMealAt: now + 999 }, now, FIXED, () => 0.5);
  assert.equal(wild.satiety, 100);
  assert.equal(wild.energy, 0);
  assert.ok(wild.lastMealAt <= now);
});

test('rhythm: satiety and energy decay while awake, energy recovers while asleep', () => {
  const now = at(26, 9, 0);
  const buddy = freshBuddy(now);
  buddy.satiety = 80;
  buddy.energy = 90;
  buddy.decayAt = now;
  const st1 = tickBuddy(buddy, now + HOUR, FIXED, () => 0.5);
  assert.ok(Math.abs(st1.satiety - 67) <= 1, `satiety after 1h awake ~67, got ${st1.satiety}`);
  assert.ok(Math.abs(buddy.energy - 85.8) <= 0.05, `energy after 1h awake ~85.8, got ${buddy.energy}`);
  assert.equal(st1.energy, 86);
  assert.equal(st1.tired, false);

  // 疲惫时段精力掉得更快（22:00 后每小时 6 点）
  const late = at(26, 22, 0);
  buddy.energy = 40;
  buddy.decayAt = late;
  tickBuddy(buddy, late + 0.5 * HOUR, FIXED, () => 0.5);
  assert.ok(Math.abs(buddy.energy - 37) <= 0.05, `energy after tired half hour ~37, got ${buddy.energy}`);

  // 睡眠中饱食度冻结、精力按睡眠进度回升
  const bed = at(26, 23, 0);
  const atBed = buddyStatus(bed, FIXED, buddy, () => 0.5);
  buddy.satiety = 50;
  buddy.decayAt = bed;
  buddy.energy = 20;
  tickBuddy(buddy, bed + 4 * HOUR, FIXED, () => 0.5);
  assert.equal(buddy.satiety, 50);
  const expected = sleepEnergyAt(bed + 4 * HOUR, atBed.bedtimeAt, atBed.wakeAt + 24 * HOUR);
  assert.equal(buddy.energy, expected);
  assert.ok(buddy.energy > 55 && buddy.energy < 80);

  // 关闭作息后不再衰减
  const off = { ...FIXED, rhythmEnabled: false };
  const b3 = normalizeBuddy(null, now, off, () => 0.5);
  b3.satiety = 70;
  b3.energy = 70;
  b3.decayAt = now;
  tickBuddy(b3, now + 3 * HOUR, off, () => 0.5);
  assert.equal(b3.satiety, 70);
  assert.equal(b3.energy, 70);
});

test('rhythm: decay accumulates under 500ms ticks (no rounding stall)', () => {
  const start = at(26, 9, 0);
  const buddy = freshBuddy(start);
  buddy.satiety = 82;
  buddy.energy = 90;
  buddy.decayAt = start;
  let now = start;
  for (let i = 0; i < 2 * 3600 * 2; i += 1) {
    now += 500;
    tickBuddy(buddy, now, FIXED, () => 0.5);
  }
  assert.ok(Math.abs(buddy.satiety - 56) <= 0.2, `satiety after 2h of 500ms ticks ~56, got ${buddy.satiety}`);
  assert.ok(Math.abs(buddy.energy - 81.6) <= 0.1, `energy after 2h of 500ms ticks ~81.6, got ${buddy.energy}`);
  const st = buddyStatus(now, FIXED, buddy, () => 0.5);
  assert.equal(st.satiety, 56);
  assert.equal(st.energy, 82);
});

test('rhythm: food effects update satiety, energy and meal timing by kind', () => {
  const now = at(26, 12, 0);
  const buddy = freshBuddy(now);
  buddy.satiety = 20;
  buddy.energy = 40;
  buddy.lastMealAt = at(26, 6, 30);
  const meal = foodById('noodles');
  applyFood(buddy, meal, now);
  assert.equal(buddy.satiety, 72);
  assert.equal(buddy.energy, 58);
  assert.equal(buddy.lastMealAt, now);
  assert.equal(buddy.totalMeals, 1);
  assert.deepEqual(buddy.lastFeed, { id: 'noodles', at: now });

  // 饮料不顶饿：不刷新进食时间
  const lastMeal = buddy.lastMealAt;
  applyFood(buddy, foodById('tea'), now + 10 * MINUTE);
  assert.equal(buddy.lastMealAt, lastMeal);
  assert.ok(buddy.energy > 58);
  assert.equal(buddy.totalMeals, 1);

  // 点心算进食
  applyFood(buddy, foodById('osmanthus'), now + 20 * MINUTE);
  assert.equal(buddy.lastMealAt, now + 20 * MINUTE);
  assert.equal(buddy.totalMeals, 1);

  // 上限 100
  buddy.satiety = 99;
  buddy.energy = 99;
  applyFood(buddy, foodById('rice'), now + 30 * MINUTE);
  assert.equal(buddy.satiety, 100);
  assert.equal(buddy.energy, 100);
});

test('rhythm: food menu is rich and consistent', () => {
  assert.ok(FOOD_MENU.length >= 14);
  const ids = new Set();
  const clips = new Set();
  const kinds = { drink: 0, meal: 0, snack: 0 };
  for (const item of FOOD_MENU) {
    assert.ok(!ids.has(item.id), `duplicate id ${item.id}`);
    ids.add(item.id);
    assert.ok(item.name && item.name.trim(), `${item.id} name`);
    assert.ok(item.note && item.note.trim(), `${item.id} note`);
    assert.ok(FOOD_CLIPS.includes(item.clip), `${item.id} clip`);
    assert.ok(!clips.has(item.clip), `duplicate clip ${item.clip}`);
    clips.add(item.clip);
    assert.ok(['drink', 'bowl', 'hand'].includes(item.style), `${item.id} style`);
    if (item.kind === 'drink') {
      assert.equal(item.style, 'drink', `${item.id} drink style`);
      assert.ok(item.clip.startsWith('drink'), `${item.id} drink clip`);
    } else {
      assert.ok(item.style !== 'drink', `${item.id} is eaten`);
      assert.ok(item.clip.startsWith('eat'), `${item.id} eat clip`);
    }
    assert.ok(item.satiety >= 0 && item.satiety <= 60, `${item.id} satiety`);
    assert.ok(item.energy > 0 && item.energy <= 25, `${item.id} energy`);
    kinds[item.kind] += 1;
    if (item.kind === 'meal') {
      assert.ok(Array.isArray(item.meals) && item.meals.length >= 1, `${item.id} meal periods`);
      for (const m of item.meals) assert.ok(['breakfast', 'lunch', 'dinner'].includes(m));
    }
  }
  assert.equal(FOOD_CLIPS.length, FOOD_MENU.length, 'every menu item gets its own clip');
  assert.ok(kinds.drink >= 4, 'at least four drinks');
  assert.ok(kinds.meal >= 6, 'at least six meals');
  assert.ok(kinds.snack >= 4, 'at least four snacks');
  for (const clip of FOOD_CLIPS) {
    assert.ok(FOOD_MENU.some((item) => item.clip === clip), `no item uses clip ${clip}`);
  }
  for (const period of ['breakfast', 'lunch', 'dinner']) {
    const options = FOOD_MENU.filter((item) => item.kind === 'meal' && item.meals.includes(period));
    assert.ok(options.length >= 3, `${period} needs at least three options`);
    assert.ok(options.some((item) => item.style === 'bowl'), `${period} has a bowl option`);
    assert.ok(options.some((item) => item.style === 'hand'), `${period} has a handheld option`);
  }
  assert.equal(foodById('water').clip, 'drinkWater');
  assert.equal(foodById('milk').clip, 'drink');
  assert.equal(foodById('noodles').clip, 'eatBowl');
  assert.equal(foodById('noodles').name, '红烧牛肉面');
  assert.equal(foodById('nope'), null);
});

test('rhythm: self-order picks a fitting meal for the time of day', () => {
  assert.equal(mealPeriodFor(at(26, 6, 40), FIXED), 'breakfast');
  assert.equal(mealPeriodFor(at(26, 10, 29), FIXED), 'breakfast');
  assert.equal(mealPeriodFor(at(26, 10, 30), FIXED), 'lunch');
  assert.equal(mealPeriodFor(at(26, 12, 20), FIXED), 'lunch');
  assert.equal(mealPeriodFor(at(26, 15, 59), FIXED), 'lunch');
  assert.equal(mealPeriodFor(at(26, 16, 0), FIXED), 'dinner');
  assert.equal(mealPeriodFor(at(26, 20, 15), FIXED), 'dinner');
  assert.equal(mealPeriodFor(at(26, 4, 0), FIXED), 'dinner');

  for (const period of ['breakfast', 'lunch', 'dinner']) {
    for (const r of [0, 0.4, 0.999]) {
      const pick = pickSelfOrder(period, () => r, null);
      assert.equal(pick.kind, 'meal');
      assert.ok(pick.meals.includes(period));
    }
    const first = pickSelfOrder(period, () => 0, null);
    const second = pickSelfOrder(period, () => 0, first.id);
    assert.notEqual(second.id, first.id, `${period} avoids repeating the last meal`);
  }
});

test('rhythm: status copy and meter labels', () => {
  const buddy = freshBuddy(at(26, 12, 0));
  assert.match(statusText(buddyStatus(at(26, 3, 0), FIXED, buddy, () => 0.5)), /睡着/);
  assert.match(statusText(buddyStatus(at(26, 22, 30), FIXED, buddy, () => 0.5)), /疲惫/);
  buddy.lastMealAt = at(26, 6, 0);
  assert.match(statusText(buddyStatus(at(26, 12, 30), FIXED, buddy, () => 0.5)), /饿/);
  assert.equal(statusText({ enabled: false }), '作息提醒未开启');
  assert.equal(meterLabel(95), '充足');
  assert.equal(meterLabel(70), '不错');
  assert.equal(meterLabel(45), '一般');
  assert.equal(meterLabel(10), '偏低');
});

test('rhythm: sanitizeConfig keeps new rhythm fields safe', () => {
  const defaults = sanitizeConfig({});
  assert.equal(defaults.rhythmEnabled, true);
  assert.equal(defaults.wakeTime, '06:00');
  assert.equal(defaults.tiredTime, '22:00');
  assert.equal(defaults.mealGapHours, 6);
  const custom = sanitizeConfig({ rhythmEnabled: false, wakeTime: '7:05', tiredTime: '23:15', mealGapHours: 5 });
  assert.equal(custom.rhythmEnabled, false);
  assert.equal(custom.wakeTime, '07:05');
  assert.equal(custom.tiredTime, '23:15');
  assert.equal(custom.mealGapHours, 5);
  const wild = sanitizeConfig({ wakeTime: '99:99', tiredTime: 'noon', mealGapHours: 42 });
  assert.equal(wild.wakeTime, '06:00');
  assert.equal(wild.tiredTime, '22:00');
  assert.equal(wild.mealGapHours, 8);
  assert.equal(sanitizeConfig({ mealGapHours: 1 }).mealGapHours, 3);
});
