'use strict';

// 专注时稳坐书桌读书（deskRead），每隔 10–15 分钟捏一次睛明穴（eyeMassage）；
// 休息时先伸懒腰、喝杯水（由 main 的休息开场编排），之后在 rest / meditate 间轮换；
// 待机时保留原来的走动池。
const ACTIVITY_META = {
  idle: { ambientKey: 'idleAmbient', clickKey: 'clickIdle' },
  read: { ambientKey: 'readAmbient', clickKey: 'clickRead' },
  think: { ambientKey: 'thinkAmbient', clickKey: 'clickThink' },
  meditate: { ambientKey: 'meditateAmbient', clickKey: 'clickMeditate' },
  wipe: { ambientKey: 'wipeAmbient', clickKey: 'clickWipe' },
  tell: { ambientKey: 'tellAmbient', clickKey: 'clickBio' },
  deskRead: { ambientKey: 'deskReadAmbient', clickKey: 'clickDeskRead' },
  eyeMassage: { ambientKey: 'eyeMassageAmbient', clickKey: 'clickEyeMassage' },
};

const IDLE_ACTIVITY_POOL = ['idle', 'read', 'think', 'read', 'meditate', 'wipe', 'think', 'read'];
const BREAK_ACTIVITY_POOL = ['rest', 'meditate'];
const FOCUS_ACTIVITY = 'deskRead';
const EYE_MASSAGE_ACTIVITY = 'eyeMassage';
const EYE_MASSAGE_MIN_MS = 10 * 60000;
const EYE_MASSAGE_MAX_MS = 15 * 60000;
const EYE_MASSAGE_DURATION_MS = 9000;
const BREAK_STRETCH_MS = 3600;
const BREAK_DRINK_MS = 5200;

function poolForPhase(phase) {
  if (phase === 'break') return BREAK_ACTIVITY_POOL;
  if (phase === 'idle') return IDLE_ACTIVITY_POOL;
  return [];
}

function chooseNextActivity(phase, current, random = Math.random) {
  if (phase === 'focusing') return FOCUS_ACTIVITY;
  const pool = poolForPhase(phase);
  if (!pool.length) return null;
  const options = pool.filter((item) => item !== current);
  if (!options.length) return pool[0];
  return options[Math.min(options.length - 1, Math.floor(random() * options.length))];
}

function nextActivityDelay(phase, random = Math.random) {
  if (phase === 'break') return Math.round(45000 + random() * 30000);
  if (phase === 'idle') return Math.round(65000 + random() * 55000);
  return 0;
}

function nextEyeMassageDelay(random = Math.random) {
  return Math.round(EYE_MASSAGE_MIN_MS + random() * (EYE_MASSAGE_MAX_MS - EYE_MASSAGE_MIN_MS));
}

function activityMood(phase, activity) {
  if (phase === 'done') return 'celebrate';
  if (phase === 'break') return activity === 'meditate' ? 'meditate' : 'rest';
  if (phase === 'paused') return activity === FOCUS_ACTIVITY || activity === EYE_MASSAGE_ACTIVITY ? FOCUS_ACTIVITY : 'idle';
  if (phase === 'focusing') return activity === EYE_MASSAGE_ACTIVITY ? EYE_MASSAGE_ACTIVITY : FOCUS_ACTIVITY;
  return ACTIVITY_META[activity] ? activity : 'idle';
}

module.exports = {
  ACTIVITY_META,
  IDLE_ACTIVITY_POOL,
  BREAK_ACTIVITY_POOL,
  FOCUS_ACTIVITY,
  EYE_MASSAGE_ACTIVITY,
  EYE_MASSAGE_DURATION_MS,
  BREAK_STRETCH_MS,
  BREAK_DRINK_MS,
  poolForPhase,
  chooseNextActivity,
  nextActivityDelay,
  nextEyeMassageDelay,
  activityMood,
};
