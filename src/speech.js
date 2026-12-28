'use strict';

// 语言的分类与节奏：不同类型的话，展示时长与说话限制各不相同。
// - bio: 人物故事，由 chunkDurationMs 按 0.2 秒/字逐段推进，气泡不留存；
// - interactive: 人为交互的回应，无视一切冷却，立刻说；
// - event: 提醒、护盾、完成等事件，立刻说，按阅读速度停留后消失；
// - motion: 走动/换位置时的说明，专注时只做动作不出声；
// - ambient: 环境闲聊，按阅读速度停留后自动消失；专注时 5–6 分钟才说一次，空闲 70–120 秒，休息 45–75 秒。

const READ_MS_PER_CHAR = 200;

const POLICY = {
  bio: { minMs: 700, maxMs: 0 },
  interactive: { minMs: 2000, maxMs: 12000 },
  event: { minMs: 2500, maxMs: 14000 },
  motion: { minMs: 2000, maxMs: 8000 },
  ambient: { minMs: 2200, maxMs: 12000 },
};

const IGNORE_LIMITS = new Set(['interactive', 'event']);

function textLength(text) {
  return Array.from(String(text || '').trim()).length;
}

function readMs(text, options = {}) {
  const rawMin = Number(options.min);
  const min = Number.isFinite(rawMin) ? Math.max(300, rawMin) : 1600;
  const max = Number(options.max) || 0;
  const ms = Math.max(min, textLength(text) * READ_MS_PER_CHAR);
  return Math.round(max > 0 ? Math.min(max, ms) : ms);
}

function speechMs(text, category = 'ambient') {
  const policy = POLICY[category] || POLICY.ambient;
  return readMs(text, { min: policy.minMs, max: policy.maxMs });
}

function ignoresLimits(category) {
  return IGNORE_LIMITS.has(category);
}

function silentInFocus(category) {
  return category === 'motion';
}

function ambientGapMs(phase, random = Math.random) {
  const raw = Number(random());
  const r = Math.min(0.999999, Math.max(0, Number.isFinite(raw) ? raw : 0));
  if (phase === 'focusing') return Math.round(300000 + r * 60000);
  if (phase === 'break') return Math.round(45000 + r * 30000);
  if (phase === 'idle') return Math.round(70000 + r * 50000);
  return 0;
}

module.exports = {
  READ_MS_PER_CHAR,
  POLICY,
  textLength,
  readMs,
  speechMs,
  ignoresLimits,
  silentInFocus,
  ambientGapMs,
};
