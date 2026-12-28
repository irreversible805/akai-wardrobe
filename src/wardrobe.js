'use strict';

// 一周七套素雅穿搭。day 为 JS Date#getDay()（周日 = 0）。
const OUTFITS = [
  { id: 'trench-cream', day: 1, name: '米白风衣', tag: '风衣', pieces: '米白长风衣 · 驼色翻领 · 白高领 · 棕西裤' },
  { id: 'turtleneck-oat', day: 2, name: '燕麦高领', tag: '高领毛衣', pieces: '燕麦色高领毛衣单穿 · 深棕灰西裤' },
  { id: 'shirt-ivory', day: 3, name: '月白衬衫', tag: '衬衫', pieces: '象牙白牛津衬衫 · 炭灰西裤 · 细皮带' },
  { id: 'sweatshirt-mist', day: 4, name: '雾灰卫衣', tag: '卫衣', pieces: '浅雾灰圆领卫衣 · 深蓝灰长裤' },
  { id: 'trench-mistblue', day: 5, name: '雾蓝风衣', tag: '风衣', pieces: '雾蓝长风衣 · 奶白高领 · 深灰蓝裤' },
  { id: 'cardigan-navy', day: 6, name: '藏青开衫', tag: '针织开衫', pieces: '藏青针织开衫 · 白高领 · 中灰西裤' },
  { id: 'trench-dove', day: 0, name: '浅灰风衣', tag: '风衣', pieces: '浅灰长风衣 · 炭灰翻领 · 白高领 · 炭灰西裤' },
];

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const DEFAULT_STATE = Object.freeze({ mode: 'weekly', fixedId: null });

function outfitById(id) {
  return OUTFITS.find((item) => item.id === id) || null;
}

function outfitForDay(day) {
  return OUTFITS.find((item) => item.day === day) || OUTFITS[0];
}

function outfitForDate(date) {
  return outfitForDay(date.getDay());
}

function weekdayName(day) {
  return WEEKDAY_NAMES[day] || '';
}

// 存档容错：模式非法或 fixedId 不存在时退回「按星期自动换装」。
function normalizeState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const fixedId = outfitById(src.fixedId) ? src.fixedId : null;
  const mode = src.mode === 'fixed' && fixedId ? 'fixed' : 'weekly';
  return { mode, fixedId };
}

function currentOutfit(state, now = new Date()) {
  const s = normalizeState(state);
  if (s.mode === 'fixed') return outfitById(s.fixedId) || outfitForDate(now);
  return outfitForDate(now);
}

function wear(state, id) {
  if (!outfitById(id)) return normalizeState(state);
  return { mode: 'fixed', fixedId: id };
}

function resumeWeekly(state) {
  const s = normalizeState(state);
  return { mode: 'weekly', fixedId: s.fixedId };
}

function dayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function outfitMeta(outfit) {
  return { ...outfit, dayName: weekdayName(outfit.day) };
}

function viewState(state, now = new Date()) {
  const s = normalizeState(state);
  const current = currentOutfit(s, now);
  return {
    mode: s.mode,
    currentId: current.id,
    todayId: outfitForDate(now).id,
    outfits: OUTFITS.map(outfitMeta),
  };
}

module.exports = {
  OUTFITS,
  WEEKDAY_NAMES,
  DEFAULT_STATE,
  outfitById,
  outfitForDay,
  outfitForDate,
  weekdayName,
  normalizeState,
  currentOutfit,
  wear,
  resumeWeekly,
  dayKey,
  outfitMeta,
  viewState,
};
