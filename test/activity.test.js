'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  ACTIVITY_META,
  IDLE_ACTIVITY_POOL,
  BREAK_ACTIVITY_POOL,
  FOCUS_ACTIVITY,
  EYE_MASSAGE_ACTIVITY,
  EYE_MASSAGE_DURATION_MS,
  BREAK_STRETCH_MS,
  BREAK_DRINK_MS,
  chooseNextActivity,
  nextActivityDelay,
  nextEyeMassageDelay,
  activityMood,
} = require('../src/activity');
const { POOLS, line } = require('../src/lines');

test('activity rotation: idle never repeats the current activity', () => {
  for (const current of IDLE_ACTIVITY_POOL) {
    for (const r of [0, 0.5, 0.999]) {
      const next = chooseNextActivity('idle', current, () => r);
      assert.ok(IDLE_ACTIVITY_POOL.includes(next));
      assert.notEqual(next, current);
    }
  }
  assert.equal(chooseNextActivity('paused', 'read'), null);
  assert.equal(chooseNextActivity('done', 'idle'), null);
});

test('activity rotation: focusing stays seated at the desk', () => {
  assert.equal(FOCUS_ACTIVITY, 'deskRead');
  for (const current of ['idle', 'read', 'think', 'meditate', 'wipe', 'deskRead', 'eyeMassage']) {
    for (const r of [0, 0.5, 0.999]) {
      assert.equal(chooseNextActivity('focusing', current, () => r), 'deskRead');
    }
  }
  assert.equal(chooseNextActivity('focusing', 'deskRead', () => 0.5), 'deskRead');
  for (const r of [0, 0.5, 0.999]) {
    assert.equal(nextActivityDelay('focusing', () => r), 0, 'focus pose does not rotate on a timer');
  }
  assert.ok(!IDLE_ACTIVITY_POOL.includes('eyeMassage'));
  assert.ok(!IDLE_ACTIVITY_POOL.includes('deskRead'));
  assert.ok(!BREAK_ACTIVITY_POOL.includes('eyeMassage'));
});

test('activity rotation: breaks alternate between resting and meditating', () => {
  assert.equal(chooseNextActivity('break', 'rest', () => 0), 'meditate');
  assert.equal(chooseNextActivity('break', 'meditate', () => 0), 'rest');
  for (const current of BREAK_ACTIVITY_POOL) {
    assert.notEqual(chooseNextActivity('break', current, () => 0.7), current);
  }
});

test('activity rotation: eye massage comes every 10–15 minutes and lasts a few seconds', () => {
  assert.equal(nextEyeMassageDelay(() => 0), 600000);
  assert.equal(nextEyeMassageDelay(() => 0.999), Math.round(600000 + 0.999 * 300000));
  assert.ok(nextEyeMassageDelay(() => 0.999) <= 900000);
  assert.ok(EYE_MASSAGE_DURATION_MS >= 6000 && EYE_MASSAGE_DURATION_MS <= 15000);
  assert.ok(BREAK_STRETCH_MS >= 2500 && BREAK_STRETCH_MS <= 6000);
  assert.ok(BREAK_DRINK_MS >= 4000 && BREAK_DRINK_MS <= 9000);
});

test('activity rotation: delays stay inside the intended ranges', () => {
  assert.equal(nextActivityDelay('break', () => 0), 45000);
  assert.equal(nextActivityDelay('break', () => 0.999), 74970);
  assert.equal(nextActivityDelay('idle', () => 0), 65000);
  assert.ok(nextActivityDelay('idle', () => 0.999) <= 120000);
  assert.equal(nextActivityDelay('paused', () => 0), 0);
  assert.equal(nextActivityDelay('done', () => 0), 0);
});

test('activity moods: phase overrides activity where needed', () => {
  assert.equal(activityMood('done', 'read'), 'celebrate');
  assert.equal(activityMood('paused', 'read'), 'idle');
  assert.equal(activityMood('paused', 'deskRead'), 'deskRead');
  assert.equal(activityMood('paused', 'eyeMassage'), 'deskRead');
  assert.equal(activityMood('break', 'rest'), 'rest');
  assert.equal(activityMood('break', 'meditate'), 'meditate');
  assert.equal(activityMood('break', 'read'), 'rest');
  assert.equal(activityMood('idle', 'read'), 'read');
  assert.equal(activityMood('focusing', 'think'), 'deskRead');
  assert.equal(activityMood('focusing', 'deskRead'), 'deskRead');
  assert.equal(activityMood('focusing', EYE_MASSAGE_ACTIVITY), 'eyeMassage');
  assert.equal(activityMood('idle', 'tell'), 'tell');
  assert.equal(activityMood('idle', 'unknown'), 'idle');
  assert.ok(!IDLE_ACTIVITY_POOL.includes('tell'));
  assert.ok(!BREAK_ACTIVITY_POOL.includes('tell'));
});

test('line pools: every activity has ambient and click lines', () => {
  for (const [activity, meta] of Object.entries(ACTIVITY_META)) {
    assert.ok(POOLS[meta.ambientKey] && POOLS[meta.ambientKey].length >= 5, `${activity} ambient`);
    assert.ok(POOLS[meta.clickKey] && POOLS[meta.clickKey].length >= 3, `${activity} click`);
  }
  assert.ok(POOLS.breakMeditate.length >= 3);
  assert.ok(POOLS.focusAmbient.length >= 5);
  assert.ok(POOLS.roam.length >= 4);
  assert.ok(POOLS.roamNone.length >= 2);
  assert.ok(POOLS.far.length >= 4);
  assert.ok(POOLS.stroll.length >= 4);
  assert.ok(POOLS.returnNear.length >= 3);
  assert.ok(POOLS.clickFar.length >= 3);
  assert.ok(POOLS.guideAsk.length >= 4);
  assert.ok(POOLS.guideGo.length >= 4);
  assert.ok(POOLS.guideStay.length >= 3);
  assert.ok(POOLS.guideCancel.length >= 3);
  assert.ok(POOLS.focusAspire.length >= 100);
  assert.ok(POOLS.idleAmbient.length >= 50);
  assert.ok(POOLS.readAmbient.length >= 12);
  assert.ok(POOLS.focusAmbient.length >= 12);
  assert.ok(POOLS.breakAmbient.length >= 10);
  for (const key of ['tellAmbient', 'clickBio', 'bioSearch', 'bioSearchCurated', 'bioIntro', 'bioIntroInspire', 'bioOutro', 'bioOutroInspire']) {
    assert.ok(POOLS[key] && POOLS[key].length >= 5, `${key} pool`);
  }
  for (const key of ['bioMiss', 'bioBusy', 'focusMid', 'focusLast5', 'focusStart', 'complete']) {
    assert.ok(POOLS[key] && POOLS[key].length >= 2, `${key} pool`);
  }
});

test('line pools: desk life, meals and daily rhythm copy', () => {
  for (const key of ['deskReadAmbient', 'clickDeskRead', 'clickEyeMassage', 'breakStretch', 'breakDrink', 'feedAfter', 'resumeAfterMeal', 'wakeUp', 'washUp', 'sleepClick', 'tiredAmbient']) {
    assert.ok(POOLS[key] && POOLS[key].length >= 3, `${key} pool`);
  }
  for (const key of ['eyeMassageAmbient', 'eyeMassageStart', 'eyeMassageDone', 'feedFull', 'sleepStart', 'sleepBusy', 'orderStart', 'orderStartBreakfast']) {
    assert.ok(POOLS[key] && POOLS[key].length >= 2, `${key} pool`);
  }
  for (const key of ['feedDrink', 'feedBowl', 'feedSnack']) {
    assert.ok(POOLS[key] && POOLS[key].length >= 4, `${key} pool`);
    for (const item of POOLS[key]) assert.ok(item.includes('{food}'), `${key} should mention the food: ${item}`);
    assert.ok(line(key, { food: '红烧牛肉面' }, { random: () => 0 }).includes('红烧牛肉面'));
  }
});

test('outfit art: standees, desk scenes and every food eating scene are present', () => {
  const root = path.resolve(__dirname, '..');
  const { OUTFITS } = require('../src/wardrobe');
  const { FOOD_CLIPS } = require('../src/rhythm');
  for (const outfit of OUTFITS) {
    const file = path.join(root, 'src', 'renderer', 'assets', 'outfits', `${outfit.id}.png`);
    assert.ok(fs.existsSync(file), `missing standee ${outfit.id}.png`);
    const deskFile = path.join(root, 'src', 'renderer', 'assets', 'outfits', `${outfit.id}-desk.png`);
    assert.ok(fs.existsSync(deskFile), `missing desk scene ${outfit.id}-desk.png`);
    for (const clip of FOOD_CLIPS) {
      const eatFile = path.join(root, 'src', 'renderer', 'assets', 'outfits', `${outfit.id}-${clip}.png`);
      assert.ok(fs.existsSync(eatFile), `missing eat scene ${outfit.id}-${clip}.png`);
    }
  }
});

test('line pools: placeholder filling and scholarly tone', () => {
  assert.equal(line('focusStart', { task: '精读论文', m: 25 }, { random: () => 0 }), '好，这 25 分钟交给「精读论文」。我在旁边读书，我们各自专心。');
  assert.match(line('focusLast5', { left: 4 }, { random: () => 0 }), /4/);
  const all = Object.values(POOLS).flat().join('\n');
  assert.ok(!/啃|挪了一点点/.test(all), 'colloquial phrases should be removed');
  assert.ok(!/先生/.test(all), 'bio lines must stay gender-neutral (居里夫人, 霍金 is a man, etc.)');
  for (const [key, pool] of Object.entries(POOLS)) {
    for (const item of pool) {
      assert.ok(item.trim().length > 0, `${key} has empty line`);
      assert.ok(!item.includes('{name}') || key !== 'focusMid');
      if (key.startsWith('bio') && !key.startsWith('bioBusy')) {
        assert.ok(item.includes('{name}'), `${key} line should mention the scientist: ${item}`);
      }
      if (key === 'tellAmbient' || key === 'clickBio' || key === 'focusAspire') {
        assert.ok(!item.includes('{name}') && !item.includes('{field}'), `${key} should not use scientist placeholders`);
      }
    }
  }
  const aspire = POOLS.focusAspire.join('\n');
  assert.ok(/往后|等|将来|未来|日后|那一天|那时|将来/.test(aspire), 'aspire lines should point at the future');
  assert.ok(!/工资|名利|发财|暴富/.test(aspire), 'aspire lines should stay idealistic, not money-focused');
  const outro = POOLS.bioOutroInspire.join('\n');
  assert.ok(!/他能走到|她也能走到/.test(outro), 'bio outro must not assume the figure is male');
});
