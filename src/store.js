'use strict';

const fs = require('fs');
const path = require('path');

function stateFile(userDataDir) {
  return path.join(userDataDir, 'buddy-state.json');
}

function loadState(userDataDir) {
  const file = stateFile(userDataDir);
  let parsed = null;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    parsed = null;
  }
  const data = parsed && typeof parsed === 'object' ? parsed : {};
  return {
    config: data.config && typeof data.config === 'object' ? data.config : {},
    engine: data.engine && typeof data.engine === 'object' ? data.engine : {},
    ui: data.ui && typeof data.ui === 'object' ? data.ui : {},
    meta: data.meta && typeof data.meta === 'object' ? data.meta : {},
  };
}

function trimStats(stats, now = Date.now()) {
  if (!stats || !stats.daily || typeof stats.daily !== 'object') return { daily: {} };
  const keys = Object.keys(stats.daily).sort();
  const cutoff = new Date(now - 90 * 86400000);
  const cutoffKey = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
  const daily = {};
  for (const key of keys) {
    if (key >= cutoffKey) daily[key] = stats.daily[key];
  }
  return { daily };
}

function saveState(userDataDir, snapshot) {
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    const file = stateFile(userDataDir);
    const temp = `${file}.tmp`;
    const payload = {
      version: 1,
      savedAt: Date.now(),
      config: snapshot.config,
      engine: {
        ...snapshot.engine,
        stats: trimStats(snapshot.engine && snapshot.engine.stats),
      },
      ui: snapshot.ui || {},
      meta: snapshot.meta && typeof snapshot.meta === 'object' ? snapshot.meta : {},
    };
    fs.writeFileSync(temp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(temp, file);
    return true;
  } catch (error) {
    console.error('[store] save failed:', error.message);
    return false;
  }
}

module.exports = { loadState, saveState, trimStats };
