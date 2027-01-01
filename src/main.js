'use strict';

const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const { sanitizeConfig, FocusEngine, DistractionGuard, MODES } = require('./logic');
const { loadState, saveState } = require('./store');
const { WindowMonitor } = require('./monitor');
const { line, lineFresh, POOLS } = require('./lines');
const {
  ACTIVITY_META,
  chooseNextActivity,
  nextActivityDelay,
  activityMood,
  nextEyeMassageDelay,
  EYE_MASSAGE_DURATION_MS,
  BREAK_STRETCH_MS,
  BREAK_DRINK_MS,
} = require('./activity');
const {
  FOOD_MENU,
  normalizeBuddy,
  buddyStatus,
  tickBuddy,
  applyFood,
  foodById,
  pickSelfOrder,
  mealPeriodFor,
  statusText,
} = require('./rhythm');
const { SCIENTISTS } = require('./scientists');
const { FIGURES } = require('./figures');
const { splitBioChunks, chunkDurationMs, pickNextScientist, markBioTold, findBio } = require('./bios');
const { speechMs, ambientGapMs, silentInFocus } = require('./speech');
const { PhoneBridge, makeToken, isValidToken, lanHosts, DEFAULT_PAIR_PORT } = require('./phone-bridge');
const wardrobe = require('./wardrobe');

// 139 位人物：85 位中国科学家 + 32 位外国科学家 + 22 位中国历史名人，全部附带离线励志小传。
const BIO_ROSTER = [...SCIENTISTS, ...FIGURES];
const {
  pickRoamTarget,
  nextRoamDelay,
  clampWindowToDisplays,
  petFootprint,
  largestWindowRatio,
  scaleForDestination,
  farScaleForCoverage,
  pickFarPerch,
  guideTargetFromPoint,
  pickStrollTarget,
  nextStrollDelay,
  FAR_DEFAULTS,
} = require('./placement');

const WIN_W = 430;
const WIN_H = 720;
const PANEL_W = 780;
const PANEL_H = 476;
const TICK_MS = 500;
const BIG_WINDOW_RATIO = FAR_DEFAULTS.coverageRatio;
const WALK_SPEED = 480;
const WASH_MS = 6500;
const DRINK_MS = 5200;
const BOWL_MS = 8200;
const SNACK_MS = 6200;
const MEAL_AFTER_MS = 1600;
const SELF_ORDER_CUE_MS = 4800;

function argValue(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(1).find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : null;
}

const demoArg = argValue('demo');
const rawArgs = process.argv.slice(1);
const shotIdx = rawArgs.indexOf('--shot');
const shotDir = shotIdx >= 0
  ? path.resolve(rawArgs[shotIdx + 1] && !rawArgs[shotIdx + 1].startsWith('--') ? rawArgs[shotIdx + 1] : path.join(__dirname, '..', 'shots'))
  : null;
const isDemo = Boolean(demoArg) || process.argv.includes('--demo') || Boolean(shotDir);
const demoName = demoArg && demoArg !== '1' ? demoArg : (isDemo ? 'idle' : null);
const exitAfterMs = Number(argValue('exit-after') || 0);

if (isDemo) {
  // Keep visual test runs away from the real profile so demo focus time never pollutes stats.
  const demoDir = path.join(os.tmpdir(), shotDir ? 'akai-wardrobe-shot' : 'qoder-buddy-demo');
  try { fs.rmSync(demoDir, { recursive: true, force: true }); } catch { /* ignore */ }
  fs.mkdirSync(demoDir, { recursive: true });
  app.setPath('userData', demoDir);
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.setAppUserModelId('com.qoder.buddy');

let userDataDir = '';
let persisted = { config: {}, engine: {}, ui: {}, meta: {} };
let config = sanitizeConfig({});
let engine = null;
let guard = new DistractionGuard();
let uiState = { windowBounds: null, lastTask: '', buddy: null, wardrobe: null };

let mainWindow = null;
let tray = null;
let monitor = null;
let lastWindow = { hwnd: '', pid: 0, process: '', title: '' };
let monitorConnected = false;

let bubble = { mood: 'idle', text: '', updatedAt: 0, until: 0, kind: 'ambient', phase: 'idle' };
let nextAmbientAt = 0;
let currentActivity = 'idle';
let nextActivityAt = 0;
let nextRoamAt = 0;
let nextStrollAt = 0;
let bigCheckAt = 0;
let roamInProgress = false;
let roamTimer = null;
let dragState = null;
let overlayOpen = false;
let lastUserMoveAt = 0;
let petMotion = { walking: false, facing: 'right', scale: 1, far: false, back: false };

let guideWindows = [];
let guideTimer = null;
let guideBlurArmed = false;

let shieldOpen = false;
let shieldInfo = null;
let shieldWindows = [];
let closingShield = false;

let ignoreMouse = true;
let saveTimer = null;
let appQuitting = false;
let trayBuiltAt = 0;
let tickCount = 0;
let animations = [];
let demoStarted = false;
let demoExitTimer = null;

let meta = { rotation: {}, told: {}, lastBioId: '' };
let cachedBios = {};
let nextBioAt = 0;
let bioState = null;
let bioToken = 0;
let nextCheerAspire = true;

let buddy = null;
let buddyState = null;
let rhythmOverride = null;
let flow = null;
let nextEyeMassageAt = 0;
let nextSelfOrderAt = 0;

let phoneBridge = null;
let phoneHostsCache = { at: 0, hosts: [] };
let lastPhoneBubbleAt = 0;
let lastPhoneAdminBubbleAt = 0;

let wardrobeState = wardrobe.normalizeState(null);
let panelWin = null;
let lastDayKey = '';

const helperPath = path
  .join(__dirname, 'native', 'focus-helper.exe')
  .replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`);
const preloadPath = path.join(__dirname, 'preload.js');
const rendererDir = path.join(__dirname, 'renderer');
const iconPath = path.join(rendererDir, 'assets', 'icon.png');
const trayIconPath = path.join(rendererDir, 'assets', 'tray.png');

function loadAnimationsManifest() {
  try {
    const file = path.join(rendererDir, 'assets', 'animations', 'manifest.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    animations = Array.isArray(data.clips) ? data.clips.filter((item) => typeof item === 'string') : [];
  } catch {
    animations = [];
  }
}

function loadBioCache() {
  const merged = {};
  for (const name of ['scientist-bios.json', 'scientist-stories.json', 'figure-bios.json']) {
    try {
      const file = path.join(__dirname, 'data', name);
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (data && data.bios && typeof data.bios === 'object') Object.assign(merged, data.bios);
    } catch {
      // A missing or broken data file should never stop the app from starting.
    }
  }
  return merged;
}

function normalizeMeta(input) {
  const raw = input && typeof input === 'object' ? input : {};
  return {
    rotation: raw.rotation && typeof raw.rotation === 'object' ? raw.rotation : {},
    told: raw.told && typeof raw.told === 'object' ? raw.told : {},
    lastBioId: typeof raw.lastBioId === 'string' ? raw.lastBioId : '',
  };
}

function vars(extra = {}) {
  return { name: config.callName || '你', ...extra };
}

function setBubble(mood, text, stickyMs = 0, kind = 'sticky') {
  const now = Date.now();
  bubble = {
    mood,
    text,
    updatedAt: now,
    until: stickyMs > 0 ? now + stickyMs : 0,
    kind,
    phase: engine.phase,
  };
}

function flashBubble(mood, text, stickyMs) {
  setBubble(mood, text, stickyMs, 'sticky');
}

function scheduleNextActivity(now, phase = engine.phase) {
  const delay = nextActivityDelay(phase);
  nextActivityAt = delay ? now + delay : 0;
}

function scheduleNextAmbient(now, phase = engine.phase) {
  const gap = ambientGapMs(phase);
  nextAmbientAt = gap ? now + gap : 0;
}

function hideBubble(now = Date.now()) {
  bubble = {
    mood: moodNow(),
    text: '',
    updatedAt: now,
    until: 0,
    kind: 'hidden',
    phase: engine.phase,
  };
}

function setActivity(activity) {
  if (!ACTIVITY_META[activity]) return;
  currentActivity = activity;
}

function pickAmbientSpeech(now, avoid) {
  const phase = engine.phase;
  const fresh = (key, extra) => lineFresh(key, vars(extra), { avoid, meta });
  if (phase === 'break') {
    const key = currentActivity === 'meditate' ? 'breakMeditate' : 'breakAmbient';
    return { mood: activityMood(phase, currentActivity), text: fresh(key) };
  }
  if (phase === 'focusing') {
    const remaining = engine.remainingMs(now);
    const minsLeft = Math.max(1, Math.ceil(remaining / 60000));
    const mood = activityMood(phase, currentActivity);
    if (remaining <= 5 * 60000) return { mood, text: fresh('focusLast5', { left: minsLeft }) };
    if (nextCheerAspire) {
      nextCheerAspire = false;
      return { mood, text: fresh('focusAspire') };
    }
    nextCheerAspire = true;
    return { mood, text: fresh('focusMid') };
  }
  if (phase === 'idle' && buddyState && buddyState.tired && Math.random() < 0.6) {
    const tiredText = fresh('tiredAmbient');
    if (tiredText) return { mood: moodNow(), text: tiredText };
  }
  const activityMeta = ACTIVITY_META[currentActivity] || ACTIVITY_META.idle;
  return { mood: activityMood(phase, currentActivity), text: fresh(activityMeta.ambientKey) };
}

function speakAmbientNow(now, { holdMs = 0 } = {}) {
  if (!['idle', 'break', 'focusing'].includes(engine.phase)) return false;
  if (bioState || flow || isSleepingNow()) return false;
  const { mood, text } = pickAmbientSpeech(now, holdMs ? '' : bubble.text);
  if (!text) return false;
  flashBubble(mood, text, holdMs > 0 ? holdMs : speechMs(text, 'ambient'));
  return true;
}

function maybeSpeakAmbient(now) {
  if (!nextAmbientAt || now < nextAmbientAt) return;
  const phase = engine.phase;
  if (!['idle', 'break', 'focusing'].includes(phase)) {
    nextAmbientAt = 0;
    return;
  }
  if (shieldOpen || overlayOpen || dragState || roamInProgress || guideWindows.length) return;
  if (bioState || flow || isSleepingNow()) return;
  if (bubble.text && bubble.until > now) return;
  if (speakAmbientNow(now)) scheduleNextAmbient(now, phase);
}

function refreshBubble(now) {
  if (!bubble.text) return false;
  if (bubble.until > now) return false;
  hideBubble(now);
  return true;
}

function maybeRotateActivity(now) {
  if (shieldOpen || guideWindows.length || flow || isSleepingNow() || !nextActivityAt || now < nextActivityAt) return;
  const phase = engine.phase;
  if (!['idle', 'focusing', 'break'].includes(phase)) {
    nextActivityAt = 0;
    return;
  }
  if (bioState && (phase === 'idle' || phase === 'break')) return;
  const next = chooseNextActivity(phase, currentActivity);
  if (!next) {
    nextActivityAt = 0;
    return;
  }
  // 姿势轮换只做动作，不出声；说话由 maybeSpeakAmbient 按类别限流。
  currentActivity = next;
  scheduleNextActivity(now);
  broadcastState(false);
}

function scheduleNextRoam(now, phase = engine.phase) {
  const delay = config.roamEnabled ? nextRoamDelay(phase) : 0;
  nextRoamAt = delay ? now + delay : 0;
  const strollDelay = config.roamEnabled ? nextStrollDelay(phase) : 0;
  nextStrollAt = strollDelay ? now + strollDelay : 0;
  bigCheckAt = 0;
}

function currentBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const b = mainWindow.getBounds();
  return { x: b.x, y: b.y, width: WIN_W, height: WIN_H };
}

// setPosition() grows the window a little on every call at 125% Windows scaling
// (Electron 45), so programmatic moves always go through setBounds with a fixed size.
function moveWindowTo(x, y) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setBounds({ x: Math.round(x), y: Math.round(y), width: WIN_W, height: WIN_H });
}

function stopRoamAnimation() {
  if (roamTimer) {
    clearInterval(roamTimer);
    roamTimer = null;
  }
  petMotion.walking = false;
  petMotion.back = false;
  if (!roamInProgress) return;
  roamInProgress = false;
  const bounds = currentBounds();
  if (bounds) {
    uiState.windowBounds = bounds;
    scheduleSave();
  }
}

function visibleWindowRects() {
  if (isDemo || !monitor) return [];
  const raw = monitor.listWindows();
  if (!raw.length) return [];
  const displays = screen.getAllDisplays();
  const scales = [...new Set(displays.map((display) => Number(display.scaleFactor) || 1))];
  const primaryScale = Number(screen.getPrimaryDisplay().scaleFactor) || 1;
  const mapRect = (win, scale) => ({
    x: Number(win.x) / scale,
    y: Number(win.y) / scale,
    width: Number(win.w) / scale,
    height: Number(win.h) / scale,
  });
  const own = new Set(['qoderbuddy', 'electron']);
  const result = [];
  for (const win of raw) {
    if (!win || own.has(String(win.process || '').toLowerCase())) continue;
    if (![win.x, win.y, win.w, win.h].every((value) => Number.isFinite(Number(value))) || Number(win.w) <= 0 || Number(win.h) <= 0) continue;
    let rect;
    if (scales.length === 1) {
      rect = mapRect(win, scales[0]);
    } else {
      let best = null;
      for (const display of displays) {
        const candidate = mapRect(win, Number(display.scaleFactor) || 1);
        const overlapX = Math.max(0, Math.min(candidate.x + candidate.width, display.bounds.x + display.bounds.width) - Math.max(candidate.x, display.bounds.x));
        const overlapY = Math.max(0, Math.min(candidate.y + candidate.height, display.bounds.y + display.bounds.height) - Math.max(candidate.y, display.bounds.y));
        const overlap = overlapX * overlapY;
        if (!best || overlap > best.overlap) best = { rect: candidate, overlap };
      }
      rect = best ? best.rect : mapRect(win, primaryScale);
    }
    result.push(rect);
  }
  return result;
}

function announceMotion(kind, options = {}) {
  if (!kind) return;
  const now = Date.now();
  const manual = Boolean(options.manual);
  if (manual) {
    if (bioState) return;
  } else if (bubble.until > now) {
    return;
  }
  // 专注时自动走动只做动作不出声；人为让走的（托盘、引导）照常说话。
  if (!manual && engine.phase === 'focusing' && silentInFocus('motion')) return;
  const text = lineFresh(kind, vars(), { avoid: bubble.text, meta });
  if (!text) return;
  const mood = activityMood(engine.phase, currentActivity);
  flashBubble(mood, text, speechMs(text, manual ? 'interactive' : 'motion'));
  if (!manual && ['idle', 'break'].includes(engine.phase)) scheduleNextAmbient(now, engine.phase);
}

function animateWindowTo(target, options = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const {
    duration = 1200,
    endScale = petMotion.scale,
    far = petMotion.far,
    walk = true,
    back = false,
    holdAuto = false,
    announce = 'roam',
    manual = false,
  } = options;
  stopRoamAnimation();
  const start = currentBounds();
  if (!start) return false;
  const tx = Math.round(Number(target && target.x));
  const ty = Math.round(Number(target && target.y));
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return false;
  const rawScale = Number(endScale);
  const scale = Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1;
  const farFlag = Boolean(far);
  const backFlag = Boolean(back) && Boolean(walk);
  const dx = tx - start.x;
  const dy = ty - start.y;
  const facing = dx < 0 ? 'left' : dx > 0 ? 'right' : petMotion.facing;

  const settleAuto = () => {
    if (!holdAuto) {
      lastUserMoveAt = 0;
      return;
    }
    // A guided destination counts as the user's own placement: keep auto roam from undoing it right away.
    lastUserMoveAt = Date.now();
    nextRoamAt = config.roamEnabled ? lastUserMoveAt + nextRoamDelay(engine.phase) : 0;
    nextStrollAt = config.roamEnabled ? lastUserMoveAt + nextStrollDelay(engine.phase) : 0;
    bigCheckAt = 0;
  };

  const finish = () => {
    petMotion = { walking: false, facing, scale, far: farFlag, back: false };
    uiState.windowBounds = { x: tx, y: ty, width: WIN_W, height: WIN_H };
    settleAuto();
    scheduleSave();
    announceMotion(announce, { manual });
    broadcastState(false);
  };

  if (!dx && !dy) {
    petMotion = { walking: false, facing, scale, far: farFlag, back: false };
    settleAuto();
    announceMotion(announce, { manual });
    broadcastState(false);
    return true;
  }
  if (duration <= 0) {
    moveWindowTo(tx, ty);
    finish();
    return true;
  }

  roamInProgress = true;
  petMotion = { walking: Boolean(walk), facing, scale, far: farFlag, back: backFlag };
  broadcastState(false);
  const startedAt = Date.now();
  roamTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !roamInProgress) {
      if (roamTimer) clearInterval(roamTimer);
      roamTimer = null;
      if (roamInProgress) {
        roamInProgress = false;
        petMotion.walking = false;
      }
      return;
    }
    const t = Math.min(1, (Date.now() - startedAt) / duration);
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    moveWindowTo(start.x + dx * eased, start.y + dy * eased);
    if (t >= 1) {
      clearInterval(roamTimer);
      roamTimer = null;
      roamInProgress = false;
      finish();
    }
  }, 16);
  return true;
}

function strollDuration(distance) {
  const d = Math.max(0, Number(distance) || 0);
  return Math.round(Math.min(3600, Math.max(1500, (d / WALK_SPEED) * 1000)));
}

function findRoamTarget(minMove = 180) {
  const bounds = currentBounds();
  if (!bounds) return null;
  const display = screen.getDisplayMatching(bounds);
  const area = display.workArea;
  const windows = visibleWindowRects();
  const current = { x: bounds.x, y: bounds.y };
  const density = largestWindowRatio(area, windows);
  const farScale = farScaleForCoverage(density);
  if (density >= BIG_WINDOW_RATIO) {
    const perch = pickFarPerch({ area, width: WIN_W, height: WIN_H, windows, current, scale: farScale });
    return perch ? { ...perch, far: true } : null;
  }
  const target = pickRoamTarget({
    current,
    width: WIN_W,
    height: WIN_H,
    area,
    windows,
    minMove,
    footprint: petFootprint(1),
  });
  if (target) {
    return { ...target, scale: scaleForDestination(target.distance, { far: false }), far: false };
  }
  const perch = pickFarPerch({ area, width: WIN_W, height: WIN_H, windows, current, scale: farScale });
  if (perch && perch.coverage <= 0.35) return { ...perch, far: true };
  return null;
}

function roamNow({ immediate = false, announce = true, manual = false } = {}) {
  if (!mainWindow || mainWindow.isDestroyed() || roamInProgress || dragState || shieldOpen || overlayOpen) return false;
  const target = findRoamTarget(180);
  if (!target) {
    if (announce && (manual || engine.phase !== 'focusing' || !silentInFocus('motion'))) {
      const now = Date.now();
      const text = lineFresh('roamNone', vars(), { avoid: bubble.text, meta });
      const mood = activityMood(engine.phase, currentActivity);
      flashBubble(mood, text, speechMs(text, manual ? 'interactive' : 'motion'));
      if (!manual) scheduleNextAmbient(now, engine.phase);
      broadcastState(true);
    }
    return false;
  }
  const kind = target.far ? 'far' : (petMotion.far ? 'returnNear' : 'roam');
  return animateWindowTo({ x: target.x, y: target.y }, {
    duration: immediate ? 0 : 1400,
    endScale: target.scale,
    far: target.far,
    walk: true,
    back: Boolean(target.far),
    announce: kind,
    manual,
  });
}

function goFarNow({ immediate = false, manual = false } = {}) {
  if (!mainWindow || mainWindow.isDestroyed() || roamInProgress || dragState || shieldOpen || overlayOpen) return false;
  const bounds = currentBounds();
  if (!bounds) return false;
  const display = screen.getDisplayMatching(bounds);
  const area = display.workArea;
  const windows = visibleWindowRects();
  const farScale = farScaleForCoverage(largestWindowRatio(area, windows));
  const perch = pickFarPerch({
    area,
    width: WIN_W,
    height: WIN_H,
    windows,
    current: { x: bounds.x, y: bounds.y },
    scale: farScale,
  });
  if (!perch) return false;
  return animateWindowTo({ x: perch.x, y: perch.y }, {
    duration: immediate ? 0 : 1500,
    endScale: farScale,
    far: true,
    walk: true,
    back: true,
    announce: 'far',
    manual,
  });
}

function strollNow({ immediate = false, duration = 0, manual = false } = {}) {
  if (!mainWindow || mainWindow.isDestroyed() || roamInProgress || dragState || shieldOpen || overlayOpen) return false;
  const bounds = currentBounds();
  if (!bounds) return false;
  const display = screen.getDisplayMatching(bounds);
  const target = pickStrollTarget({ current: { x: bounds.x, y: bounds.y }, width: WIN_W, height: WIN_H, area: display.workArea });
  if (!target) return false;
  const ms = immediate ? 0 : (duration > 0 ? duration : strollDuration(target.distance));
  return animateWindowTo({ x: target.x, y: target.y }, {
    duration: ms,
    endScale: 1,
    far: false,
    walk: true,
    announce: 'stroll',
    manual,
  });
}

function comeNearNow({ manual = false } = {}) {
  if (!mainWindow || mainWindow.isDestroyed() || roamInProgress || dragState || shieldOpen || overlayOpen) return false;
  const bounds = currentBounds();
  if (!bounds) return false;
  const display = screen.getDisplayMatching(bounds);
  const target = pickRoamTarget({
    current: { x: bounds.x, y: bounds.y },
    width: WIN_W,
    height: WIN_H,
    area: display.workArea,
    windows: visibleWindowRects(),
    minMove: 80,
    footprint: petFootprint(1),
  });
  const dest = target ? { x: target.x, y: target.y } : { x: bounds.x, y: bounds.y };
  return animateWindowTo(dest, {
    duration: 1100,
    endScale: 1,
    far: false,
    walk: Boolean(target),
    announce: 'returnNear',
    manual,
  });
}

function maybeAutoRoam(now) {
  if (!config.roamEnabled) return;
  if (flow || isSleepingNow()) return;
  if (roamInProgress || dragState || shieldOpen || overlayOpen || guideWindows.length) return;
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;
  if (!['idle', 'focusing', 'break'].includes(engine.phase)) {
    nextRoamAt = 0;
    bigCheckAt = 0;
    return;
  }
  const focusing = engine.phase === 'focusing';
  let due = Boolean(nextRoamAt) && now >= nextRoamAt;
  let bigDue = Boolean(bigCheckAt) && now >= bigCheckAt;
  if (focusing && due) {
    // 专注中不随便换位置：到点只查一次有没有满屏大窗，有才合上书起身走到角落的空书桌继续读
    nextRoamAt = now + 60000 + Math.random() * 60000;
    if (!bigCheckAt) bigCheckAt = now;
    bigDue = true;
    due = false;
  }
  if (!due && !bigDue) return;
  if (bubble.until > now) {
    // A big foreground window may still pull 阿楷 to the far perch mid-story; other moves wait for the line to finish.
    const bioPreempt = bigDue && Boolean(bioState) && bioState.phase === 'telling';
    if (!bioPreempt) {
      if (due) nextRoamAt = now + 15000;
      if (bigDue) bigCheckAt = now + 6000;
      return;
    }
  }
  if (lastUserMoveAt && now - lastUserMoveAt < 30000) {
    nextRoamAt = now + 30000;
    bigCheckAt = 0;
    return;
  }
  const bounds = currentBounds();
  if (!bounds) return;
  const display = screen.getDisplayMatching(bounds);
  const area = display.workArea;
  const windows = visibleWindowRects();
  const current = { x: bounds.x, y: bounds.y };
  const density = largestWindowRatio(area, windows);
  const isBig = density >= BIG_WINDOW_RATIO;
  bigCheckAt = 0;

  if (isBig) {
    const farScale = farScaleForCoverage(density);
    const perch = pickFarPerch({ area, width: WIN_W, height: WIN_H, windows, current, scale: farScale });
    if (petMotion.far && perch && Math.hypot(perch.x - bounds.x, perch.y - bounds.y) < 20) {
      // Same corner, but the screen got denser or looser: settle to the matching size in place.
      if (Math.abs(petMotion.scale - farScale) >= 0.02) {
        petMotion = { walking: false, facing: petMotion.facing, scale: farScale, far: true, back: false };
        broadcastState(false);
      }
      nextRoamAt = now + 45000 + Math.random() * 30000;
      return;
    }
    if (perch) {
      nextRoamAt = now + 60000 + Math.random() * 45000;
      // 专注中遇到满屏大窗：合上书起身离开书桌，走到角落那张空着的书桌前坐下接着读
      animateWindowTo({ x: perch.x, y: perch.y }, {
        duration: focusing ? 2600 : 1600,
        endScale: farScale,
        far: true,
        walk: true,
        back: true,
        announce: 'far',
      });
    } else {
      nextRoamAt = now + 60000;
    }
    return;
  }

  if (focusing) {
    if (bigDue && petMotion.far) {
      // 大窗关掉了：起身走回离当前窗口更近的空位，那里也有张空书桌
      nextRoamAt = now + 120000 + Math.random() * 60000;
      const back = pickRoamTarget({
        current,
        width: WIN_W,
        height: WIN_H,
        area,
        windows,
        minMove: 180,
        footprint: petFootprint(1),
      });
      if (back) {
        animateWindowTo({ x: back.x, y: back.y }, {
          duration: 2200,
          endScale: scaleForDestination(back.distance, { far: false }),
          far: false,
          walk: true,
          announce: 'returnNear',
        });
      } else {
        animateWindowTo(current, { duration: 0, endScale: 1, far: false, walk: false, announce: 'returnNear' });
      }
    }
    return;
  }

  if (!due) return;
  const target = pickRoamTarget({
    current,
    width: WIN_W,
    height: WIN_H,
    area,
    windows,
    minMove: 180,
    footprint: petFootprint(1),
  });
  if (target) {
    nextRoamAt = now + nextRoamDelay(engine.phase);
    animateWindowTo({ x: target.x, y: target.y }, {
      duration: 1400,
      endScale: scaleForDestination(target.distance, { far: false }),
      far: false,
      walk: true,
      announce: petMotion.far ? 'returnNear' : 'roam',
    });
    return;
  }
  const farScale = farScaleForCoverage(largestWindowRatio(area, windows));
  const perch = pickFarPerch({ area, width: WIN_W, height: WIN_H, windows, current, scale: farScale });
  if (perch && perch.coverage <= 0.35 && (!petMotion.far || Math.hypot(perch.x - bounds.x, perch.y - bounds.y) >= 60)) {
    nextRoamAt = now + nextRoamDelay(engine.phase);
    animateWindowTo({ x: perch.x, y: perch.y }, {
      duration: 1400,
      endScale: farScale,
      far: true,
      walk: true,
      back: true,
      announce: petMotion.far ? null : 'far',
    });
    return;
  }
  nextRoamAt = now + 45000 + Math.random() * 30000;
}

function maybeAutoStroll(now) {
  if (!config.roamEnabled || !nextStrollAt || now < nextStrollAt) return;
  if (flow || isSleepingNow()) return;
  if (roamInProgress || dragState || shieldOpen || overlayOpen || guideWindows.length) return;
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;
  if (!['idle', 'focusing', 'break'].includes(engine.phase)) {
    nextStrollAt = 0;
    return;
  }
  if (engine.phase === 'focusing') {
    nextStrollAt = 0;
    return;
  }
  if (bubble.until > now) {
    nextStrollAt = now + 15000;
    return;
  }
  if (lastUserMoveAt && now - lastUserMoveAt < 30000) {
    nextStrollAt = now + 30000;
    return;
  }
  const bounds = currentBounds();
  if (!bounds) return;
  const display = screen.getDisplayMatching(bounds);
  const area = display.workArea;
  if (largestWindowRatio(area, visibleWindowRects()) >= BIG_WINDOW_RATIO) {
    nextStrollAt = now + 60000;
    return;
  }
  const target = pickStrollTarget({ current: { x: bounds.x, y: bounds.y }, width: WIN_W, height: WIN_H, area });
  nextStrollAt = now + nextStrollDelay(engine.phase);
  if (!target) return;
  animateWindowTo({ x: target.x, y: target.y }, {
    duration: strollDuration(target.distance),
    endScale: 1,
    far: false,
    walk: true,
    announce: 'stroll',
  });
}

function beginUserDrag() {
  if (!mainWindow || mainWindow.isDestroyed() || dragState || shieldOpen) return false;
  stopRoamAnimation();
  if (petMotion.scale !== 1 || petMotion.far) {
    petMotion = { walking: false, facing: petMotion.facing, scale: 1, far: false, back: false };
  }
  broadcastState(false);
  const cursor = screen.getCursorScreenPoint();
  const bounds = currentBounds();
  if (!bounds) return false;
  dragState = { cursor, win: { x: bounds.x, y: bounds.y }, timer: null };
  dragState.timer = setInterval(() => {
    if (!dragState || !mainWindow || mainWindow.isDestroyed()) {
      stopUserDrag();
      return;
    }
    const point = screen.getCursorScreenPoint();
    const areas = screen.getAllDisplays().map((display) => display.workArea);
    const target = clampWindowToDisplays(
      dragState.win.x + (point.x - dragState.cursor.x),
      dragState.win.y + (point.y - dragState.cursor.y),
      WIN_W,
      WIN_H,
      point,
      areas
    );
    mainWindow.setBounds({ x: target.x, y: target.y, width: WIN_W, height: WIN_H });
  }, 16);
  mainWindow.moveTop();
  return true;
}

function stopUserDrag() {
  if (!dragState) return false;
  if (dragState.timer) clearInterval(dragState.timer);
  dragState = null;
  const bounds = currentBounds();
  if (bounds) uiState.windowBounds = bounds;
  lastUserMoveAt = Date.now();
  nextRoamAt = config.roamEnabled ? lastUserMoveAt + nextRoamDelay(engine.phase) : 0;
  scheduleSave();
  return true;
}

function initBubble(now) {
  if (buddyState && buddyState.asleep && !['focusing', 'paused'].includes(engine.phase)) {
    if (buddy && buddy.sleepAnnounced !== buddyState.dayKey) buddy.sleepAnnounced = buddyState.dayKey;
    currentActivity = 'rest';
    hideBubble(now);
  } else if (engine.phase === 'focusing') {
    currentActivity = 'deskRead';
    const text = '书还翻在原来那页。你回来了，继续吧。';
    flashBubble('deskRead', text, speechMs(text, 'interactive'));
  } else if (engine.phase === 'paused') {
    currentActivity = 'deskRead';
    const text = lineFresh('focusPaused', vars(), { random: () => 0 });
    flashBubble('deskRead', text, speechMs(text, 'interactive'));
  } else if (engine.phase === 'break') {
    currentActivity = 'rest';
    const text = '休息还没结束。先坐一会儿，不用急。';
    flashBubble('rest', text, speechMs(text, 'interactive'));
  } else if (engine.phase === 'done') {
    currentActivity = 'rest';
    const text = lineFresh('complete', vars(), { meta });
    flashBubble('celebrate', text, speechMs(text, 'event'));
  } else {
    currentActivity = 'idle';
    const text = lineFresh('idleAmbient', vars(), { meta });
    flashBubble('idle', text, speechMs(text, 'interactive'));
  }
  nextEyeMassageAt = engine.phase === 'focusing' ? now + nextEyeMassageDelay() : 0;
  scheduleNextActivity(now);
  scheduleNextAmbient(now);
  scheduleNextRoam(now);
  scheduleNextBio(now);
}

function notify(title, body) {
  if (isDemo || !Notification.isSupported()) return;
  try {
    if (mainWindow && mainWindow.isFocused()) return;
    new Notification({ title, body, icon: iconPath }).show();
  } catch { /* notifications are best effort */ }
}

function phoneThresholdMs() {
  const seconds = Number(config.phoneGuardSeconds);
  return Math.round(Math.min(60, Math.max(1, Number.isFinite(seconds) ? seconds : 4)) * 1000);
}

function currentPhoneHosts() {
  const now = Date.now();
  if (!phoneHostsCache.at || now - phoneHostsCache.at > 8000) {
    phoneHostsCache = { at: now, hosts: lanHosts() };
  }
  return phoneHostsCache.hosts;
}

let phoneApkCache = null;
function resolvePhoneApk() {
  if (phoneApkCache !== null) return phoneApkCache || null;
  let version = { versionCode: 0, versionName: '' };
  try { version = require('./phone-version'); } catch { /* ignore */ }
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'xiaoq-phone.apk')]
    : [path.join(__dirname, '..', 'phone-app', 'build', 'xiaoq-phone.apk')];
  for (const file of candidates) {
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size <= 0) continue;
      const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      phoneApkCache = {
        path: file,
        versionCode: Number(version.versionCode) || 0,
        versionName: String(version.versionName || ''),
        size: stat.size,
        sha256,
      };
      return phoneApkCache;
    } catch { /* try next candidate */ }
  }
  phoneApkCache = false;
  return null;
}

function ensurePhoneBridge() {
  if (!phoneBridge) {
    phoneBridge = new PhoneBridge({
      token: uiState.phoneToken,
      onChange: handlePhoneEvent,
      port: DEFAULT_PAIR_PORT,
      apk: resolvePhoneApk(),
      // Demo runs bind loopback only so the Windows firewall prompt never covers the screenshot.
      host: isDemo ? '127.0.0.1' : '0.0.0.0',
    });
  }
  return phoneBridge;
}

function phoneSnapshot() {
  const thresholdMs = phoneThresholdMs();
  if (!config.phoneGuardEnabled) {
    return {
      enabled: false,
      thresholdMs,
      connected: false,
      device: null,
      appVersion: null,
      focusing: false,
      needAdmin: false,
      lastLockedAt: 0,
      hosts: [],
      port: 0,
      token: '',
      error: '',
    };
  }
  const bridge = ensurePhoneBridge();
  return { enabled: true, token: uiState.phoneToken, ...bridge.snapshot(currentPhoneHosts()) };
}

function handlePhoneEvent(kind, payload) {
  const now = Date.now();
  if (kind === 'locked') {
    if (now - lastPhoneBubbleAt >= 12000) {
      lastPhoneBubbleAt = now;
      const text = lineFresh('phoneLocked', vars(), { avoid: bubble.text, meta });
      if (text) flashBubble(activityMood(engine.phase, currentActivity), text, speechMs(text, 'event'));
    }
    broadcastState(false);
  } else if (kind === 'need-admin') {
    if (now - lastPhoneAdminBubbleAt >= 60000) {
      lastPhoneAdminBubbleAt = now;
      const text = lineFresh('phoneNeedAdmin', vars(), { avoid: bubble.text, meta });
      if (text) flashBubble(activityMood(engine.phase, currentActivity), text, speechMs(text, 'event'));
    }
    broadcastState(false);
  } else {
    broadcastState(false);
  }
}

function syncPhoneBridge() {
  if (!config.phoneGuardEnabled) {
    if (phoneBridge) phoneBridge.stop();
    return;
  }
  const bridge = ensurePhoneBridge();
  bridge.setToken(uiState.phoneToken);
  bridge.start();
  bridge.setFocus(engine.phase === 'focusing', phoneThresholdMs());
}

function publicConfig() {
  return {
    callName: config.callName,
    mode: config.mode,
    focusMinutes: config.focusMinutes,
    breakMinutes: config.breakMinutes,
    gentleSeconds: config.gentleSeconds,
    escalateSeconds: config.escalateSeconds,
    soundEnabled: config.soundEnabled,
    monitorEnabled: config.monitorEnabled,
    autoLaunch: config.autoLaunch,
    roamEnabled: config.roamEnabled,
    rhythmEnabled: config.rhythmEnabled !== false,
    wakeTime: config.wakeTime,
    mealGapHours: config.mealGapHours,
    tiredTime: config.tiredTime,
    phoneGuardEnabled: config.phoneGuardEnabled === true,
    phoneGuardSeconds: config.phoneGuardSeconds,
    allowedProcesses: [...config.allowedProcesses],
    blockedProcesses: [...config.blockedProcesses],
    blockedKeywords: [...config.blockedKeywords],
    whitelistKeywords: [...config.whitelistKeywords],
  };
}

// ---- 衣橱 ----

function outfitNow(now = Date.now()) {
  return wardrobe.outfitMeta(wardrobe.currentOutfit(wardrobeState, new Date(now)));
}

function wardrobeView(now = Date.now()) {
  return wardrobe.viewState(wardrobeState, new Date(now));
}

function notifyPanel() {
  if (!panelWin || panelWin.isDestroyed()) return;
  panelWin.webContents.send('wardrobe:changed', { view: wardrobeView() });
}

function sayWearLine(key, now = Date.now(), extra = {}) {
  const text = lineFresh(key, vars(extra), { meta, avoid: bubble.text });
  if (!text) return;
  flashBubble(moodNow(), text, speechMs(text, 'interactive'));
  broadcastState(true);
}

function wearOutfit(id) {
  if (!wardrobe.outfitById(id)) return wardrobeView();
  wardrobeState = wardrobe.wear(wardrobeState, id);
  uiState.wardrobe = wardrobeState;
  sayWearLine('wear');
  scheduleSave();
  notifyPanel();
  return wardrobeView();
}

function setAutoOutfit(enabled) {
  if (enabled) {
    wardrobeState = wardrobe.resumeWeekly(wardrobeState);
  } else {
    const cur = wardrobe.currentOutfit(wardrobeState, new Date());
    wardrobeState = wardrobe.wear(wardrobeState, cur.id);
  }
  uiState.wardrobe = wardrobeState;
  sayWearLine(enabled ? 'autoOn' : 'autoOff');
  scheduleSave();
  notifyPanel();
  return wardrobeView();
}

function maybeDayChange(now) {
  const key = wardrobe.dayKey(new Date(now));
  if (!lastDayKey) { lastDayKey = key; return; }
  if (key === lastDayKey) return;
  lastDayKey = key;
  if (wardrobe.normalizeState(wardrobeState).mode !== 'weekly') return;
  const cur = outfitNow(now);
  const text = lineFresh('day', vars({ outfit: cur.name }), { avoid: bubble.text, meta });
  if (text) flashBubble(moodNow(), text, speechMs(text, 'interactive'));
  broadcastState(true);
  notifyPanel();
}

function loadPageWithDemo(win, page) {
  if (shotDir) win.loadFile(path.join(rendererDir, page), { query: { demo: '1' } });
  else win.loadFile(path.join(rendererDir, page));
}

function createPanelWindow() {
  panelWin = new BrowserWindow({
    width: PANEL_W,
    height: PANEL_H,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: false,
    alwaysOnTop: true,
    hasShadow: false,
    title: '阿楷的衣橱',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  panelWin.setAlwaysOnTop(true, 'screen-saver');
  loadPageWithDemo(panelWin, 'wardrobe.html');
  panelWin.on('blur', () => {
    if (!shotDir && panelWin && !panelWin.isDestroyed() && panelWin.isVisible()) panelWin.hide();
  });
  panelWin.on('close', (event) => {
    if (!appQuitting) {
      event.preventDefault();
      panelWin.hide();
    }
  });
  panelWin.on('closed', () => { panelWin = null; });
}

function showPanel() {
  if (!panelWin || panelWin.isDestroyed()) createPanelWindow();
  const bounds = currentBounds();
  if (shotDir || !bounds) {
    const wa = screen.getPrimaryDisplay().workArea;
    panelWin.setPosition(Math.round(wa.x + (wa.width - PANEL_W) / 2), Math.round(wa.y + (wa.height - PANEL_H) / 2));
  } else {
    const wa = screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y }).workArea;
    const cx = Math.min(Math.max(bounds.x + WIN_W / 2 - PANEL_W / 2, wa.x + 8), wa.x + wa.width - PANEL_W - 8);
    const cy = Math.min(Math.max(bounds.y + WIN_H / 2 - PANEL_H / 2, wa.y + 8), wa.y + wa.height - PANEL_H - 8);
    panelWin.setPosition(Math.round(cx), Math.round(cy));
  }
  panelWin.show();
  panelWin.focus();
  notifyPanel();
}

function popupPetMenu() {
  const cur = outfitNow();
  const menu = Menu.buildFromTemplate([
    { label: '打开衣柜…', click: () => showPanel() },
    { type: 'separator' },
    {
      label: '换一套',
      submenu: wardrobe.OUTFITS.map((o) => ({
        label: `${wardrobe.weekdayName(o.day)} · ${o.name}`,
        type: 'radio',
        checked: o.id === cur.id,
        click: () => wearOutfit(o.id),
      })),
    },
    {
      label: '按星期自动换装',
      type: 'checkbox',
      checked: wardrobe.normalizeState(wardrobeState).mode === 'weekly',
      click: (item) => setAutoOutfit(Boolean(item.checked)),
    },
    { type: 'separator' },
    { label: '请阿楷讲一位人物', click: () => { showMain(); tellBioNow(); } },
    { label: '开始专注…', click: () => openPanel('setup') },
    { label: '给阿楷投喂…', click: () => openPanel('feed') },
    { label: '说句话', click: () => petClick() },
    { type: 'separator' },
    { label: '退出阿楷', click: () => quitApp() },
  ]);
  menu.popup({ window: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined });
}

function makeSnapshot(now = Date.now()) {
  const base = engine.snapshot(now);
  return {
    now,
    app: { isDemo, version: app.getVersion() },
    config: publicConfig(),
    lastTask: uiState.lastTask || '',
    ...base,
    bubble: {
      mood: bubble.text ? bubble.mood : moodNow(),
      text: bubble.text,
      updatedAt: bubble.updatedAt,
    },
    motion: {
      walking: Boolean(petMotion.walking),
      facing: petMotion.facing,
      scale: petMotion.scale,
      far: Boolean(petMotion.far),
      back: Boolean(petMotion.back),
    },
    monitor: {
      connected: monitorConnected,
      enabled: config.monitorEnabled,
      active: { process: lastWindow.process, title: lastWindow.title },
      lastDistraction: guard.lastDistraction,
    },
    phone: phoneSnapshot(),
    rhythm: rhythmSnapshot(),
    shieldOpen,
    animations,
    outfit: wardrobeView(now),
  };
}

function makeShieldState(now = Date.now()) {
  const base = engine.snapshot(now);
  return {
    now,
    callName: config.callName,
    mode: config.mode,
    ...base,
    info: shieldInfo,
    app: { isDemo, version: app.getVersion() },
  };
}

function broadcastShield(now) {
  if (!shieldOpen) return;
  const state = makeShieldState(now);
  for (const win of shieldWindows) {
    if (!win.isDestroyed()) win.webContents.send('shield:state', state);
  }
}

function updateTray(now, snapshot, force = false) {
  if (!tray || tray.isDestroyed()) return;
  if (!force && now - trayBuiltAt < 2000) return;
  trayBuiltAt = now;
  const session = snapshot.session;
  const phaseLabel = engine.phase === 'focusing' && session
    ? `专注中 · ${Math.ceil(session.remainingMs / 60000)} 分钟`
    : engine.phase === 'paused' ? '已暂停'
      : engine.phase === 'break' ? '休息中'
        : engine.phase === 'done' ? '本轮完成' : '待机中';
  tray.setToolTip(session ? `阿楷 · ${phaseLabel}` : `阿楷 · ${phaseLabel} · 今日 ${Math.round(snapshot.today.focusSeconds / 60)} 分钟`);
  const template = [
    { label: `阿楷 · ${phaseLabel}`, enabled: false },
    { label: `今日专注 ${Math.round(snapshot.today.focusSeconds / 60)} 分钟 · 拦截 ${snapshot.today.distractions} 次`, enabled: false },
    { type: 'separator' },
    { label: '显示阿楷', click: () => showMain() },
    {
      label: '让阿楷动一动',
      submenu: [
        { label: '换个空位', click: () => { showMain(); roamNow({ manual: true }); } },
        { label: '走远些', click: () => { showMain(); goFarNow({ manual: true }); } },
        { label: '踱到对面', click: () => { showMain(); strollNow({ manual: true }); } },
        { label: '回到近处', click: () => { showMain(); comeNearNow({ manual: true }); } },
      ],
    },
    { label: '请阿楷讲一位人物', click: () => { showMain(); tellBioNow(); } },
    { label: '给阿楷投喂…', click: () => openPanel('feed') },
    { label: '开始专注…', click: () => openPanel('setup') },
    { label: '查看战绩', click: () => openPanel('stats') },
    { type: 'separator' },
    { label: `今日穿搭：${outfitNow().name}`, enabled: false },
    { label: '打开衣柜…', click: () => showPanel() },
    {
      label: '换一套',
      submenu: wardrobe.OUTFITS.map((o) => ({
        label: `${wardrobe.weekdayName(o.day)} · ${o.name}`,
        type: 'radio',
        checked: o.id === outfitNow().id,
        click: () => wearOutfit(o.id),
      })),
    },
    {
      label: '按星期自动换装',
      type: 'checkbox',
      checked: wardrobe.normalizeState(wardrobeState).mode === 'weekly',
      click: (item) => setAutoOutfit(Boolean(item.checked)),
    },
    { type: 'separator' },
    { label: '重置窗口位置', click: () => resetPosition() },
    {
      label: config.monitorEnabled ? '暂停监督' : '恢复监督',
      enabled: !shieldOpen,
      click: () => toggleMonitor(),
    },
    { type: 'separator' },
    { label: '退出阿楷', click: () => quitApp() },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function broadcastState(forceTray = false) {
  const now = Date.now();
  const snapshot = makeSnapshot(now);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('buddy:state', snapshot);
  }
  broadcastShield(now);
  updateTray(now, snapshot, forceTray);
}

function currentSavePayload() {
  return {
    config,
    engine: engine.exportData(),
    ui: uiState,
    meta,
  };
}

function saveNow() {
  if (isDemo) return;
  saveState(userDataDir, currentSavePayload());
}

function scheduleSave() {
  if (isDemo || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, 400);
}

function applyAutoLaunch() {
  if (isDemo || process.platform !== 'win32') return;
  try {
    const options = app.isPackaged
      ? { openAtLogin: config.autoLaunch, path: process.execPath, args: [] }
      : { openAtLogin: config.autoLaunch, path: process.execPath, args: [app.getAppPath()] };
    app.setLoginItemSettings(options);
  } catch (error) {
    console.error('[auto-launch]', error.message);
  }
}

function validBounds(bounds) {
  if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y)) return false;
  return screen.getAllDisplays().some((display) => {
    const area = display.workArea;
    const overlapX = Math.min(bounds.x + WIN_W, area.x + area.width) - Math.max(bounds.x, area.x);
    const overlapY = Math.min(bounds.y + WIN_H, area.y + area.height) - Math.max(bounds.y, area.y);
    return overlapX >= 140 && overlapY >= 140;
  });
}

function defaultBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(area.x + area.width - WIN_W - 14),
    y: Math.round(area.y + area.height - WIN_H - 6),
    width: WIN_W,
    height: WIN_H,
  };
}

function resetPosition() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  stopRoamAnimation();
  petMotion = { walking: false, facing: petMotion.facing, scale: 1, far: false, back: false };
  const bounds = defaultBounds();
  mainWindow.setBounds(bounds);
  uiState.windowBounds = { x: bounds.x, y: bounds.y, width: WIN_W, height: WIN_H };
  lastUserMoveAt = Date.now();
  nextRoamAt = config.roamEnabled ? lastUserMoveAt + nextRoamDelay(engine.phase) : 0;
  nextStrollAt = config.roamEnabled ? lastUserMoveAt + nextStrollDelay(engine.phase) : 0;
  bigCheckAt = 0;
  scheduleSave();
  broadcastState(false);
}

function showMain() {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.moveTop();
}

function openPanel(panel, payload = {}) {
  showMain();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('buddy:open-panel', { panel, ...payload });
  }
}

function toggleMonitor() {
  if (shieldOpen) return;
  config.monitorEnabled = !config.monitorEnabled;
  if (!config.monitorEnabled) guard.reset();
  const text = config.monitorEnabled ? '监督回来了。你继续，我翻书。' : '监督先暂停。计时还在走，你自己心里有数。';
  flashBubble('idle', text, speechMs(text, 'interactive'));
  saveNow();
  broadcastState(true);
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    title: '阿楷 · 衣橱',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  const bounds = validBounds(uiState.windowBounds) ? { ...uiState.windowBounds, width: WIN_W, height: WIN_H } : defaultBounds();
  mainWindow.setBounds(bounds);
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setIgnoreMouseEvents(true, { forward: true });
  ignoreMouse = true;

  loadPageWithDemo(mainWindow, 'index.html');

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    if (isDemo && !demoStarted && !shotDir) {
      demoStarted = true;
      setTimeout(runDemo, 700);
    }
  });

  mainWindow.on('moved', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (roamInProgress || dragState) return;
    const b = mainWindow.getBounds();
    uiState.windowBounds = { x: b.x, y: b.y, width: WIN_W, height: WIN_H };
    scheduleSave();
  });

  mainWindow.on('close', (event) => {
    if (!appQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    if (dragState) {
      if (dragState.timer) clearInterval(dragState.timer);
      dragState = null;
    }
    stopRoamAnimation();
    mainWindow = null;
  });
}

function createTray() {
  let image = nativeImage.createFromPath(trayIconPath);
  if (image.isEmpty()) image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) image = nativeImage.createEmpty();
  tray = new Tray(image);
  tray.setToolTip('阿楷 · 衣橱');
  tray.on('double-click', () => showMain());
  tray.on('click', () => showMain());
  updateTray(Date.now(), makeSnapshot(), true);
}

function closeShieldWindows() {
  closingShield = true;
  const list = [...shieldWindows];
  shieldWindows = [];
  for (const win of list) {
    try { if (!win.isDestroyed()) win.destroy(); } catch { /* ignore */ }
  }
  closingShield = false;
}

function onAllShieldsClosedExternally() {
  if (!shieldOpen) return;
  shieldOpen = false;
  shieldInfo = null;
  guard.resolveShield(Date.now(), 15000);
  scheduleNextRoam(Date.now());
  const text = lineFresh('shieldSoft', vars(), { random: () => 0 });
  flashBubble('stern', text, speechMs(text, 'event'));
  scheduleSave();
  broadcastState(true);
}

function closeDistractionWindow(info) {
  if (!info || !info.hwnd || info.hwnd === '0' || !monitor) return false;
  return monitor.close(info.hwnd);
}

function openShield(info, now) {
  if (shieldOpen) {
    shieldInfo = info;
    closeDistractionWindow(info);
    broadcastShield(now);
    return;
  }
  stopRoamAnimation();
  if (dragState) stopUserDrag();
  closeGuideWindows();
  shieldOpen = true;
  shieldInfo = info;
  guard.markShieldShown();
  closeDistractionWindow(info);

  const displays = isDemo ? [screen.getPrimaryDisplay()] : screen.getAllDisplays();
  closingShield = true;
  const created = displays.map((display, index) => {
    const win = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      frame: false,
      backgroundColor: '#070b1c',
      show: false,
      resizable: true,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: true,
      skipTaskbar: true,
      alwaysOnTop: true,
      title: '阿楷的摸鱼警报',
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch { /* ignore */ }
    win.loadFile(path.join(rendererDir, 'shield.html'), { query: { outfit: outfitNow().id } });
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      if (display.bounds.width > 0 && display.bounds.height > 0) {
        win.setBounds(display.bounds);
      }
      win.setFullScreen(true);
      win.setAlwaysOnTop(true, 'screen-saver');
      win.show();
      if (index === 0) {
        win.focus();
        win.moveTop();
      }
      if (win.webContents && !win.webContents.isDestroyed()) {
        win.webContents.send('shield:state', makeShieldState(Date.now()));
      }
    });
    win.on('closed', () => {
      shieldWindows = shieldWindows.filter((item) => item !== win);
      if (!closingShield && shieldWindows.length === 0) onAllShieldsClosedExternally();
    });
    return win;
  });
  closingShield = false;
  shieldWindows = created;

  flashBubble('stern', '先回来。这一轮还没结束，书还开着。', 60000);
  broadcastState(true);
}

function handleShieldReturn() {
  if (!shieldOpen) return;
  const now = Date.now();
  const info = shieldInfo;
  closeShieldWindows();
  shieldOpen = false;
  shieldInfo = null;
  closeDistractionWindow(info);
  guard.resolveShield(now, 15000);
  scheduleNextRoam(now);
  const text = lineFresh('shieldReturn', vars(), { avoid: bubble.text, meta });
  flashBubble('cheer', text, speechMs(text, 'interactive'));
  saveNow();
  broadcastState(true);
}

function handleShieldAbandon() {
  if (!shieldOpen) return;
  closeShieldWindows();
  shieldOpen = false;
  shieldInfo = null;
  let summary = null;
  if (engine.session) summary = engine.abandon();
  guard.reset();
  scheduleNextRoam(Date.now());
  scheduleNextAmbient(Date.now());
  const text = lineFresh('abandon', vars(), { avoid: bubble.text, meta });
  flashBubble('idle', text, speechMs(text, 'interactive'));
  restartBioTimer(Date.now());
  saveNow();
  broadcastState(true);
  return summary;
}

function handleEngineEvent(event, now) {
  if (event.type === 'completed') {
    const summary = event.summary;
    if (shieldOpen) {
      const info = shieldInfo;
      closeShieldWindows();
      shieldOpen = false;
      shieldInfo = null;
      closeDistractionWindow(info);
    }
    guard.reset();
    flow = null;
    nextEyeMassageAt = 0;
    currentActivity = 'idle';
    nextActivityAt = 0;
    nextAmbientAt = 0;
    scheduleNextRoam(now);
    const text = lineFresh('complete', vars(), { avoid: bubble.text, meta });
    bubble = {
      mood: 'celebrate',
      text,
      updatedAt: now,
      until: now + speechMs(text, 'event'),
      kind: 'sticky',
      phase: 'done',
    };
    notify('阿楷 · 一轮专注完成', `「${summary.task}」· ${summary.minutes} 分钟。先休息一下。`);
    saveNow();
    broadcastState(true);
  } else if (event.type === 'breakEnded') {
    if (flow && flow.kind === 'breakIntro') flow = null;
    currentActivity = 'idle';
    scheduleNextActivity(now, 'idle');
    scheduleNextRoam(now, 'idle');
    scheduleNextAmbient(now, 'idle');
    const text = lineFresh('breakEnd', vars(), { avoid: bubble.text, meta });
    flashBubble('cheer', text, speechMs(text, 'event'));
    notify('阿楷 · 休息结束', '眼镜戴回去了。准备好了就开下一轮。');
    restartBioTimer(now);
    saveNow();
    broadcastState(true);
  }
}

function handleGuardEvent(event, now) {
  const info = event.info;
  if (event.type === 'warning') {
    engine.recordDistraction('warning', event.countEvent);
    const text = lineFresh('warning', vars({ reason: info.reason }), { avoid: bubble.text, meta });
    flashBubble('stern', text, speechMs(text, 'event'));
    saveNow();
  } else if (event.type === 'shield') {
    engine.recordDistraction('shield', event.countEvent);
    openShield(info, now);
    saveNow();
  }
}

function evaluateGuard(now) {
  if (shieldOpen) return;
  const emitted = guard.evaluate(lastWindow, now, {
    phase: engine.phase,
    session: engine.session,
    config,
    monitoringEnabled: config.monitorEnabled,
    priorEvents: engine.session ? engine.session.distractions : 0,
  });
  for (const event of emitted) handleGuardEvent(event, now);
}

function onTick() {
  if (appQuitting) return;
  const now = Date.now();
  const event = engine.tick(now);
  if (event) handleEngineEvent(event, now);

  rhythmTick(now);
  tickFlow(now);
  maybeRhythmFlows(now);
  maybeDayChange(now);
  maybeSpeakAmbient(now);
  maybeRotateActivity(now);
  maybeEyeMassage(now);
  maybeTellBio(now);
  maybeAutoRoam(now);
  maybeAutoStroll(now);
  evaluateGuard(now);
  syncPhoneBridge();
  refreshBubble(now);
  broadcastState(false);

  tickCount += 1;
  if (tickCount % 10 === 0) saveNow();
}

function startFocusSession(payload = {}) {
  const now = Date.now();
  const minutes = Math.min(180, Math.max(1, Math.round(Number(payload.minutes) || config.focusMinutes || 25)));
  const mode = MODES.includes(payload.mode) ? payload.mode : config.mode;
  const task = String(payload.task || '').trim().slice(0, 80) || '专注学习';
  if (isSleepingNow()) {
    const text = lineFresh('sleepBusy', vars(), { avoid: bubble.text, meta });
    flashBubble('sleep', text, speechMs(text, 'interactive'));
    broadcastState(true);
    return makeSnapshot(now);
  }
  if (shieldOpen) {
    closeShieldWindows();
    shieldOpen = false;
    shieldInfo = null;
  }
  flow = null;
  engine.startFocus({ task, minutes, mode });
  config.focusMinutes = minutes;
  config.mode = mode;
  uiState.lastTask = task;
  guard.reset();
  nextCheerAspire = true;
  currentActivity = 'deskRead';
  nextEyeMassageAt = now + nextEyeMassageDelay();
  scheduleNextAmbient(now);
  scheduleNextActivity(now);
  scheduleNextRoam(now);
  const text = lineFresh('focusStart', vars({ task, m: minutes }), { meta, avoid: bubble.text });
  flashBubble('deskRead', text, speechMs(text, 'interactive'));
  saveNow();
  broadcastState(true);
  return makeSnapshot(now);
}

function pauseFocus() {
  if (!engine.pause()) return false;
  guard.reset();
  if (flow && flow.kind === 'eyeMassage') flow = null;
  currentActivity = 'deskRead';
  nextActivityAt = 0;
  nextRoamAt = 0;
  nextAmbientAt = 0;
  const text = lineFresh('focusPaused', vars(), { avoid: bubble.text, meta });
  flashBubble('deskRead', text, speechMs(text, 'interactive'));
  saveNow();
  broadcastState(true);
  return true;
}

function resumeFocus() {
  if (!engine.resume()) return false;
  guard.reset();
  const now = Date.now();
  flow = null;
  nextSelfOrderAt = Math.max(nextSelfOrderAt, now + 600000);
  currentActivity = 'deskRead';
  nextEyeMassageAt = now + nextEyeMassageDelay();
  scheduleNextAmbient(now);
  scheduleNextActivity(now);
  scheduleNextRoam(now);
  const text = lineFresh('focusMid', vars(), { avoid: bubble.text, meta });
  flashBubble('deskRead', text, speechMs(text, 'interactive'));
  saveNow();
  broadcastState(true);
  return true;
}

function abandonFocus() {
  if (!['focusing', 'paused'].includes(engine.phase)) return null;
  if (shieldOpen) {
    closeShieldWindows();
    shieldOpen = false;
    shieldInfo = null;
  }
  const now = Date.now();
  const summary = engine.abandon();
  guard.reset();
  if (flow) {
    if (flow.kind === 'selfOrder') flow.resumeFocus = false;
    flow = null;
  }
  nextEyeMassageAt = 0;
  currentActivity = 'idle';
  scheduleNextActivity(now);
  scheduleNextRoam(now);
  scheduleNextAmbient(now);
  const text = lineFresh('abandon', vars(), { avoid: bubble.text, meta });
  flashBubble('idle', text, speechMs(text, 'interactive'));
  restartBioTimer(now);
  saveNow();
  broadcastState(true);
  return summary;
}

function startBreakSession() {
  if (!engine.startBreak(config.breakMinutes)) return false;
  const now = Date.now();
  guard.reset();
  flow = null;
  currentActivity = 'rest';
  nextActivityAt = 0;
  scheduleNextRoam(now);
  // 起身伸个懒腰，再去倒杯水，然后回来坐下休息
  flow = { kind: 'breakIntro', step: 'stretch', until: now + BREAK_STRETCH_MS };
  const text = lineFresh('breakStretch', vars(), { avoid: bubble.text, meta });
  flashBubble('stretch', text, Math.max(BREAK_STRETCH_MS + 500, speechMs(text, 'interactive')));
  saveNow();
  broadcastState(true);
  return true;
}

function skipBreakSession() {
  if (!engine.skipBreak()) return false;
  const now = Date.now();
  guard.reset();
  if (flow && flow.kind === 'breakIntro') flow = null;
  currentActivity = 'idle';
  scheduleNextActivity(now);
  scheduleNextRoam(now);
  scheduleNextAmbient(now);
  const text = lineFresh('breakEnd', vars(), { avoid: bubble.text, meta });
  flashBubble('idle', text, speechMs(text, 'interactive'));
  restartBioTimer(now);
  saveNow();
  broadcastState(true);
  return true;
}

function dismissDone() {
  if (!engine.dismissDone()) return false;
  const now = Date.now();
  currentActivity = 'idle';
  scheduleNextActivity(now);
  scheduleNextRoam(now);
  hideBubble(now);
  speakAmbientNow(now);
  scheduleNextAmbient(now);
  restartBioTimer(now);
  saveNow();
  broadcastState(true);
  return true;
}

// ---- 作息与投喂：起床洗漱、自己点外卖、饿了打断专注、书桌旁吃喝 ----

function flowMood() {
  if (!flow) return '';
  if (flow.kind === 'eyeMassage') return 'eyeMassage';
  if (flow.kind === 'breakIntro') return flow.step === 'drink' ? 'drink' : 'stretch';
  if (flow.kind === 'morning') return flow.step === 'wash' ? 'wash' : 'stretch';
  if (flow.kind === 'selfOrder' || flow.kind === 'feed') return flow.phase === 'eating' ? flow.item.clip : '';
  return '';
}

function isSleepingNow() {
  return Boolean(buddyState && buddyState.asleep && !['focusing', 'paused'].includes(engine.phase));
}

function moodNow() {
  const fm = flowMood();
  if (fm) return fm;
  if (isSleepingNow()) return 'sleep';
  return activityMood(engine.phase, currentActivity);
}

function applyRhythmOverride(st) {
  if (rhythmOverride && st) {
    for (const key of ['asleep', 'tired', 'hungry', 'satiety', 'energy']) {
      if (rhythmOverride[key] !== undefined) st[key] = rhythmOverride[key];
    }
  }
  return st;
}

function rhythmStatus(now = Date.now()) {
  if (!buddy) return null;
  return applyRhythmOverride(buddyStatus(now, config, buddy, Math.random));
}

function rhythmTick(now) {
  if (!buddy) return;
  buddyState = applyRhythmOverride(tickBuddy(buddy, now, config, Math.random));
}

function rhythmSnapshot() {
  const st = buddyState || rhythmStatus();
  if (!st) {
    return {
      enabled: false,
      asleep: false,
      tired: false,
      hungry: false,
      satiety: 0,
      energy: 0,
      statusText: '',
      flow: null,
      menu: FOOD_MENU,
      wakeTime: config.wakeTime,
      tiredTime: config.tiredTime,
      mealGapHours: config.mealGapHours,
    };
  }
  return {
    enabled: Boolean(st.enabled),
    asleep: Boolean(st.asleep),
    tired: Boolean(st.tired),
    hungry: Boolean(st.hungry),
    satiety: Math.round(Number(st.satiety) || 0),
    energy: Math.round(Number(st.energy) || 0),
    statusText: statusText(st),
    flow: flow ? { kind: flow.kind, step: flow.step || flow.phase || '', itemId: flow.item ? flow.item.id : '' } : null,
    menu: FOOD_MENU,
    wakeTime: config.wakeTime,
    tiredTime: config.tiredTime,
    mealGapHours: config.mealGapHours,
  };
}

function rhythmBusy() {
  return Boolean(shieldOpen || overlayOpen || dragState || roamInProgress || guideWindows.length || bioState);
}

function startMorningFlow(now) {
  flow = { kind: 'morning', step: 'wake', until: now + BREAK_STRETCH_MS };
  currentActivity = 'idle';
  const text = lineFresh('wakeUp', vars(), { avoid: bubble.text, meta });
  flashBubble('stretch', text, Math.max(BREAK_STRETCH_MS + 600, speechMs(text, 'interactive')));
  broadcastState(false);
}

function startSelfOrderFlow(now, { trigger = 'hungry', resumeFocus = false } = {}) {
  if (flow || !buddy || !buddyState || buddyState.asleep) return false;
  const period = trigger === 'breakfast' ? 'breakfast' : mealPeriodFor(now, config);
  const item = pickSelfOrder(period, Math.random, buddy.lastFeed ? buddy.lastFeed.id : null);
  if (!item) return false;
  flow = {
    kind: 'selfOrder',
    phase: 'cue',
    until: now + SELF_ORDER_CUE_MS,
    item,
    trigger,
    resumeFocus: Boolean(resumeFocus),
  };
  nextSelfOrderAt = now + 15000;
  const key = trigger === 'breakfast' ? 'orderStartBreakfast' : 'orderStart';
  const text = lineFresh(key, vars(), { avoid: bubble.text, meta });
  flashBubble(moodNow(), text, speechMs(text, 'interactive'));
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('buddy:self-order', { itemId: item.id });
  }
  broadcastState(true);
  return true;
}

function beginEating(now, item) {
  if (!flow || (flow.kind !== 'selfOrder' && flow.kind !== 'feed')) return;
  flow.phase = 'eating';
  const style = item.style || 'hand';
  const eatMs = style === 'drink' ? DRINK_MS : (style === 'bowl' ? BOWL_MS : SNACK_MS);
  flow.until = now + eatMs;
  applyFood(buddy, item, now);
  const poolKey = style === 'drink' ? 'feedDrink' : (style === 'bowl' ? 'feedBowl' : 'feedSnack');
  const text = lineFresh(poolKey, vars({ food: item.name }), { avoid: bubble.text, meta });
  flashBubble(item.clip, text, Math.max(eatMs + 600, speechMs(text, 'interactive')));
  scheduleSave();
  broadcastState(true);
}

function finishMealFlow(now) {
  flow = null;
  const phase = engine.phase;
  if (phase === 'break' || phase === 'done') currentActivity = 'rest';
  else if (phase === 'paused') currentActivity = 'deskRead';
  scheduleNextActivity(now);
  scheduleNextAmbient(now);
  if (['idle', 'break'].includes(phase)) restartBioTimer(now);
  scheduleSave();
  broadcastState(false);
}

function tickFlow(now) {
  if (!flow || now < flow.until) return;
  if (flow.kind === 'eyeMassage') {
    flow = null;
    if (engine.phase === 'focusing') {
      currentActivity = 'deskRead';
      const text = lineFresh('eyeMassageDone', vars(), { avoid: bubble.text, meta });
      if (text) flashBubble('deskRead', text, speechMs(text, 'interactive'));
      nextEyeMassageAt = now + nextEyeMassageDelay();
    }
    broadcastState(false);
    return;
  }
  if (flow.kind === 'breakIntro') {
    if (flow.step === 'stretch') {
      flow.step = 'drink';
      flow.until = now + BREAK_DRINK_MS;
      const text = lineFresh('breakDrink', vars(), { avoid: bubble.text, meta });
      flashBubble('drink', text, Math.max(BREAK_DRINK_MS + 400, speechMs(text, 'interactive')));
      broadcastState(false);
      return;
    }
    flow = null;
    currentActivity = 'rest';
    scheduleNextActivity(now, 'break');
    broadcastState(false);
    return;
  }
  if (flow.kind === 'morning') {
    if (flow.step === 'wake') {
      flow.step = 'wash';
      flow.until = now + WASH_MS;
      const text = lineFresh('washUp', vars(), { avoid: bubble.text, meta });
      flashBubble('wash', text, Math.max(WASH_MS + 600, speechMs(text, 'interactive')));
      broadcastState(false);
      return;
    }
    if (buddy && buddyState) buddy.morningDay = buddyState.dayKey;
    flow = null;
    startSelfOrderFlow(now, { trigger: 'breakfast', resumeFocus: false });
    broadcastState(false);
    return;
  }
  if (flow.kind === 'selfOrder') {
    if (flow.phase === 'cue') {
      // 渲染层没接住（动画来不及播）时主进程兜底直接开吃，保证流程不断
      beginEating(now, flow.item);
      return;
    }
    if (flow.phase === 'eating') {
      flow.phase = 'after';
      flow.until = now + MEAL_AFTER_MS;
      const food = flow.item.name;
      if (flow.resumeFocus && engine.phase === 'paused' && engine.resume()) {
        guard.reset();
        currentActivity = 'deskRead';
        nextEyeMassageAt = now + nextEyeMassageDelay();
        scheduleNextAmbient(now);
        scheduleNextRoam(now);
        const text = lineFresh('resumeAfterMeal', vars({ food }), { avoid: bubble.text, meta });
        flashBubble('deskRead', text, speechMs(text, 'interactive'));
      } else {
        const text = lineFresh('feedAfter', vars({ food }), { avoid: bubble.text, meta });
        if (text) flashBubble(moodNow(), text, speechMs(text, 'interactive'));
      }
      broadcastState(false);
      return;
    }
    finishMealFlow(now);
    return;
  }
  if (flow.kind === 'feed') {
    if (flow.phase === 'eating') {
      flow.phase = 'after';
      flow.until = now + MEAL_AFTER_MS;
      const text = lineFresh('feedAfter', vars({ food: flow.item.name }), { avoid: bubble.text, meta });
      if (text) flashBubble(moodNow(), text, speechMs(text, 'interactive'));
      broadcastState(false);
      return;
    }
    finishMealFlow(now);
  }
}

function maybeRhythmFlows(now) {
  const st = buddyState;
  if (!st || !st.enabled || !buddy || flow) return;
  const phase = engine.phase;
  if (st.asleep) {
    if (bioState && bioState.phase === 'telling' && now >= st.bedtimeAt && now - st.bedtimeAt < 2 * 60000) {
      finishBioTelling(now);
    }
    if (buddy.sleepAnnounced !== st.dayKey) {
      buddy.sleepAnnounced = st.dayKey;
      if (!['focusing', 'paused'].includes(phase) && !bioState && now >= st.bedtimeAt && now - st.bedtimeAt < 30 * 60000) {
        const text = lineFresh('sleepStart', vars(), { avoid: bubble.text, meta });
        flashBubble('sleep', text, speechMs(text, 'event'));
        scheduleSave();
        broadcastState(false);
      }
    }
    return;
  }
  // 早上醒了：起床 → 洗漱 → 自己点一份早餐（每天一次）
  if (buddy.morningDay !== st.dayKey) {
    if (['focusing', 'paused', 'done'].includes(phase)) {
      buddy.morningDay = st.dayKey;
      return;
    }
    if (rhythmBusy()) return;
    startMorningFlow(now);
    return;
  }
  // 饿了且醒着、还没到疲惫时段：自己去点份吃的；专注中会先暂停，吃完再继续
  if (st.hungry && !st.tired && now >= nextSelfOrderAt) {
    if (phase === 'focusing') {
      if (rhythmBusy()) return;
      if (!engine.pause()) return;
      guard.reset();
      if (flow && flow.kind === 'eyeMassage') flow = null;
      nextActivityAt = 0;
      nextAmbientAt = 0;
      nextRoamAt = 0;
      nextStrollAt = 0;
      nextEyeMassageAt = 0;
      nextSelfOrderAt = now + 15000;
      startSelfOrderFlow(now, { trigger: 'hungry', resumeFocus: true });
      return;
    }
    if (['idle', 'break', 'paused'].includes(phase)) {
      if (rhythmBusy()) return;
      nextSelfOrderAt = now + 15000;
      startSelfOrderFlow(now, { trigger: 'hungry', resumeFocus: false });
    }
  }
}

function maybeEyeMassage(now) {
  if (engine.phase !== 'focusing' || flow) return;
  if (!nextEyeMassageAt || now < nextEyeMassageAt) return;
  if (shieldOpen || overlayOpen || dragState || roamInProgress || guideWindows.length || bioState) return;
  if (bubble.text && bubble.until > now) {
    nextEyeMassageAt = now + 4000;
    return;
  }
  if (flow) return;
  currentActivity = 'eyeMassage';
  flow = { kind: 'eyeMassage', until: now + EYE_MASSAGE_DURATION_MS };
  const text = lineFresh('eyeMassageStart', vars(), { avoid: bubble.text, meta });
  flashBubble('eyeMassage', text, Math.max(EYE_MASSAGE_DURATION_MS + 800, speechMs(text, 'interactive')));
  broadcastState(false);
}

function orderFood(itemId) {
  const now = Date.now();
  const item = foodById(itemId);
  if (!item) return { ok: false, reason: 'unknown' };
  if (flow) {
    if (flow.kind === 'selfOrder' && flow.phase === 'cue') {
      if (item.id !== flow.item.id) return { ok: false, reason: 'busy' };
      beginEating(now, flow.item);
      return { ok: true, item: { id: item.id, name: item.name } };
    }
    return { ok: false, reason: 'busy' };
  }
  if (isSleepingNow()) return { ok: false, reason: 'sleeping' };
  if (!['idle', 'break', 'done'].includes(engine.phase)) return { ok: false, reason: 'busy' };
  if (buddyState && buddyState.satiety >= 90) {
    const text = lineFresh('feedFull', vars(), { avoid: bubble.text, meta });
    flashBubble(moodNow(), text, speechMs(text, 'interactive'));
    broadcastState(false);
    return { ok: false, reason: 'full' };
  }
  if (!buddy) return { ok: false, reason: 'unknown' };
  // 喂东西前先停掉正在进行的小活动，免得两个动作打架
  if (['read', 'think', 'meditate', 'wipe'].includes(currentActivity)) currentActivity = 'idle';
  flow = { kind: 'feed', phase: 'eating', until: 0, item, trigger: 'user', resumeFocus: false };
  beginEating(now, item);
  return { ok: true, item: { id: item.id, name: item.name } };
}

// ---- 人物生平讲述 ----

function bioMood() {
  return animations.includes('tell') ? 'tell' : 'read';
}

function bioAllowed() {
  if (engine.phase !== 'idle' && engine.phase !== 'break') return false;
  if (shieldOpen || overlayOpen) return false;
  if (flow || isSleepingNow()) return false;
  return true;
}

function scheduleNextBio(now, phase = engine.phase) {
  if (phase === 'idle' || phase === 'break') nextBioAt = now + 30000 + Math.random() * 30000;
  else nextBioAt = 0;
}

function restartBioTimer(now) {
  if (!bioState) scheduleNextBio(now);
}

function finishBioTelling(now) {
  if (!bioState) return;
  markBioTold(meta, bioState.scientist.id, now);
  bioState = null;
  bioToken += 1;
  if (currentActivity === 'tell') {
    currentActivity = 'idle';
    scheduleNextActivity(now);
  }
  nextBioAt = now + 60000 + Math.random() * 60000;
  if (['idle', 'break'].includes(engine.phase)) scheduleNextAmbient(now);
  scheduleSave();
  broadcastState(false);
}

function showNextBioStep(now) {
  if (!bioState || bioState.phase !== 'telling') return;
  const step = bioState.queue[bioState.index];
  if (!step) {
    finishBioTelling(now);
    return;
  }
  bioState.index += 1;
  if (bioAllowed()) currentActivity = 'tell';
  bubble = { mood: step.mood, text: step.text, updatedAt: now, until: now + step.ms, kind: 'bio', phase: engine.phase };
  bioState.nextAt = now + step.ms;
  scheduleSave();
  broadcastState(false);
}

function startBioTelling(now, { manual = false, onlyId = '' } = {}) {
  if (bioState) return false;
  const scientist = pickNextScientist(BIO_ROSTER, meta, onlyId ? { onlyId } : {});
  if (!scientist) return false;
  nextBioAt = 0;
  const token = ++bioToken;
  bioState = { token, scientist, phase: 'waiting', queue: [], index: 0, nextAt: 0, manual };
  if (['idle', 'break'].includes(engine.phase)) currentActivity = 'think';
  const extra = { name: scientist.name, field: scientist.field };
  const searchKey = scientist.curated ? 'bioSearchCurated' : 'bioSearch';
  setBubble('think', lineFresh(searchKey, vars(extra), { meta, avoid: bubble.text }), 12000, 'bio');
  broadcastState(false);
  const cached = cachedBios[scientist.id] ? cachedBios[scientist.id].text : '';
  const startedAt = Date.now();
  findBio(scientist, cached, { online: !isDemo, timeoutMs: 6500 }).then(async (result) => {
    // Keep the "let me look it up" bubble on screen long enough to be read even when the lookup is instant.
    const wait = 1400 - (Date.now() - startedAt);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    if (token !== bioToken || !bioState || appQuitting) return;
    const cur = Date.now();
    if (!result || !result.text) {
      bioState = null;
      const miss = lineFresh('bioMiss', vars(extra), { meta, avoid: bubble.text });
      flashBubble('idle', miss, speechMs(miss, 'interactive'));
      nextBioAt = cur + 60000 + Math.random() * 60000;
      scheduleSave();
      broadcastState(true);
      return;
    }
    const chunks = splitBioChunks(result.text);
    const queue = [];
    const intro = lineFresh(scientist.curated ? 'bioIntroInspire' : 'bioIntro', vars(extra), { meta });
    queue.push({ text: intro, ms: chunkDurationMs(intro), mood: 'cheer' });
    for (const chunk of chunks) queue.push({ text: chunk, ms: chunkDurationMs(chunk), mood: bioMood() });
    const outro = lineFresh(scientist.curated ? 'bioOutroInspire' : 'bioOutro', vars(extra), { meta });
    queue.push({ text: outro, ms: chunkDurationMs(outro), mood: 'cheer' });
    bioState.queue = queue;
    bioState.index = 0;
    bioState.phase = 'telling';
    bioState.nextAt = 0;
    scheduleSave();
    if (bioAllowed() && !roamInProgress && !dragState) showNextBioStep(cur);
    broadcastState(false);
  }).catch(() => {
    if (token !== bioToken) return;
    bioState = null;
    nextBioAt = Date.now() + 60000;
    broadcastState(false);
  });
  return true;
}

function maybeTellBio(now) {
  if (flow || isSleepingNow()) return;
  if (bioState) {
    if (bioState.phase !== 'telling') return;
    if (!bioAllowed() || roamInProgress || dragState || guideWindows.length) return;
    if (now < bioState.nextAt) return;
    if (bubble.until > now) return;
    showNextBioStep(now);
    return;
  }
  if (!bioAllowed() || roamInProgress || dragState || guideWindows.length) return;
  if (!nextBioAt) {
    nextBioAt = now + 30000 + Math.random() * 30000;
    return;
  }
  if (now < nextBioAt) return;
  if (bubble.until > now) return;
  startBioTelling(now);
}

function tellBioNow() {
  const now = Date.now();
  if (bioState) return true;
  if (flow || isSleepingNow()) {
    const text = lineFresh(flow ? 'clickBusy' : 'sleepBusy', vars(), { avoid: bubble.text, meta });
    flashBubble(moodNow(), text, speechMs(text, 'interactive'));
    broadcastState(true);
    return false;
  }
  if (!['idle', 'break'].includes(engine.phase) || shieldOpen || overlayOpen) {
    const text = lineFresh('bioBusy', vars(), { avoid: bubble.text, meta });
    flashBubble('idle', text, speechMs(text, 'interactive'));
    broadcastState(true);
    return false;
  }
  const started = startBioTelling(now, { manual: true });
  broadcastState(true);
  return started;
}

function startBioDemo(now) {
  const scientist = SCIENTISTS.find((item) => item.id === 'qian-xuesen') || SCIENTISTS[0];
  const cached = cachedBios[scientist.id] ? cachedBios[scientist.id].text : '';
  const chunks = splitBioChunks(cached);
  const extra = { name: scientist.name, field: scientist.field };
  bioToken += 1;
  bioState = {
    token: bioToken,
    scientist,
    phase: 'telling',
    queue: [
      { text: line('bioIntro', vars(extra), { random: () => 0 }), ms: 60000, mood: 'cheer' },
      ...chunks.map((chunk) => ({ text: chunk, ms: chunkDurationMs(chunk), mood: bioMood() })),
    ],
    index: 1,
    nextAt: now + 60000,
    manual: true,
  };
  currentActivity = 'tell';
  bubble = { mood: bioMood(), text: chunks[0] || '', updatedAt: now, until: now + 60000, kind: 'bio', phase: engine.phase };
}

function petClick() {
  const now = Date.now();
  if (bioState && bioState.phase === 'telling' && ['idle', 'break'].includes(engine.phase)) {
    const text = lineFresh('clickBio', vars(), { meta, avoid: bubble.text });
    const ms = speechMs(text, 'interactive');
    flashBubble(bioMood(), text, ms);
    bioState.nextAt = now + ms;
    broadcastState(false);
    return;
  }
  if (flow) {
    const key = flow.kind === 'eyeMassage' ? 'clickEyeMassage' : 'clickBusy';
    const text = lineFresh(key, vars(), { avoid: bubble.text, meta });
    const ms = speechMs(text, 'interactive');
    flashBubble(moodNow(), text, ms);
    // 让气泡说完再继续手上的事，免得话没说完就换了动作
    if ((flow.kind === 'eyeMassage' || (flow.kind === 'selfOrder' && flow.phase === 'cue')) && flow.until < now + ms) {
      flow.until = now + ms;
    }
    broadcastState(false);
    return;
  }
  if (isSleepingNow()) {
    const text = lineFresh('sleepClick', vars(), { avoid: bubble.text, meta });
    flashBubble('sleep', text, speechMs(text, 'interactive'));
    broadcastState(false);
    return;
  }
  let key = 'clickIdle';
  let mood = 'cheer';
  if (petMotion.far && ['idle', 'focusing'].includes(engine.phase)) {
    key = 'clickFar';
    mood = moodNow();
  } else if (engine.phase === 'focusing') {
    key = 'clickFocus';
    mood = moodNow();
  } else if (engine.phase === 'paused') {
    key = 'clickPaused';
    mood = moodNow();
  } else if (engine.phase === 'break') {
    key = 'clickBreak';
    mood = moodNow();
  } else if (engine.phase === 'done') {
    key = 'clickDone';
    mood = 'celebrate';
  } else if (engine.phase === 'idle' && currentActivity !== 'idle') {
    const activityMeta = ACTIVITY_META[currentActivity];
    if (activityMeta && POOLS[activityMeta.clickKey] && POOLS[activityMeta.clickKey].length) key = activityMeta.clickKey;
  }
  const text = lineFresh(key, vars(), { avoid: bubble.text, meta });
  flashBubble(mood, text, speechMs(text, 'interactive'));
  broadcastState(false);
}

// ---- 鼠标指路：点手 → 点屏幕 → 走过去 ----

function closeGuideWindows() {
  if (guideTimer) {
    clearTimeout(guideTimer);
    guideTimer = null;
  }
  guideBlurArmed = false;
  const list = guideWindows;
  guideWindows = [];
  for (const item of list) {
    try {
      if (!item.win.isDestroyed()) item.win.destroy();
    } catch { /* ignore */ }
  }
}

function openGuide() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (guideWindows.length || shieldOpen || overlayOpen || dragState || roamInProgress) return false;
  closeGuideWindows();
  const displays = isDemo ? [screen.getPrimaryDisplay()] : screen.getAllDisplays();
  const focusedDisplay = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const created = displays.map((display) => {
    const bounds = { x: display.bounds.x, y: display.bounds.y, width: display.bounds.width, height: display.bounds.height };
    const win = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      show: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      enableLargerThanScreen: true,
      title: '阿楷 · 指路',
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    });
    const item = { win, bounds };
    win.setAlwaysOnTop(true, 'screen-saver');
    win.loadFile(path.join(rendererDir, 'guide.html'));
    win.once('ready-to-show', () => {
      if (win.isDestroyed() || !guideWindows.includes(item)) return;
      win.setBounds(bounds);
      win.setAlwaysOnTop(true, 'screen-saver');
      if (display.id === focusedDisplay.id) {
        win.show();
        win.focus();
        win.moveTop();
      } else {
        win.showInactive();
      }
    });
    win.on('blur', () => {
      if (!guideBlurArmed) return;
      setTimeout(() => {
        if (!guideWindows.length || !guideBlurArmed) return;
        const focused = guideWindows.some((g) => !g.win.isDestroyed() && g.win.isFocused());
        if (!focused) cancelGuide();
      }, 160);
    });
    win.on('closed', () => {
      guideWindows = guideWindows.filter((g) => g !== item);
    });
    return item;
  });
  guideWindows = created;
  guideBlurArmed = false;
  setTimeout(() => { guideBlurArmed = true; }, 400);
  guideTimer = setTimeout(() => cancelGuide(), 15000);
  const mood = activityMood(engine.phase, currentActivity);
  const ask = lineFresh('guideAsk', vars(), { avoid: bubble.text, meta });
  flashBubble(mood, ask, speechMs(ask, 'interactive'));
  broadcastState(false);
  return true;
}

function cancelGuide() {
  if (!guideWindows.length) return;
  closeGuideWindows();
  const mood = activityMood(engine.phase, currentActivity);
  const cancel = lineFresh('guideCancel', vars(), { avoid: bubble.text, meta });
  flashBubble(mood, cancel, speechMs(cancel, 'interactive'));
  broadcastState(false);
}

function walkToGuidedPoint(point, options = {}) {
  const duration = Number(options.duration) || 0;
  if (!mainWindow || mainWindow.isDestroyed() || shieldOpen || overlayOpen || dragState || roamInProgress) return false;
  const bounds = currentBounds();
  if (!bounds || !point) return false;
  const display = screen.getDisplayNearestPoint({ x: Math.round(point.x), y: Math.round(point.y) });
  const target = guideTargetFromPoint(point, { area: display.workArea, width: WIN_W, height: WIN_H });
  if (!target) return false;
  const dist = Math.hypot(target.x - bounds.x, target.y - bounds.y);
  const mood = activityMood(engine.phase, currentActivity);
  if (dist < 20) {
    if (petMotion.far || petMotion.scale !== 1) {
      petMotion = { walking: false, facing: petMotion.facing, scale: 1, far: false, back: false };
    }
    lastUserMoveAt = Date.now();
    const stay = lineFresh('guideStay', vars(), { avoid: bubble.text, meta });
    flashBubble(mood, stay, speechMs(stay, 'interactive'));
    broadcastState(false);
    return true;
  }
  const ms = duration > 0 ? duration : Math.round(Math.min(4200, Math.max(1600, (dist / WALK_SPEED) * 1000)));
  const go = lineFresh('guideGo', vars(), { avoid: bubble.text, meta });
  flashBubble(mood, go, speechMs(go, 'interactive'));
  return animateWindowTo(target, {
    duration: ms,
    endScale: 1,
    far: false,
    walk: true,
    back: false,
    holdAuto: true,
    announce: null,
  });
}

function handleGuidePick(senderId, payload) {
  const item = guideWindows.find((g) => !g.win.isDestroyed() && g.win.webContents.id === senderId);
  if (!item) return;
  const px = Number(payload && payload.x);
  const py = Number(payload && payload.y);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const point = { x: Math.round(item.bounds.x + px), y: Math.round(item.bounds.y + py) };
  closeGuideWindows();
  walkToGuidedPoint(point);
}

function handleHandTap() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (guideWindows.length || shieldOpen || overlayOpen || dragState || roamInProgress || flow || isSleepingNow()) {
    petClick();
    return;
  }
  openGuide();
}

function onWindowUpdate(win) {
  if (isDemo) return;
  lastWindow = win;
  const now = Date.now();
  evaluateGuard(now);
  refreshBubble(now);
  if (
    config.roamEnabled &&
    !roamInProgress &&
    !dragState &&
    !shieldOpen &&
    !overlayOpen &&
    !guideWindows.length &&
    ['idle', 'focusing', 'break'].includes(engine.phase)
  ) {
    const soon = now + 2500;
    bigCheckAt = soon;
    if (petMotion.far && (!nextRoamAt || nextRoamAt > soon)) nextRoamAt = soon;
  }
  broadcastState(false);
}

function startMonitor() {
  if (isDemo) {
    monitorConnected = true;
    lastWindow = { hwnd: '0', pid: 0, process: 'Qoder CN', title: 'Qoder CN' };
    return;
  }
  monitor = new WindowMonitor(helperPath, {
    onWindow: onWindowUpdate,
    onStatus: (connected) => {
      monitorConnected = connected;
      broadcastState(false);
    },
  });
  monitor.start();
}

function applyConfig(incoming) {
  const previousAuto = config.autoLaunch;
  const previousRoam = config.roamEnabled;
  const previousRhythm = config.rhythmEnabled !== false;
  const merged = sanitizeConfig({ ...config, ...(incoming || {}) });
  config = merged;
  if (config.autoLaunch !== previousAuto) applyAutoLaunch();
  if (!config.monitorEnabled) guard.reset();
  const now = Date.now();
  if (config.rhythmEnabled && !previousRhythm && buddy) {
    // 重新开启作息：从现在开始算衰减，不追究关闭期间没吃没睡的账
    buddy.decayAt = now;
    buddy.morningDay = buddyState ? buddyState.dayKey : buddy.morningDay;
    if (buddyState && buddyState.asleep) buddy.sleepAnnounced = buddyState.dayKey;
  }
  if (!config.rhythmEnabled && flow && (flow.kind === 'morning' || (flow.kind === 'selfOrder' && flow.phase === 'cue'))) {
    flow = null;
  }
  if (buddy) buddyState = rhythmStatus(now);
  if (!config.roamEnabled) {
    nextRoamAt = 0;
    nextStrollAt = 0;
    bigCheckAt = 0;
    stopRoamAnimation();
    if (petMotion.scale !== 1 || petMotion.far) {
      petMotion = { walking: false, facing: petMotion.facing, scale: 1, far: false, back: false };
    }
  } else if (!previousRoam) {
    scheduleNextRoam(Date.now());
  }
  syncPhoneBridge();
  saveNow();
  broadcastState(true);
  return config;
}

function registerIpc() {
  ipcMain.handle('buddy:get-state', () => makeSnapshot());
  ipcMain.handle('focus:start', (_event, payload) => startFocusSession(payload));
  ipcMain.handle('focus:pause', () => pauseFocus());
  ipcMain.handle('focus:resume', () => resumeFocus());
  ipcMain.handle('focus:abandon', () => abandonFocus());
  ipcMain.handle('break:start', () => startBreakSession());
  ipcMain.handle('break:skip', () => skipBreakSession());
  ipcMain.handle('done:dismiss', () => dismissDone());
  ipcMain.handle('feed:order', (_event, itemId) => orderFood(String(itemId || '')));
  ipcMain.handle('pet:click', () => { petClick(); return true; });
  ipcMain.handle('pet:hand-tap', () => { handleHandTap(); return true; });
  ipcMain.on('guide:pick', (event, payload) => { handleGuidePick(event.sender.id, payload); });
  ipcMain.on('guide:cancel', (event) => {
    if (guideWindows.some((item) => !item.win.isDestroyed() && item.win.webContents.id === event.sender.id)) cancelGuide();
  });
  ipcMain.handle('config:get', () => sanitizeConfig(config));
  ipcMain.handle('config:save', (_event, incoming) => applyConfig(incoming));
  ipcMain.handle('window:reset-position', () => { resetPosition(); return true; });
  ipcMain.handle('window:drag-start', (event) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return false;
    return beginUserDrag();
  });
  ipcMain.handle('window:drag-end', (event) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return false;
    return stopUserDrag();
  });
  ipcMain.on('ui:set-overlay', (event, open) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    overlayOpen = Boolean(open);
    if (overlayOpen) {
      stopRoamAnimation();
      if (dragState) stopUserDrag();
    } else {
      scheduleNextRoam(Date.now());
    }
  });
  ipcMain.on('ui:set-click-through', (event, ignore) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    const next = Boolean(ignore);
    if (next === ignoreMouse) return;
    ignoreMouse = next;
    mainWindow.setIgnoreMouseEvents(next, { forward: true });
  });

  ipcMain.handle('wardrobe:get', () => wardrobeView());
  ipcMain.handle('wardrobe:wear', (_event, id) => wearOutfit(String(id || '')));
  ipcMain.handle('wardrobe:set-auto', (_event, auto) => setAutoOutfit(Boolean(auto)));
  ipcMain.on('wardrobe:open', () => showPanel());
  ipcMain.on('wardrobe:close', () => {
    if (panelWin && !panelWin.isDestroyed()) panelWin.hide();
  });
  ipcMain.on('pet:context-menu', () => popupPetMenu());

  ipcMain.handle('shield:get-state', () => makeShieldState());
  ipcMain.handle('shield:return', () => { handleShieldReturn(); return true; });
  ipcMain.handle('shield:abandon', () => {
    const summary = handleShieldAbandon();
    return { ok: true, summary };
  });
}

function seedDemoStats(now) {
  const { dayKey, ensureDay } = require('./logic');
  const samples = [
    { offset: 6, seconds: 50 * 60, completed: 2, abandoned: 0, distractions: 1 },
    { offset: 5, seconds: 0, completed: 0, abandoned: 0, distractions: 0 },
    { offset: 4, seconds: 75 * 60, completed: 3, abandoned: 0, distractions: 2 },
    { offset: 3, seconds: 25 * 60, completed: 1, abandoned: 1, distractions: 3 },
    { offset: 2, seconds: 100 * 60, completed: 3, abandoned: 0, distractions: 1 },
    { offset: 1, seconds: 50 * 60, completed: 2, abandoned: 0, distractions: 4 },
    { offset: 0, seconds: 75 * 60, completed: 3, abandoned: 0, distractions: 2 },
  ];
  for (const sample of samples) {
    const stamp = now - sample.offset * 86400000;
    const day = ensureDay(engine.stats, dayKey(stamp));
    day.focusSeconds = sample.seconds;
    day.completed = sample.completed;
    day.abandoned = sample.abandoned;
    day.distractions = sample.distractions;
    const tasks = ['精读 E1 论文 Method 部分', '推导 Strassen 复杂度', '复习概率论第 4 章', '整理实验数据'];
    day.sessions = [];
    for (let i = 0; i < sample.completed; i += 1) {
      day.sessions.push({ task: tasks[(i + sample.offset) % tasks.length], seconds: 25 * 60, startedAt: stamp + i * 3600000, status: 'completed' });
    }
  }
}

function revealDockInDemo(delayMs = 900) {
  setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents
      .executeJavaScript('window.__buddyDemo && window.__buddyDemo.revealDock ? (window.__buddyDemo.revealDock(), true) : false')
      .catch(() => {});
  }, delayMs);
}

function demoHoldBubble(mood = 'idle', text = '') {
  flashBubble(mood, text || line('idleAmbient', vars(), { random: () => 0 }), 60000);
}

function runDemo(forcedName) {
  if (!isDemo || !engine) return;
  const now = Date.now();
  const task = '精读 E1 论文 Method 部分';
  const name = forcedName || demoName || 'idle';
  engine = new FocusEngine({});
  guard.reset();
  bioToken += 1;
  bioState = null;
  nextBioAt = 0;
  nextCheerAspire = true;
  nextAmbientAt = 0;
  currentActivity = 'idle';
  nextActivityAt = 0;
  nextRoamAt = 0;
  nextStrollAt = 0;
  bigCheckAt = 0;
  stopRoamAnimation();
  if (dragState) stopUserDrag();
  closeGuideWindows();
  overlayOpen = false;
  flow = null;
  nextEyeMassageAt = 0;
  nextSelfOrderAt = 0;
  rhythmOverride = { asleep: false, tired: false, hungry: false };
  buddy = normalizeBuddy(null, now, { ...config, rhythmEnabled: true }, () => 0.5);
  buddyState = rhythmStatus(now);
  if (buddyState) {
    buddy.morningDay = buddyState.dayKey;
    buddy.sleepAnnounced = buddyState.dayKey;
  }
  uiState.buddy = buddy;
  petMotion = { walking: false, facing: 'right', scale: 1, far: false, back: false };
  hideBubble(now);

  if (name === 'idle') {
    demoHoldBubble();
  } else if (name === 'setup') {
    demoHoldBubble();
    openPanel('setup', { task, minutes: 25 });
  } else if (name === 'stats') {
    seedDemoStats(now);
    demoHoldBubble();
    openPanel('stats');
  } else if (name === 'settings') {
    demoHoldBubble();
    openPanel('settings');
  } else if (name === 'settingsrhythm') {
    demoHoldBubble();
    openPanel('settings', { section: 'rhythm' });
  } else if (name === 'phonesheet') {
    config.phoneGuardEnabled = true;
    syncPhoneBridge();
    demoHoldBubble();
    openPanel('settings', { section: 'phone' });
  } else if (name === 'phonelock') {
    config.phoneGuardEnabled = true;
    syncPhoneBridge();
    startFocusSession({ task, minutes: 25, mode: 'strict' });
    hideBubble(Date.now());
    setTimeout(() => handlePhoneEvent('locked', { at: Date.now() }), 1500);
    broadcastState(true);
  } else if (name === 'break') {
    currentActivity = 'rest';
    engine.startBreak(config.breakMinutes);
    if (engine.breakInfo) engine.breakInfo.endsAt = Date.now() + 4 * 60000 + 37000;
    flashBubble('rest', line('breakStart', vars(), { random: () => 0 }), 60000);
    broadcastState(true);
  } else if (name === 'desk') {
    startFocusSession({ task, minutes: 25, mode: 'strict' });
    engine.session.elapsedMs = 8 * 60000 + 18000;
    engine.session.runningSince = Date.now();
    flashBubble('deskRead', line('deskReadAmbient', vars(), { random: () => 0 }), 60000);
    broadcastState(true);
  } else if (name === 'eyemassage') {
    startFocusSession({ task, minutes: 25, mode: 'strict' });
    engine.session.elapsedMs = 12 * 60000;
    engine.session.runningSince = Date.now();
    currentActivity = 'eyeMassage';
    flow = { kind: 'eyeMassage', until: now + 60000 };
    flashBubble('eyeMassage', line('eyeMassageStart', vars(), { random: () => 0 }), 60000);
  } else if (name === 'deskwalk') {
    startFocusSession({ task, minutes: 25, mode: 'strict' });
    hideBubble(Date.now());
    const area = screen.getPrimaryDisplay().workArea;
    animateWindowTo({ x: area.x + 30, y: area.y + area.height - WIN_H }, {
      duration: 9000,
      endScale: farScaleForCoverage(0),
      far: true,
      walk: true,
      back: true,
      announce: 'far',
    });
  } else if (name === 'deskfar') {
    startFocusSession({ task, minutes: 25, mode: 'strict' });
    hideBubble(Date.now());
    goFarNow({ immediate: true });
  } else if (name === 'stretch') {
    engine.startBreak(config.breakMinutes);
    flow = { kind: 'breakIntro', step: 'stretch', until: now + 60000 };
    flashBubble('stretch', line('breakStretch', vars(), { random: () => 0 }), 60000);
  } else if (name === 'drink') {
    engine.startBreak(config.breakMinutes);
    flow = { kind: 'breakIntro', step: 'drink', until: now + 60000 };
    flashBubble('drink', line('breakDrink', vars(), { random: () => 0 }), 60000);
  } else if (name === 'wake') {
    flow = { kind: 'morning', step: 'wake', until: now + 60000 };
    flashBubble('stretch', line('wakeUp', vars(), { random: () => 0 }), 60000);
  } else if (name === 'wash') {
    flow = { kind: 'morning', step: 'wash', until: now + 60000 };
    flashBubble('wash', line('washUp', vars(), { random: () => 0 }), 60000);
  } else if (name === 'sleep') {
    rhythmOverride = { asleep: true, tired: false, hungry: false };
    buddyState = rhythmStatus(now);
    flashBubble('sleep', line('sleepStart', vars(), { random: () => 0 }), 60000);
  } else if (name === 'tired') {
    rhythmOverride = { asleep: false, tired: true, hungry: false, satiety: 42, energy: 32 };
    buddyState = rhythmStatus(now);
    flashBubble('idle', line('tiredAmbient', vars(), { random: () => 0 }), 60000);
  } else if (name === 'feed' || name === 'feedpanel') {
    demoHoldBubble();
    openPanel('feed');
  } else if (name === 'feedhungry') {
    rhythmOverride = { asleep: false, tired: false, hungry: true, satiety: 16, energy: 46 };
    buddyState = rhythmStatus(now);
    flashBubble('idle', line('orderStart', vars(), { random: () => 0 }), 60000);
    openPanel('feed');
  } else if (name === 'feeddrink' || name === 'feedbowl' || name === 'feedsnack' || name.startsWith('feed:')) {
    const itemId = name.startsWith('feed:')
      ? name.slice(5)
      : (name === 'feeddrink' ? 'tea' : (name === 'feedbowl' ? 'noodles' : 'osmanthus'));
    orderFood(itemId);
  } else if (name === 'selforder') {
    setTimeout(() => {
      if (!isDemo) return;
      startSelfOrderFlow(Date.now(), { trigger: 'hungry', resumeFocus: false });
    }, 900);
  } else if (name === 'morning') {
    buddy.morningDay = '';
  } else if (['read', 'think', 'meditate', 'wipe'].includes(name)) {
    setActivity(name);
    speakAmbientNow(now, { holdMs: 60000 });
    broadcastState(true);
  } else if (name === 'rotate') {
    currentActivity = 'read';
    const intro = line('readAmbient', vars(), { random: () => 0 });
    flashBubble('read', intro, speechMs(intro, 'ambient'));
    nextActivityAt = now + 1500;
    nextAmbientAt = now + 1800;
    broadcastState(true);
  } else if (name === 'dock') {
    demoHoldBubble();
    revealDockInDemo(900);
    broadcastState(true);
  } else if (name === 'bio') {
    startBioDemo(now);
  } else if (name === 'bioflow') {
    tellBioNow();
  } else if (name === 'bioforeign') {
    startBioTelling(now, { manual: true, onlyId: 'marie-curie' });
  } else if (name === 'biohistory') {
    startBioTelling(now, { manual: true, onlyId: 'simaqian' });
  } else if (name === 'aspire') {
    startFocusSession({ task, minutes: 25, mode: 'strict' });
    engine.session.elapsedMs = 8 * 60000 + 18000;
    engine.session.runningSince = Date.now();
    nextAmbientAt = 0;
    flashBubble('cheer', line('focusAspire', vars(), { random: () => 0 }), 60000);
  } else if (name === 'far' || name === 'fardock') {
    demoHoldBubble();
    goFarNow({ immediate: true });
    if (name === 'fardock') revealDockInDemo(900);
    broadcastState(true);
  } else if (name === 'biofar') {
    goFarNow({ immediate: true });
    startBioTelling(now, { manual: false, onlyId: 'qian-xuesen' });
    broadcastState(true);
  } else if (name === 'farambient') {
    goFarNow({ immediate: true });
    hideBubble(Date.now());
    nextAmbientAt = Date.now() + 1200;
    broadcastState(true);
  } else if (name === 'walkaway') {
    demoHoldBubble();
    const area = screen.getPrimaryDisplay().workArea;
    animateWindowTo({ x: area.x, y: area.y + area.height - WIN_H }, {
      duration: 9000,
      endScale: farScaleForCoverage(0),
      far: true,
      walk: true,
      back: true,
      announce: 'far',
    });
    broadcastState(true);
  } else if (name === 'guide') {
    demoHoldBubble();
    handleHandTap();
  } else if (name === 'guidepick') {
    demoHoldBubble();
    const area = screen.getPrimaryDisplay().workArea;
    if (openGuide()) {
      const picked = { x: 360, y: Math.round(area.height * 0.62) };
      setTimeout(() => {
        const item = guideWindows[0];
        if (!item || item.win.isDestroyed()) return;
        handleGuidePick(item.win.webContents.id, picked);
      }, 1800);
    }
  } else if (name === 'guidego') {
    demoHoldBubble();
    const area = screen.getPrimaryDisplay().workArea;
    walkToGuidedPoint({ x: area.x + 360, y: area.y + Math.round(area.height * 0.62) }, { duration: 9000 });
    broadcastState(true);
  } else if (name === 'stroll') {
    demoHoldBubble();
    strollNow({ duration: 4200 });
    broadcastState(true);
  } else if (name === 'roam') {
    demoHoldBubble();
    roamNow({ immediate: true, announce: false });
    broadcastState(true);
  } else if (name === 'focusquiet') {
    startFocusSession({ task, minutes: 25, mode: 'strict' });
    hideBubble(Date.now());
    nextActivityAt = Date.now() + 1200;
    nextAmbientAt = Date.now() + 2600;
    broadcastState(true);
  } else if (['focus', 'warn', 'shield', 'done', 'cheer'].includes(name)) {
    startFocusSession({ task, minutes: 25, mode: 'strict' });
    nextAmbientAt = 0;
    if (name === 'done') {
      engine.session.elapsedMs = engine.session.plannedMs - 1000;
      engine.session.runningSince = Date.now() - 1000;
      const ev = engine.tick(Date.now());
      if (ev) handleEngineEvent(ev, Date.now());
      bubble.text = line('complete', vars(), { random: () => 0 });
      bubble.until = Date.now() + 60000;
      broadcastState(true);
      return;
    }
    engine.session.elapsedMs = 8 * 60000 + 18000;
    engine.session.runningSince = Date.now();
    const fakeInfo = {
      process: 'msedge',
      title: '【4K】演唱会全程 - 哔哩哔哩_bilibili',
      hwnd: '0',
      reason: '娱乐内容「bilibili」',
      matched: 'bilibili',
      category: 'title',
      detectedAt: Date.now(),
    };
    if (name === 'focus') {
      bubble = { mood: 'deskRead', text: '我在旁边看书，你继续。', updatedAt: Date.now(), until: Date.now() + 60000, kind: 'sticky', phase: 'focusing' };
      broadcastState(true);
    } else if (name === 'warn') {
      engine.recordDistraction('warning', true);
      guard.lastDistraction = fakeInfo;
      flashBubble('stern', line('warning', vars({ reason: fakeInfo.reason }), { random: () => 0 }), 60000);
      broadcastState(true);
    } else if (name === 'shield') {
      engine.recordDistraction('warning', true);
      engine.recordDistraction('shield', false);
      guard.lastDistraction = fakeInfo;
      openShield(fakeInfo, Date.now());
    }
  }
  broadcastState(true);
}

// ---- 截图验证（--shot <dir>） ----

async function runShots() {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  fs.mkdirSync(shotDir, { recursive: true });
  if (mainWindow.webContents.isLoading()) {
    await new Promise((resolve) => mainWindow.webContents.once('did-finish-load', resolve));
  }
  await wait(900);
  const snapMain = async (file) => {
    const image = await mainWindow.webContents.capturePage();
    fs.writeFileSync(path.join(shotDir, file), image.toPNG());
  };
  const closeSheet = async () => {
    await mainWindow.webContents
      .executeJavaScript("(() => { const b = document.getElementById('sheet-close'); if (b) b.click(); return true; })()")
      .catch(() => {});
    await wait(450);
  };

  runDemo('idle');
  await wait(500);

  for (const o of wardrobe.OUTFITS) {
    wardrobeState = wardrobe.wear(wardrobeState, o.id);
    uiState.wardrobe = wardrobeState;
    demoHoldBubble('idle', '换一件，也算换一份心情。');
    broadcastState(true);
    await wait(520);
    await snapMain(`pet-${o.id}.png`);
  }
  wardrobeState = wardrobe.normalizeState({ mode: 'weekly' });
  uiState.wardrobe = wardrobeState;
  lastDayKey = wardrobe.dayKey(new Date());

  runDemo('dock');
  await wait(1700);
  await snapMain('pet-dock.png');

  runDemo('desk');
  await wait(700);
  await snapMain('pet-focus.png');

  for (const o of wardrobe.OUTFITS) {
    wardrobeState = wardrobe.wear(wardrobeState, o.id);
    uiState.wardrobe = wardrobeState;
    demoHoldBubble('deskRead', '换一件，也算换一份心情。');
    broadcastState(true);
    await wait(520);
    await snapMain(`desk-${o.id}.png`);
  }
  wardrobeState = wardrobe.normalizeState({ mode: 'weekly' });
  uiState.wardrobe = wardrobeState;
  lastDayKey = wardrobe.dayKey(new Date());

  runDemo('feed:noodles');
  await wait(900);
  await snapMain('pet-eat.png');
  for (const o of wardrobe.OUTFITS) {
    wardrobeState = wardrobe.wear(wardrobeState, o.id);
    uiState.wardrobe = wardrobeState;
    demoHoldBubble('eatBowl', '换一件，也算换一份心情。');
    broadcastState(true);
    await wait(520);
    await snapMain(`eat-${o.id}.png`);
  }
  wardrobeState = wardrobe.normalizeState({ mode: 'weekly' });
  uiState.wardrobe = wardrobeState;
  lastDayKey = wardrobe.dayKey(new Date());

  // 进食骨骼剪纸（eatBowl × shirt-ivory）：重开一轮进食，定格挑面循环关键帧 + 实时播放冒烟
  wardrobeState = wardrobe.wear(wardrobeState, 'shirt-ivory');
  uiState.wardrobe = wardrobeState;
  runDemo('feed:noodles');
  await wait(760);
  await snapMain('eatrig-bowl-live.png');
  for (const [ms, file] of [
    [0, 'eatrig-bowl-00-rest'],
    [420, 'eatrig-bowl-04-lift'],
    [720, 'eatrig-bowl-07-up'],
    [1060, 'eatrig-bowl-11-pull'],
    [1450, 'eatrig-bowl-15-shake'],
    [1850, 'eatrig-bowl-18-hold'],
    [2080, 'eatrig-bowl-21-fall'],
  ]) {
    await mainWindow.webContents.executeJavaScript(`window.__eatRigPreview(${ms})`).catch(() => {});
    await wait(240);
    await snapMain(`${file}.png`);
  }
  // 挑面循环逐帧（README 动图用）：一周期 2600ms，每 100ms 定格一帧
  for (let ms = 0; ms <= 2500; ms += 100) {
    await mainWindow.webContents.executeJavaScript(`window.__eatRigPreview(${ms})`).catch(() => {});
    await wait(80);
    await snapMain(`eatseq-${String(ms).padStart(4, '0')}.png`);
  }
  const eatProbe = "(() => { const w = document.getElementById('pet-wrap'); const r = document.getElementById('eat-rig'); const a = document.getElementById('eat-rig-arm'); const n = document.getElementById('eat-rig-noodles'); return { on: w.classList.contains('eat-rig-on'), scene: w.dataset.scene, w: r.style.width, h: r.style.height, arm: a.style.transform, noodles: n.style.transform, rig: r.style.transform }; })()";
  runDemo('feed:noodles');
  await wait(700);
  const eatP1 = await mainWindow.webContents.executeJavaScript(eatProbe).catch(() => null);
  await wait(330);
  const eatP2 = await mainWindow.webContents.executeJavaScript(eatProbe).catch(() => null);
  console.log('eatrig live p1:', JSON.stringify(eatP1), 'p2:', JSON.stringify(eatP2));
  runDemo('idle');
  await wait(500);
  const eatOff = await mainWindow.webContents.executeJavaScript(eatProbe).catch(() => null);
  console.log('eatrig off:', JSON.stringify(eatOff));
  wardrobeState = wardrobe.normalizeState({ mode: 'weekly' });
  uiState.wardrobe = wardrobeState;
  lastDayKey = wardrobe.dayKey(new Date());

  runDemo('warn');
  await wait(700);
  await snapMain('pet-warn.png');

  runDemo('sleep');
  await wait(600);
  await snapMain('pet-sleep.png');

  // 伸懒腰骨骼剪纸：shirt-ivory 定格时间线关键帧逐个截图，其余各套各定格一张保持帧
  wardrobeState = wardrobe.wear(wardrobeState, 'shirt-ivory');
  uiState.wardrobe = wardrobeState;
  runDemo('stretch');
  await wait(600);
  for (const [ms, file] of [
    [0, 'rig-stretch-00-fadein'],
    [70, 'rig-stretch-007-fade'],
    [420, 'rig-stretch-04-raise'],
    [1230, 'rig-stretch-12-push'],
    [1800, 'rig-stretch-18-hold'],
    [2700, 'rig-stretch-27-release'],
    [2980, 'rig-stretch-30-fadeout'],
  ]) {
    await mainWindow.webContents.executeJavaScript(`window.__rigPreview(${ms})`).catch(() => {});
    await wait(260);
    await snapMain(`${file}.png`);
  }
  // 伸懒腰逐帧（README 动图用）：一周期 3600ms，0..3500 每 90ms 定格一帧（末尾已淡回立绘）
  for (let ms = 0; ms <= 3500; ms += 90) {
    await mainWindow.webContents.executeJavaScript(`window.__rigPreview(${ms})`).catch(() => {});
    await wait(80);
    await snapMain(`rigseq-${String(ms).padStart(4, '0')}.png`);
  }
  for (const o of wardrobe.OUTFITS) {
    if (o.id === 'shirt-ivory') continue;
    wardrobeState = wardrobe.wear(wardrobeState, o.id);
    uiState.wardrobe = wardrobeState;
    demoHoldBubble('stretch', '换一件，也算换一份心情。');
    broadcastState(true);
    await wait(400);
    await mainWindow.webContents.executeJavaScript('window.__rigPreview(1800)').catch(() => {});
    await wait(420);
    await snapMain(`rig-outfit-${o.id}.png`);
  }
  wardrobeState = wardrobe.normalizeState({ mode: 'weekly' });
  uiState.wardrobe = wardrobeState;
  lastDayKey = wardrobe.dayKey(new Date());

  // 实时播放冒烟：先回 idle 清掉定格（poseKey 才会变），再触发伸懒腰，采样中途与收尾；sweatshirt-mist 再跑一轮
  const rigProbe = "(() => { const r = document.getElementById('pose-rig'); const a = document.getElementById('rig-arm-l'); return { on: document.getElementById('pet-wrap').classList.contains('rig-on'), op: r.style.opacity, w: r.style.width, h: r.style.height, arm: a.style.transform }; })()";
  for (const id of ['shirt-ivory', 'sweatshirt-mist']) {
    wardrobeState = wardrobe.wear(wardrobeState, id);
    uiState.wardrobe = wardrobeState;
    broadcastState(true);
    await wait(250);
    runDemo('idle');
    await wait(350);
    runDemo('stretch');
    await wait(700);
    const rigMid = await mainWindow.webContents.executeJavaScript(rigProbe).catch(() => null);
    await wait(3400);
    const rigEnd = await mainWindow.webContents.executeJavaScript(rigProbe).catch(() => null);
    await wait(1000);
    const rigAgain = await mainWindow.webContents.executeJavaScript(rigProbe).catch(() => null);
    console.log(`rig live ${id} mid:`, JSON.stringify(rigMid), 'end:', JSON.stringify(rigEnd), 'replay:', JSON.stringify(rigAgain));
  }
  wardrobeState = wardrobe.normalizeState({ mode: 'weekly' });
  uiState.wardrobe = wardrobeState;
  lastDayKey = wardrobe.dayKey(new Date());

  runDemo('bio');
  await wait(900);
  await snapMain('pet-bio.png');

  runDemo('far');
  await wait(700);
  await snapMain('pet-far.png');

  for (const [scenario, file] of [
    ['setup', 'sheet-setup.png'],
    ['stats', 'sheet-stats.png'],
    ['feed', 'sheet-feed.png'],
    ['settings', 'sheet-settings.png'],
    ['settingsrhythm', 'sheet-settings-rhythm.png'],
    ['phonesheet', 'sheet-settings-phone.png'],
  ]) {
    runDemo(scenario);
    await wait(scenario === 'stats' ? 800 : 700);
    await snapMain(file);
    await closeSheet();
  }

  runDemo('shield');
  await wait(2400);
  const shieldWin = shieldWindows[0];
  if (shieldWin && !shieldWin.isDestroyed() && !shieldWin.webContents.isDestroyed()) {
    fs.writeFileSync(path.join(shotDir, 'shield.png'), (await shieldWin.webContents.capturePage()).toPNG());
  }
  closeShieldWindows();
  shieldOpen = false;
  shieldInfo = null;

  runDemo('idle');
  showPanel();
  if (panelWin && panelWin.webContents.isLoading()) {
    await new Promise((resolve) => panelWin.webContents.once('did-finish-load', resolve));
  }
  await wait(900);
  if (panelWin && !panelWin.isDestroyed()) {
    fs.writeFileSync(path.join(shotDir, 'panel.png'), (await panelWin.webContents.capturePage()).toPNG());
  }
  console.log('shots written to', shotDir);
}

function quitApp() {
  if (appQuitting) return;
  appQuitting = true;
  stopRoamAnimation();
  if (dragState) stopUserDrag();
  closeGuideWindows();
  saveNow();
  if (phoneBridge) phoneBridge.stop();
  if (monitor) monitor.stop();
  if (shieldWindows.length) {
    closingShield = true;
    closeShieldWindows();
  }
  app.quit();
}

function main() {
  app.on('second-instance', () => showMain());
  app.on('before-quit', () => {
    appQuitting = true;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    saveNow();
    if (phoneBridge) phoneBridge.stop();
    if (monitor) monitor.stop();
  });
  app.on('window-all-closed', () => {
    // Keep running in the tray until the user explicitly quits.
  });

  app.whenReady().then(() => {
    userDataDir = app.getPath('userData');
    persisted = loadState(userDataDir);
    config = sanitizeConfig(persisted.config);
    meta = normalizeMeta(persisted.meta);
    cachedBios = loadBioCache();
    engine = new FocusEngine({ data: persisted.engine });
    const startedAt = Date.now();
    buddy = normalizeBuddy(persisted.ui && persisted.ui.buddy ? persisted.ui.buddy : null, startedAt, config);
    buddyState = rhythmStatus(startedAt);
    uiState = {
      windowBounds: persisted.ui && persisted.ui.windowBounds ? persisted.ui.windowBounds : null,
      lastTask: persisted.ui && typeof persisted.ui.lastTask === 'string' ? persisted.ui.lastTask : '',
      phoneToken: persisted.ui && isValidToken(persisted.ui.phoneToken) ? persisted.ui.phoneToken : makeToken(),
      buddy,
      wardrobe: wardrobe.normalizeState(persisted.ui && persisted.ui.wardrobe),
    };
    wardrobeState = uiState.wardrobe;
    lastDayKey = wardrobe.dayKey(new Date(startedAt));
    loadAnimationsManifest();
    initBubble(startedAt);

    registerIpc();
    createMainWindow();
    createTray();
    startMonitor();
    applyAutoLaunch();

    setInterval(onTick, TICK_MS);
    if (exitAfterMs > 0) {
      demoExitTimer = setTimeout(() => quitApp(), exitAfterMs);
    }
    if (shotDir) {
      setTimeout(() => {
        runShots()
          .catch((error) => { console.error(error); process.exitCode = 1; })
          .finally(() => quitApp());
      }, 800);
    }
  });
}

if (!isDemo && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  main();
}
