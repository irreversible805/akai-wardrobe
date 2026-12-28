'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { loadState, saveState } = require('../src/store');

test('store: rotation and told history survive save/load', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qoder-buddy-store-'));
  try {
    const meta = {
      rotation: { idleAmbient: { bag: [4, 2, 1], last: 7 } },
      told: { 'qian-xuesen': 1766000000000, 'yuan-longping': 1766000100000 },
      lastBioId: 'yuan-longping',
    };
    const ok = saveState(dir, {
      config: { callName: '小周' },
      engine: { phase: 'idle', stats: { daily: {} } },
      ui: { lastTask: '' },
      meta,
    });
    assert.equal(ok, true);
    const restored = loadState(dir);
    assert.deepEqual(restored.meta, meta);
    assert.equal(restored.config.callName, '小周');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store: old state files without meta still load cleanly', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qoder-buddy-store-'));
  try {
    fs.writeFileSync(path.join(dir, 'buddy-state.json'), JSON.stringify({ version: 1, config: {}, engine: {}, ui: {} }), 'utf8');
    const restored = loadState(dir);
    assert.deepEqual(restored.meta, {});
    assert.deepEqual(loadState(path.join(dir, 'missing')).meta, {});
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
