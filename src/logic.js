'use strict';

const MODES = ['gentle', 'strict', 'lockdown'];

const DEFAULT_ALLOWED_PROCESSES = [
  'qoder cn', 'qoder', 'code', 'cursor', 'windsurf', 'devenv',
  'pycharm64', 'idea64', 'clion64', 'webstorm64', 'goland64', 'rider64', 'studio64',
  'zotero', 'acrobat', 'acrord32', 'winword', 'excel', 'powerpnt',
  'wps', 'et', 'wpp', 'notepad', 'notepad++', 'obsidian', 'notion', 'logseq', 'typora',
  'windowsterminal', 'powershell', 'pwsh', 'cmd', 'wt',
  'matlab', 'rstudio', 'rterm', 'stata', 'stata-mp', 'stata-se', 'jupyter', 'jupyter-lab',
  'explorer', 'taskmgr',
];

const DEFAULT_BLOCKED_PROCESSES = [
  'steam', 'epicgameslauncher', 'wegame', 'leagueclient', 'leagueclientux', 'league of legends',
  'genshinimpact', 'yuanshen', 'starrail', 'zenlesszonezero', 'bh3', 'valorant', 'cs2', 'dota2',
  'bilibili', '哔哩哔哩', 'douyin', 'tiktok', 'kuaishou', 'iqiyi', 'qyclient', 'youku',
  'qqmusic', 'cloudmusic', 'spotify', 'kugou', 'minecraft', 'roblox',
];

const DEFAULT_BLOCKED_KEYWORDS = [
  'bilibili', '哔哩哔哩', 'youtube', '抖音', 'douyin', 'tiktok', '快手', '微博', 'weibo',
  '小红书', 'xiaohongshu', '爱奇艺', 'iqiyi', '腾讯视频', '优酷', 'youku', 'netflix', 'twitch',
  '虎牙直播', '斗鱼', '原神', '星穹铁道', '崩坏：星穹铁道', '绝区零', '英雄联盟', 'league of legends',
  '王者荣耀', '和平精英', '无畏契约', 'valorant', 'dota 2', '反恐精英', 'cs2', '蛋仔派对',
  '我的世界', 'minecraft', 'roblox', 'steam', 'reddit', 'instagram', 'facebook', 'pinterest',
  '贴吧', 'qq音乐', '网易云音乐', '酷狗音乐', 'spotify', '植物大战僵尸', '黑神话', '艾尔登法环',
];

const DEFAULT_WHITELIST_KEYWORDS = [
  '网课', '教程', '课程', '公开课', 'lecture', 'tutorial', '算法', '论文', 'leetcode', '考研',
  '数学', '机器学习', '深度学习', '强化学习', '编程', '代码', '复习', '讲座', '学术', '文献', '阅读',
];

const DEFAULT_CONFIG = {
  callName: '嘿',
  mode: 'strict',
  focusMinutes: 25,
  breakMinutes: 5,
  gentleSeconds: 4,
  escalateSeconds: 7,
  soundEnabled: true,
  monitorEnabled: true,
  autoLaunch: false,
  roamEnabled: true,
  phoneGuardEnabled: false,
  phoneGuardSeconds: 4,
  rhythmEnabled: true,
  wakeTime: '06:00',
  mealGapHours: 6,
  tiredTime: '22:00',
  allowedProcesses: DEFAULT_ALLOWED_PROCESSES,
  blockedProcesses: DEFAULT_BLOCKED_PROCESSES,
  blockedKeywords: DEFAULT_BLOCKED_KEYWORDS,
  whitelistKeywords: DEFAULT_WHITELIST_KEYWORDS,
};

const OWN_PROCESSES = ['qoderbuddy', 'electron'];

function normalizeProcess(value) {
  return String(value || '').trim().toLowerCase().replace(/\.exe$/, '');
}

function normalizeClock(value, fallback) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return fallback;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function normalizeList(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map((item) => String(item || '').trim().toLowerCase()).filter(Boolean))];
}

function sanitizeConfig(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const merged = { ...DEFAULT_CONFIG };
  if (typeof raw.callName === 'string' && raw.callName.trim()) merged.callName = raw.callName.trim().slice(0, 12);
  if (MODES.includes(raw.mode)) merged.mode = raw.mode;
  if (Number.isFinite(Number(raw.focusMinutes))) merged.focusMinutes = clamp(Math.round(Number(raw.focusMinutes)), 1, 180);
  if (Number.isFinite(Number(raw.breakMinutes))) merged.breakMinutes = clamp(Math.round(Number(raw.breakMinutes)), 1, 30);
  if (Number.isFinite(Number(raw.gentleSeconds))) merged.gentleSeconds = clamp(Number(raw.gentleSeconds), 2, 20);
  if (Number.isFinite(Number(raw.escalateSeconds))) merged.escalateSeconds = clamp(Number(raw.escalateSeconds), 3, 30);
  merged.soundEnabled = raw.soundEnabled !== false;
  merged.monitorEnabled = raw.monitorEnabled !== false;
  merged.autoLaunch = raw.autoLaunch === true;
  merged.roamEnabled = raw.roamEnabled !== false;
  merged.phoneGuardEnabled = raw.phoneGuardEnabled === true;
  if (Number.isFinite(Number(raw.phoneGuardSeconds))) merged.phoneGuardSeconds = clamp(Math.round(Number(raw.phoneGuardSeconds)), 2, 30);
  merged.rhythmEnabled = raw.rhythmEnabled !== false;
  merged.wakeTime = normalizeClock(raw.wakeTime, '06:00');
  merged.tiredTime = normalizeClock(raw.tiredTime, '22:00');
  if (Number.isFinite(Number(raw.mealGapHours))) merged.mealGapHours = clamp(Math.round(Number(raw.mealGapHours)), 3, 8);
  merged.allowedProcesses = normalizeList(Array.isArray(raw.allowedProcesses) ? raw.allowedProcesses : DEFAULT_ALLOWED_PROCESSES);
  merged.blockedProcesses = normalizeList(Array.isArray(raw.blockedProcesses) ? raw.blockedProcesses : DEFAULT_BLOCKED_PROCESSES);
  merged.blockedKeywords = normalizeList(Array.isArray(raw.blockedKeywords) ? raw.blockedKeywords : DEFAULT_BLOCKED_KEYWORDS);
  merged.whitelistKeywords = normalizeList(Array.isArray(raw.whitelistKeywords) ? raw.whitelistKeywords : DEFAULT_WHITELIST_KEYWORDS);
  return merged;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function classifyWindow(win, configInput) {
  const config = configInput && configInput.blockedKeywords ? configInput : sanitizeConfig(configInput);
  const processName = normalizeProcess(win && win.process);
  const rawTitle = String((win && win.title) || '').trim();
  const title = rawTitle.toLowerCase();
  const base = { process: processName, title: rawTitle, hwnd: win && win.hwnd ? String(win.hwnd) : '' };

  if (!processName && !title) return { ...base, distraction: false, category: 'empty' };
  if (OWN_PROCESSES.includes(processName) || rawTitle.includes('阿楷的摸鱼警报')) {
    return { ...base, distraction: false, category: 'self' };
  }

  const allowed = normalizeList(config.allowedProcesses);
  if (allowed.includes(processName)) return { ...base, distraction: false, category: 'study' };

  const blockedProc = normalizeList(config.blockedProcesses).find((item) => item === processName) || null;
  const keywordList = normalizeList(config.blockedKeywords);
  const blockedKey = keywordList.find((item) => title.includes(item)) || null;
  // Some clients (e.g. 哔哩哔哩.exe) open video windows whose titles omit the site name;
  // matching keywords against the process name keeps them covered, including saved configs
  // that predate the process entry.
  const blockedProcKey = processName ? (keywordList.find((item) => processName.includes(item)) || null) : null;
  const whitelistKey = normalizeList(config.whitelistKeywords).find((item) => title.includes(item)) || null;

  if ((blockedProc || blockedKey || blockedProcKey) && whitelistKey) {
    return { ...base, distraction: false, category: 'study', matched: whitelistKey, reason: `学习白名单「${whitelistKey}」` };
  }
  if (blockedProc || blockedProcKey) {
    const matched = blockedProc || blockedProcKey;
    return { ...base, distraction: true, category: 'process', matched, reason: `娱乐进程「${matched}」` };
  }
  if (blockedKey) {
    return { ...base, distraction: true, category: 'title', matched: blockedKey, reason: `娱乐内容「${blockedKey}」` };
  }
  return { ...base, distraction: false, category: 'neutral' };
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function dayKey(timestamp) {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function emptyDay() {
  return { focusSeconds: 0, completed: 0, abandoned: 0, distractions: 0, sessions: [] };
}

function ensureDay(stats, key) {
  if (!stats.daily || typeof stats.daily !== 'object') stats.daily = {};
  if (!stats.daily[key]) stats.daily[key] = emptyDay();
  const day = stats.daily[key];
  if (!Array.isArray(day.sessions)) day.sessions = [];
  for (const field of ['focusSeconds', 'completed', 'abandoned', 'distractions']) {
    if (!Number.isFinite(day[field])) day[field] = 0;
  }
  return day;
}

function recentDays(stats, now, count = 7) {
  const result = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const stamp = now - i * 86400000;
    const key = dayKey(stamp);
    const day = stats.daily && stats.daily[key] ? stats.daily[key] : emptyDay();
    const d = new Date(stamp);
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    result.push({
      key,
      label: i === 0 ? '今天' : `周${weekdays[d.getDay()]}`,
      shortDate: `${d.getMonth() + 1}/${d.getDate()}`,
      focusSeconds: day.focusSeconds || 0,
      completed: day.completed || 0,
      abandoned: day.abandoned || 0,
      distractions: day.distractions || 0,
    });
  }
  return result;
}

class FocusEngine {
  constructor(options = {}) {
    this.clock = options.clock || Date.now;
    const data = options.data && typeof options.data === 'object' ? options.data : {};
    this.phase = ['idle', 'focusing', 'paused', 'break', 'done'].includes(data.phase) ? data.phase : 'idle';
    this.session = data.session && typeof data.session === 'object' ? data.session : null;
    this.breakInfo = data.breakInfo && typeof data.breakInfo === 'object' ? data.breakInfo : null;
    this.lastCompleted = data.lastCompleted || null;
    this.lastAbandoned = data.lastAbandoned || null;
    this.stats = data.stats && typeof data.stats === 'object' ? data.stats : { daily: {} };
    if (!this.stats.daily) this.stats.daily = {};

    if (this.phase === 'break' && !this.breakInfo) this.phase = 'idle';
    if ((this.phase === 'focusing' || this.phase === 'paused') && !this.session) this.phase = 'idle';
    if (this.phase === 'break') {
      this.session = null;
    }
    if (this.session) {
      if (!Number.isFinite(this.session.elapsedMs)) this.session.elapsedMs = 0;
      if (!Number.isFinite(this.session.plannedMs)) this.session.plannedMs = 25 * 60000;
      if (!Number.isFinite(this.session.distractions)) this.session.distractions = 0;
      if (!Number.isFinite(this.session.shieldCount)) this.session.shieldCount = 0;
      if (this.phase === 'paused') this.session.runningSince = null;
      if (this.phase === 'focusing' && !Number.isFinite(this.session.runningSince)) {
        this.session.runningSince = this.clock();
      }
    }
    if (this.phase === 'done' && !this.lastCompleted) this.phase = 'idle';
  }

  now() {
    return this.clock();
  }

  elapsedMs(now = this.now()) {
    if (!this.session) return 0;
    const base = Math.max(0, Number(this.session.elapsedMs) || 0);
    const live = this.session.runningSince ? Math.max(0, now - this.session.runningSince) : 0;
    return Math.min(this.session.plannedMs, base + live);
  }

  remainingMs(now = this.now()) {
    if (!this.session) return 0;
    return Math.max(0, this.session.plannedMs - this.elapsedMs(now));
  }

  breakRemainingMs(now = this.now()) {
    if (this.phase !== 'break' || !this.breakInfo) return 0;
    return Math.max(0, this.breakInfo.endsAt - now);
  }

  startFocus({ task, minutes, mode } = {}) {
    const now = this.now();
    const cleanTask = String(task || '').trim().slice(0, 80) || '专注学习';
    const mins = clamp(Math.round(Number(minutes) || 25), 1, 180);
    this.phase = 'focusing';
    this.breakInfo = null;
    this.lastCompleted = null;
    this.lastAbandoned = null;
    this.session = {
      id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      task: cleanTask,
      mode: MODES.includes(mode) ? mode : 'strict',
      plannedMs: mins * 60000,
      elapsedMs: 0,
      runningSince: now,
      status: 'focusing',
      startedAt: now,
      distractions: 0,
      shieldCount: 0,
    };
    return this.session;
  }

  pause() {
    if (this.phase !== 'focusing' || !this.session) return false;
    const now = this.now();
    this.session.elapsedMs = this.elapsedMs(now);
    this.session.runningSince = null;
    this.session.status = 'paused';
    this.phase = 'paused';
    return true;
  }

  resume() {
    if (this.phase !== 'paused' || !this.session) return false;
    const now = this.now();
    this.session.runningSince = now;
    this.session.status = 'focusing';
    this.phase = 'focusing';
    return true;
  }

  finishSession(now, status) {
    const session = this.session;
    if (!session) return null;
    const key = dayKey(session.startedAt || now);
    const day = ensureDay(this.stats, key);
    const actualMs = status === 'completed' ? session.plannedMs : this.elapsedMs(now);
    const seconds = Math.max(0, Math.round(actualMs / 1000));
    day.focusSeconds += seconds;
    if (status === 'completed') day.completed += 1;
    else day.abandoned += 1;
    const summary = {
      id: session.id,
      task: session.task,
      mode: session.mode,
      seconds,
      plannedSeconds: Math.round(session.plannedMs / 1000),
      startedAt: session.startedAt,
      endedAt: now,
      status,
      distractions: session.distractions,
      shieldCount: session.shieldCount,
    };
    day.sessions.push({ task: summary.task, seconds, startedAt: summary.startedAt, status });
    if (day.sessions.length > 30) day.sessions = day.sessions.slice(-30);
    return summary;
  }

  abandon() {
    if (!['focusing', 'paused'].includes(this.phase) || !this.session) return null;
    const now = this.now();
    const summary = this.finishSession(now, 'abandoned');
    this.session = null;
    this.breakInfo = null;
    this.phase = 'idle';
    this.lastAbandoned = summary;
    return summary;
  }

  tick(now = this.now()) {
    if (this.phase === 'focusing' && this.session) {
      if (this.remainingMs(now) <= 0) {
        this.session.elapsedMs = this.session.plannedMs;
        this.session.runningSince = null;
        const summary = this.finishSession(now, 'completed');
        this.session = null;
        this.breakInfo = null;
        this.phase = 'done';
        this.lastCompleted = {
          ...summary,
          minutes: Math.round(summary.plannedSeconds / 60),
        };
        return { type: 'completed', summary: this.lastCompleted };
      }
    }
    if (this.phase === 'break' && this.breakInfo) {
      if (now >= this.breakInfo.endsAt) {
        this.breakInfo = null;
        this.phase = 'idle';
        return { type: 'breakEnded' };
      }
    }
    return null;
  }

  startBreak(minutes) {
    if (['focusing', 'paused'].includes(this.phase)) return false;
    const now = this.now();
    const mins = clamp(Math.round(Number(minutes) || 5), 1, 30);
    this.session = null;
    this.breakInfo = { plannedMs: mins * 60000, startedAt: now, endsAt: now + mins * 60000 };
    this.phase = 'break';
    return true;
  }

  skipBreak() {
    if (this.phase !== 'break') return false;
    this.breakInfo = null;
    this.phase = 'idle';
    return true;
  }

  dismissDone() {
    if (this.phase !== 'done') return false;
    this.phase = 'idle';
    return true;
  }

  recordDistraction(type, countEvent = true) {
    const now = this.now();
    const day = ensureDay(this.stats, dayKey(now));
    if (this.session) {
      if (countEvent) this.session.distractions += 1;
      if (type === 'shield') this.session.shieldCount += 1;
    }
    if (countEvent) day.distractions += 1;
  }

  today(now = this.now()) {
    const key = dayKey(now);
    const day = this.stats.daily[key] || emptyDay();
    return { key, focusSeconds: day.focusSeconds || 0, completed: day.completed || 0, abandoned: day.abandoned || 0, distractions: day.distractions || 0 };
  }

  snapshot(now = this.now()) {
    const s = this.session;
    return {
      phase: this.phase,
      session: s ? {
        id: s.id,
        task: s.task,
        mode: s.mode,
        plannedMs: s.plannedMs,
        elapsedMs: this.elapsedMs(now),
        remainingMs: this.remainingMs(now),
        distractions: s.distractions,
        shieldCount: s.shieldCount,
        startedAt: s.startedAt,
        paused: this.phase === 'paused',
      } : null,
      breakInfo: this.phase === 'break' && this.breakInfo ? {
        plannedMs: this.breakInfo.plannedMs,
        remainingMs: this.breakRemainingMs(now),
        endsAt: this.breakInfo.endsAt,
      } : null,
      lastCompleted: this.lastCompleted,
      lastAbandoned: this.lastAbandoned,
      today: this.today(now),
      recent: recentDays(this.stats, now, 7),
    };
  }

  exportData() {
    return {
      phase: this.phase,
      session: this.session,
      breakInfo: this.breakInfo,
      lastCompleted: this.lastCompleted,
      lastAbandoned: this.lastAbandoned,
      stats: this.stats,
    };
  }
}

class DistractionGuard {
  constructor() {
    this.reset();
  }

  reset() {
    this.entryKey = null;
    this.entryStart = null;
    this.warned = false;
    this.escalateAt = null;
    this.shieldOpen = false;
    this.cooldownUntil = 0;
    this.lastDistraction = null;
  }

  markShieldShown() {
    this.shieldOpen = true;
  }

  resolveShield(now, cooldownMs = 15000) {
    this.shieldOpen = false;
    this.cooldownUntil = now + cooldownMs;
    this.entryKey = null;
    this.entryStart = null;
    this.warned = false;
    this.escalateAt = null;
  }

  evaluate(win, now, ctx) {
    const { phase, session, config, monitoringEnabled = true, priorEvents = 0 } = ctx;
    if (phase !== 'focusing' || !session) {
      if (phase !== 'paused') {
        this.entryKey = null;
        this.entryStart = null;
        this.warned = false;
        this.escalateAt = null;
      }
      return [];
    }
    if (!monitoringEnabled || this.shieldOpen) return [];

    const verdict = classifyWindow(win, config);
    if (!verdict.distraction) {
      this.entryKey = null;
      this.entryStart = null;
      this.warned = false;
      this.escalateAt = null;
      this.cooldownUntil = 0;
      return [];
    }

    const info = {
      process: verdict.process,
      title: verdict.title,
      hwnd: verdict.hwnd,
      reason: verdict.reason,
      matched: verdict.matched,
      category: verdict.category,
      detectedAt: now,
    };
    this.lastDistraction = info;
    const key = `${verdict.process}|${verdict.matched || verdict.title}`;

    if (now < this.cooldownUntil) {
      this.entryKey = null;
      this.entryStart = now;
      this.warned = false;
      this.escalateAt = null;
      return [];
    }

    if (this.entryKey !== key) {
      this.entryKey = key;
      this.entryStart = now;
      this.warned = false;
      this.escalateAt = null;
    }

    const mode = MODES.includes(config.mode) ? config.mode : 'strict';
    const graceMs = Math.max(1000, (Number(config.gentleSeconds) || 4) * 1000);
    const escalateMs = Math.max(2000, (Number(config.escalateSeconds) || 7) * 1000);
    const elapsed = now - this.entryStart;

    if (elapsed < graceMs) return [];

    if (mode === 'gentle') {
      if (!this.warned) {
        this.warned = true;
        return [{ type: 'warning', countEvent: true, info }];
      }
      return [];
    }

    if (mode === 'lockdown') {
      this.warned = true;
      return [{ type: 'shield', countEvent: true, direct: true, info }];
    }

    // strict
    if (priorEvents > 0 && !this.warned) {
      this.warned = true;
      return [{ type: 'shield', countEvent: true, direct: true, info }];
    }
    if (!this.warned) {
      this.warned = true;
      this.escalateAt = now + escalateMs;
      return [{ type: 'warning', countEvent: true, info }];
    }
    if (this.escalateAt !== null && now >= this.escalateAt) {
      return [{ type: 'shield', countEvent: false, direct: false, info }];
    }
    return [];
  }
}

module.exports = {
  MODES,
  DEFAULT_CONFIG,
  DEFAULT_ALLOWED_PROCESSES,
  DEFAULT_BLOCKED_PROCESSES,
  DEFAULT_BLOCKED_KEYWORDS,
  DEFAULT_WHITELIST_KEYWORDS,
  normalizeProcess,
  normalizeClock,
  normalizeList,
  sanitizeConfig,
  classifyWindow,
  dayKey,
  recentDays,
  emptyDay,
  ensureDay,
  FocusEngine,
  DistractionGuard,
};
