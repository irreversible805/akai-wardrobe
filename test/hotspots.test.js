'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HAND_ZONES, hitHand } = require('../src/renderer/hotspots');

const MOODS = [
  'idle', 'cheer', 'stern', 'plead', 'celebrate', 'rest', 'read', 'think', 'meditate', 'wipe', 'tell', 'walk', 'walkAway',
  'deskRead', 'eyeMassage', 'stretch', 'wash', 'drink', 'drinkWater', 'drinkTea', 'drinkCocoa',
  'eatBowl', 'eatWonton', 'eatPorridge', 'eatRice', 'eatBaozi', 'eatSandwich', 'eatOnigiri', 'eatRoujiamo',
  'eatOsmanthus', 'eatTanghulu', 'eatWalnut', 'eatOrange', 'sleep',
];

test('hotspots: every pet mood has at least one hand zone inside the pet box', () => {
  for (const mood of MOODS) {
    const zones = HAND_ZONES[mood];
    assert.ok(Array.isArray(zones) && zones.length >= 1, `${mood} needs a hand zone`);
    for (const [x1, y1, x2, y2] of zones) {
      assert.ok(x1 >= 0 && y1 >= 0 && x2 <= 1 && y2 <= 1, `${mood} zone inside the box`);
      assert.ok(x2 > x1 && y2 > y1, `${mood} zone non-empty`);
    }
  }
});

test('hotspots: hitHand matches inside the hand rectangles and nowhere else', () => {
  for (const [mood, zones] of Object.entries(HAND_ZONES)) {
    for (const [x1, y1, x2, y2] of zones) {
      assert.equal(hitHand(mood, (x1 + x2) / 2, (y1 + y2) / 2), true, `${mood} center`);
      assert.equal(hitHand(mood, x1 + 0.01, y1 + 0.01), true, `${mood} top-left corner`);
      assert.equal(hitHand(mood, x2 - 0.01, y2 - 0.01), true, `${mood} bottom-right corner`);
    }
  }
  assert.equal(hitHand('idle', 0.5, 0.95), false, 'feet are not the hand');
  assert.equal(hitHand('idle', 0.01, 0.01), false);
  assert.equal(hitHand('unknown', 0.35, 0.4), false);
  assert.equal(hitHand('idle', NaN, 0.4), false);
  assert.equal(hitHand('idle', 1.2, 0.4), false);
});
