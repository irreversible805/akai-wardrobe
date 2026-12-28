'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { drawFresh, ensureRotation, sanitizeBag, shuffle } = require('../src/rotation');
const { POOLS, lineFresh, line } = require('../src/lines');

test('rotation: a bag is exhausted before anything repeats', () => {
  const meta = {};
  const draws = [];
  for (let i = 0; i < 5; i += 1) draws.push(drawFresh(meta, 'pool', 5, () => 0.3));
  assert.deepEqual([...draws].sort((a, b) => a - b), [0, 1, 2, 3, 4]);
  assert.equal(meta.rotation.pool.bag.length, 0);
  assert.equal(meta.rotation.pool.last, draws[4]);
});

test('rotation: refill never starts with the previous draw, even across cycles', () => {
  const meta = {};
  let previous = -1;
  const seen = [];
  for (let i = 0; i < 60; i += 1) {
    const index = drawFresh(meta, 'pool', 6, Math.random);
    assert.ok(index >= 0 && index < 6);
    assert.notEqual(index, previous, `draw ${i} repeated immediately`);
    previous = index;
    seen.push(index);
  }
  assert.equal(new Set(seen).size, 6);
  const nextCycle = [];
  const freshMeta = {};
  for (let i = 0; i < 6; i += 1) nextCycle.push(drawFresh(freshMeta, 'p', 6, () => 0));
  const firstOfNewCycle = drawFresh(freshMeta, 'p', 6, () => 0);
  assert.notEqual(firstOfNewCycle, nextCycle[5], 'new cycle should exclude the last item');
  assert.equal(freshMeta.rotation.p.bag.length, 4);
});

test('rotation: state survives a JSON round-trip (restart) and keeps the bag', () => {
  const meta = { rotation: {} };
  drawFresh(meta, 'pool', 4, () => 0.2);
  drawFresh(meta, 'pool', 4, () => 0.2);
  const restored = JSON.parse(JSON.stringify(meta));
  const before = restored.rotation.pool.bag.length;
  drawFresh(restored, 'pool', 4, () => 0.2);
  assert.equal(restored.rotation.pool.bag.length, before - 1);
});

test('rotation: changing pool sizes and corrupt state stay safe', () => {
  const meta = { rotation: { pool: { bag: [9, 3, 3, -1, 'x', 100], last: 42 } } };
  const index = drawFresh(meta, 'pool', 4, () => 0.1);
  assert.ok(index >= 0 && index < 4);
  assert.deepEqual(sanitizeBag([2, 2, 3, 7, -2], 4), [2, 3]);
  assert.equal(drawFresh(meta, 'empty', 0), -1);
  assert.equal(drawFresh({ rotation: {} }, 'single', 1), 0);
  assert.equal(drawFresh(null, 'pool', 5, () => 0.99), 4);
  const fresh = {};
  assert.ok(ensureRotation(fresh) === fresh.rotation);
  assert.equal(ensureRotation(null), null);
});

test('rotation: shuffle returns a new permutation', () => {
  const source = [1, 2, 3, 4, 5];
  const result = shuffle(source, () => 0.5);
  assert.deepEqual([...result].sort((a, b) => a - b), [1, 2, 3, 4, 5]);
  assert.deepEqual(source, [1, 2, 3, 4, 5]);
  assert.notEqual(result, source);
});

test('lineFresh: walks the whole pool before repeating and respects avoid', () => {
  const meta = { rotation: {} };
  const size = POOLS.idleAmbient.length;
  const drawn = [];
  for (let i = 0; i < size; i += 1) drawn.push(lineFresh('idleAmbient', { name: '小周' }, { meta }));
  assert.equal(new Set(drawn).size, size);
  const next = lineFresh('idleAmbient', { name: '小周' }, { meta });
  assert.notEqual(next, drawn[size - 1]);

  const first = lineFresh('idleAmbient', { name: '小周' }, { meta: { rotation: {} }, random: () => 0 });
  const second = lineFresh('idleAmbient', { name: '小周' }, { meta: { rotation: {} }, random: () => 0, avoid: first });
  assert.notEqual(second, first);
});

test('lineFresh: falls back to plain line() without meta or unknown pools', () => {
  assert.equal(lineFresh('focusStart', { task: '精读论文', m: 25 }, { random: () => 0 }), line('focusStart', { task: '精读论文', m: 25 }, { random: () => 0 }));
  assert.equal(lineFresh('doesNotExist', {}, { meta: {} }), '');
});
