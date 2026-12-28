'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  READ_MS_PER_CHAR,
  POLICY,
  textLength,
  readMs,
  speechMs,
  ignoresLimits,
  silentInFocus,
  ambientGapMs,
} = require('../src/speech');

test('speech: reads at 0.2 seconds per character', () => {
  assert.equal(READ_MS_PER_CHAR, 200);
  assert.equal(textLength('  好  '), 1);
  assert.equal(textLength('ab cd'), 5);
  assert.equal(textLength(''), 0);
  assert.equal(textLength(null), 0);
  assert.equal(readMs('好'.repeat(10)), 2000);
  assert.equal(readMs('好'.repeat(10), { min: 500 }), 2000);
  assert.equal(readMs('好', { min: 500 }), 500);
  assert.equal(readMs('好', { min: 100 }), 300, 'floor of 300ms for tiny floors');
  assert.equal(readMs('好'.repeat(80), { min: 500, max: 6000 }), 6000);
});

test('speech: each category has its own duration policy', () => {
  assert.deepEqual(POLICY.bio, { minMs: 700, maxMs: 0 });
  assert.equal(POLICY.interactive.minMs, 2000);
  assert.ok(POLICY.interactive.maxMs > 0);
  assert.ok(POLICY.event.minMs >= POLICY.ambient.minMs);
  assert.ok(POLICY.event.maxMs >= POLICY.interactive.maxMs);

  assert.equal(speechMs('好'), 2200, 'ambient falls back to the policy floor');
  assert.equal(speechMs('好'.repeat(20), 'ambient'), 4000);
  assert.equal(speechMs('好'.repeat(70), 'ambient'), 12000);
  assert.equal(speechMs('好'.repeat(46), 'bio'), 9200);
  assert.equal(speechMs('好', 'bio'), 700);
  assert.equal(speechMs('好'.repeat(5), 'interactive'), 2000);
  assert.equal(speechMs('好'.repeat(20), 'interactive'), 4000);
  assert.equal(speechMs('好'.repeat(80), 'interactive'), 12000);
  assert.equal(speechMs('好'.repeat(5), 'event'), 2500);
  assert.equal(speechMs('好'.repeat(30), 'event'), 6000);
  assert.equal(speechMs('好'.repeat(90), 'event'), 14000);
  assert.equal(speechMs('好'.repeat(5), 'motion'), 2000);
  assert.equal(speechMs('好'.repeat(60), 'motion'), 8000);
  assert.equal(speechMs('好'.repeat(20), 'unknown'), 4000, 'unknown categories behave like ambient');
});

test('speech: human interactions and events bypass quiet gating, motion goes silent in focus', () => {
  assert.equal(ignoresLimits('interactive'), true);
  assert.equal(ignoresLimits('event'), true);
  for (const category of ['bio', 'motion', 'ambient', 'unknown']) {
    assert.equal(ignoresLimits(category), false, `${category} should respect pacing`);
  }
  assert.equal(silentInFocus('motion'), true);
  for (const category of ['interactive', 'event', 'bio', 'ambient']) {
    assert.equal(silentInFocus(category), false, `${category} is not muted in focus`);
  }
});

test('speech: ambient silence stretches to 5-6 minutes in focus, 70-120s idle, 45-75s break', () => {
  assert.equal(ambientGapMs('focusing', () => 0), 300000);
  assert.equal(ambientGapMs('focusing', () => 0.999999), 360000);
  assert.equal(ambientGapMs('focusing', () => 0.5), 330000);
  assert.ok(ambientGapMs('focusing', () => 0.5) >= 300000);
  assert.equal(ambientGapMs('idle', () => 0), 70000);
  assert.equal(ambientGapMs('idle', () => 0.999999), 120000);
  assert.equal(ambientGapMs('break', () => 0), 45000);
  assert.equal(ambientGapMs('break', () => 0.999999), 75000);
  assert.equal(ambientGapMs('focusing', () => 1.5), 360000, 'random values are clamped');
  assert.equal(ambientGapMs('focusing', () => -1), 300000);
  assert.equal(ambientGapMs('focusing', () => Number.NaN), 300000);
  assert.equal(ambientGapMs('paused', () => 0), 0);
  assert.equal(ambientGapMs('done', () => 0), 0);
});
