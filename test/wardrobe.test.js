'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const wardrobe = require('../src/wardrobe');
const lines = require('../src/lines');

test('七套穿搭覆盖一周七天且 id 唯一', () => {
  assert.equal(wardrobe.OUTFITS.length, 7);
  assert.equal(new Set(wardrobe.OUTFITS.map((o) => o.id)).size, 7);
  assert.deepEqual([...new Set(wardrobe.OUTFITS.map((o) => o.day))].sort(), [0, 1, 2, 3, 4, 5, 6]);
  for (const o of wardrobe.OUTFITS) {
    assert.ok(o.name && o.tag && o.pieces, `${o.id} 缺少文案`);
  }
});

test('outfitForDate 按本地星期返回对应穿搭', () => {
  const mon = new Date(2026, 11, 28);
  assert.equal(mon.getDay(), 1);
  assert.equal(wardrobe.outfitForDate(mon).id, 'trench-cream');
  const sun = new Date(2027, 0, 3);
  assert.equal(sun.getDay(), 0);
  assert.equal(wardrobe.outfitForDate(sun).id, 'trench-dove');
  const seen = new Set();
  for (let i = 0; i < 7; i += 1) {
    seen.add(wardrobe.outfitForDate(new Date(2026, 11, 28 + i)).id);
  }
  assert.equal(seen.size, 7);
});

test('weekly 跟随星期，fixed 固定所选', () => {
  const mon = new Date(2026, 11, 28);
  const weekly = { mode: 'weekly', fixedId: null };
  assert.equal(wardrobe.currentOutfit(weekly, mon).id, 'trench-cream');
  const fixed = wardrobe.wear(weekly, 'cardigan-navy');
  assert.deepEqual(fixed, { mode: 'fixed', fixedId: 'cardigan-navy' });
  assert.equal(wardrobe.currentOutfit(fixed, mon).id, 'cardigan-navy');
});

test('wear 非法 id 不改变状态', () => {
  const s = { mode: 'fixed', fixedId: 'shirt-ivory' };
  assert.deepEqual(wardrobe.wear(s, 'nope'), s);
  assert.deepEqual(wardrobe.wear(s, ''), s);
});

test('resumeWeekly 回到按星期换装', () => {
  const s = wardrobe.resumeWeekly({ mode: 'fixed', fixedId: 'trench-dove' });
  assert.equal(s.mode, 'weekly');
});

test('normalizeState 容错', () => {
  assert.deepEqual(wardrobe.normalizeState(null), { mode: 'weekly', fixedId: null });
  assert.deepEqual(wardrobe.normalizeState({ mode: 'fixed', fixedId: 'ghost' }), { mode: 'weekly', fixedId: null });
  assert.deepEqual(wardrobe.normalizeState({ mode: 'weird', fixedId: 'shirt-ivory' }), { mode: 'weekly', fixedId: 'shirt-ivory' });
  assert.deepEqual(wardrobe.normalizeState({ mode: 'fixed', fixedId: 'trench-dove' }), { mode: 'fixed', fixedId: 'trench-dove' });
});

test('viewState 给出当前/今日与七套元数据', () => {
  const mon = new Date(2026, 11, 28);
  const v = wardrobe.viewState({ mode: 'fixed', fixedId: 'sweatshirt-mist' }, mon);
  assert.equal(v.mode, 'fixed');
  assert.equal(v.currentId, 'sweatshirt-mist');
  assert.equal(v.todayId, 'trench-cream');
  assert.equal(v.outfits.length, 7);
  assert.equal(v.outfits[0].dayName, '周一');
  assert.equal(v.outfits[6].dayName, '周日');
});

test('dayKey 用本地日期', () => {
  assert.equal(wardrobe.dayKey(new Date(2026, 11, 28, 23, 59)), '2026-12-28');
});

test('lines.lineFresh 避免连续重复', () => {
  const meta = {};
  const random = () => 0;
  const a = lines.lineFresh('wear', {}, { meta, random });
  const b = lines.lineFresh('wear', {}, { meta, random });
  assert.ok(a && b);
  assert.notEqual(a, b);
});
