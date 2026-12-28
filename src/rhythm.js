'use strict';

// 阿楷 的作息、饱食度与精力值。全部按本机本地时间（北京时区）计算。

const MINUTE = 60000;
const HOUR = 3600000;
const WAKE_FLUCTUATION_MINUTES = 15;
const BED_GAP_MINUTES = 60;
const DEFAULT_WAKE_MINUTES = 6 * 60;
const DEFAULT_TIRED_MINUTES = 22 * 60;
const DEFAULT_MEAL_GAP_HOURS = 6;

const FOOD_MENU = [
  { id: 'water', name: '温开水', kind: 'drink', style: 'drink', clip: 'drinkWater', satiety: 2, energy: 4, note: '润一润嗓子' },
  { id: 'tea', name: '热茶', kind: 'drink', style: 'drink', clip: 'drinkTea', satiety: 2, energy: 6, note: '提一提神' },
  { id: 'milk', name: '温牛奶', kind: 'drink', style: 'drink', clip: 'drink', satiety: 8, energy: 10, note: '暖胃安神' },
  { id: 'cocoa', name: '热可可', kind: 'drink', style: 'drink', clip: 'drinkCocoa', satiety: 8, energy: 12, note: '甜一点，心情好' },
  { id: 'wonton', name: '鲜肉馄饨', kind: 'meal', style: 'bowl', clip: 'eatWonton', satiety: 44, energy: 14, meals: ['breakfast', 'lunch', 'dinner'], note: '热汤下肚' },
  { id: 'porridge', name: '皮蛋瘦肉粥', kind: 'meal', style: 'bowl', clip: 'eatPorridge', satiety: 40, energy: 10, meals: ['breakfast', 'dinner'], note: '清淡暖胃' },
  { id: 'noodles', name: '红烧牛肉面', kind: 'meal', style: 'bowl', clip: 'eatBowl', satiety: 52, energy: 18, meals: ['lunch', 'dinner'], note: '大碗管饱' },
  { id: 'rice', name: '番茄牛腩饭', kind: 'meal', style: 'bowl', clip: 'eatRice', satiety: 55, energy: 20, meals: ['lunch', 'dinner'], note: '有菜有肉' },
  { id: 'baozi', name: '小笼包', kind: 'meal', style: 'bowl', clip: 'eatBaozi', satiety: 38, energy: 12, meals: ['breakfast'], note: '一笼刚刚好' },
  { id: 'sandwich', name: '火腿三明治', kind: 'meal', style: 'hand', clip: 'eatSandwich', satiety: 36, energy: 12, meals: ['breakfast', 'lunch'], note: '拿着就能吃' },
  { id: 'onigiri', name: '日式饭团', kind: 'meal', style: 'hand', clip: 'eatOnigiri', satiety: 32, energy: 10, meals: ['breakfast', 'lunch'], note: '米饭裹得紧实' },
  { id: 'roujiamo', name: '肉夹馍', kind: 'meal', style: 'hand', clip: 'eatRoujiamo', satiety: 38, energy: 14, meals: ['lunch', 'dinner'], note: '外皮酥脆' },
  { id: 'osmanthus', name: '桂花糕', kind: 'snack', style: 'hand', clip: 'eatOsmanthus', satiety: 14, energy: 6, note: '清甜不腻' },
  { id: 'tanghulu', name: '糖葫芦', kind: 'snack', style: 'hand', clip: 'eatTanghulu', satiety: 12, energy: 8, note: '酸甜开胃' },
  { id: 'walnut', name: '核桃酥', kind: 'snack', style: 'hand', clip: 'eatWalnut', satiety: 15, energy: 6, note: '酥香掉渣' },
  { id: 'orange', name: '蜜橘', kind: 'snack', style: 'hand', clip: 'eatOrange', satiety: 10, energy: 6, note: '剥一个，满手清香' },
];

const MENU_BY_ID = Object.fromEntries(FOOD_MENU.map((item) => [item.id, item]));
const FOOD_CLIPS = [...new Set(FOOD_MENU.map((item) => item.clip))];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function foodById(id) {
  return MENU_BY_ID[id] || null;
}

function parseMinutes(text, fallbackMinutes) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim());
  if (!m) return fallbackMinutes;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return fallbackMinutes;
  return h * 60 + min;
}

function formatMinutes(minutes) {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function rhythmConfig(config) {
  const c = config || {};
  const wakeMinutes = parseMinutes(c.wakeTime, DEFAULT_WAKE_MINUTES);
  const tiredMinutes = parseMinutes(c.tiredTime, DEFAULT_TIRED_MINUTES);
  const rawGap = Number(c.mealGapHours);
  const mealGapHours = Number.isFinite(rawGap) ? clamp(Math.round(rawGap), 3, 8) : DEFAULT_MEAL_GAP_HOURS;
  return {
    enabled: c.rhythmEnabled !== false,
    wakeMinutes,
    tiredMinutes,
    mealGapHours,
    mealGapMs: mealGapHours * HOUR,
    bedMinutes: tiredMinutes + BED_GAP_MINUTES,
  };
}

function localMidnight(now, offsetDays = 0) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if (offsetDays) d.setDate(d.getDate() + offsetDays);
  return d.getTime();
}

function dayKeyOf(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ensureWakeFluctuation(buddy, dayKey, random = Math.random) {
  if (!buddy.wakeFluct || buddy.wakeFluct.day !== dayKey) {
    const minutes = clamp(Math.round((random() * 2 - 1) * WAKE_FLUCTUATION_MINUTES), -WAKE_FLUCTUATION_MINUTES, WAKE_FLUCTUATION_MINUTES);
    buddy.wakeFluct = { day: dayKey, minutes };
  }
  return buddy.wakeFluct.minutes;
}

function sleepEnergyAt(now, bedtimeAt, wakeAt) {
  const total = wakeAt - bedtimeAt;
  const frac = total > 0 ? clamp((now - bedtimeAt) / total, 0, 1) : 1;
  return Math.round(30 + 68 * frac);
}

function buddyStatus(now, config, buddy, random = Math.random) {
  const rc = rhythmConfig(config);
  const todayWakeBase = localMidnight(now) + rc.wakeMinutes * MINUTE;
  const dayOffset = now < todayWakeBase ? -1 : 0;
  const dayStart = localMidnight(now, dayOffset);
  const dayKey = dayKeyOf(dayStart);
  const wakeShift = ensureWakeFluctuation(buddy, dayKey, random);
  const wakeAt = dayStart + (rc.wakeMinutes + wakeShift) * MINUTE;
  const tiredAt = dayStart + rc.tiredMinutes * MINUTE;
  const bedtimeAt = dayStart + rc.bedMinutes * MINUTE;

  let asleep = false;
  let tired = false;
  if (rc.enabled) {
    asleep = now < wakeAt || now >= bedtimeAt;
    tired = !asleep && now >= tiredAt;
  }
  const lastMealAt = Number.isFinite(Number(buddy.lastMealAt)) ? Number(buddy.lastMealAt) : 0;
  const minutesSinceMeal = lastMealAt > 0 ? Math.max(0, (now - lastMealAt) / MINUTE) : null;
  const hungry = rc.enabled && !asleep && lastMealAt > 0 && now - lastMealAt >= rc.mealGapMs;
  let energy;
  if (asleep) {
    // 夜里（已过入睡时刻）睡到明早；清晨（清醒前）是从昨晚睡到现在
    energy = now >= bedtimeAt
      ? sleepEnergyAt(now, bedtimeAt, wakeAt + 24 * HOUR)
      : sleepEnergyAt(now, bedtimeAt - 24 * HOUR, wakeAt);
  } else {
    energy = clamp(Math.round(Number(buddy.energy) || 0), 0, 100);
  }
  const satiety = clamp(Math.round(Number(buddy.satiety) || 0), 0, 100);
  return {
    enabled: rc.enabled,
    asleep,
    tired,
    hungry,
    satiety,
    energy,
    dayKey,
    wakeAt,
    tiredAt,
    bedtimeAt,
    mealGapMs: rc.mealGapMs,
    mealGapHours: rc.mealGapHours,
    minutesSinceMeal,
  };
}

function normalizeBuddy(raw, now, config, random = Math.random) {
  const src = raw && typeof raw === 'object' ? raw : null;
  const buddy = {
    satiety: src && Number.isFinite(Number(src.satiety)) ? clamp(Number(src.satiety), 0, 100) : 82,
    energy: src && Number.isFinite(Number(src.energy)) ? clamp(Number(src.energy), 0, 100) : null,
    lastMealAt: src && Number.isFinite(Number(src.lastMealAt)) && Number(src.lastMealAt) > 0
      ? Math.min(Number(src.lastMealAt), now)
      : now - 90 * MINUTE,
    decayAt: src && Number.isFinite(Number(src.decayAt)) ? Math.min(Number(src.decayAt), now) : now,
    wakeFluct: src && src.wakeFluct && src.wakeFluct.day
      ? { day: String(src.wakeFluct.day), minutes: clamp(Math.round(Number(src.wakeFluct.minutes) || 0), -WAKE_FLUCTUATION_MINUTES, WAKE_FLUCTUATION_MINUTES) }
      : null,
    morningDay: src && typeof src.morningDay === 'string' ? src.morningDay : null,
    sleepAnnounced: src && typeof src.sleepAnnounced === 'string' ? src.sleepAnnounced : null,
    lastFeed: src && src.lastFeed && src.lastFeed.id ? { id: String(src.lastFeed.id), at: Number(src.lastFeed.at) || 0 } : null,
    totalMeals: src && Number.isFinite(Number(src.totalMeals)) ? Math.max(0, Math.round(Number(src.totalMeals))) : 0,
  };
  const st = buddyStatus(now, config, buddy, random);
  if (buddy.energy === null) {
    buddy.energy = st.asleep
      ? st.energy
      : clamp(Math.round(100 - 4.2 * ((now - st.wakeAt) / HOUR)), 35, 100);
  }
  if (!src) {
    buddy.morningDay = st.asleep ? null : st.dayKey;
    buddy.sleepAnnounced = st.asleep ? st.dayKey : null;
  } else if (!buddy.morningDay) {
    buddy.morningDay = st.dayKey;
    if (!buddy.sleepAnnounced && st.asleep) buddy.sleepAnnounced = st.dayKey;
  }
  return buddy;
}

// 推进饱食度/精力值的自然衰减；睡眠期间精力按睡眠进度恢复。
function tickBuddy(buddy, now, config, random = Math.random) {
  const prev = Number.isFinite(Number(buddy.decayAt)) ? Number(buddy.decayAt) : now;
  const st = buddyStatus(now, config, buddy, random);
  const dt = clamp(now - prev, 0, 6 * HOUR);
  if (st.enabled) {
    if (st.asleep) {
      buddy.energy = st.energy;
    } else {
      const hours = dt / HOUR;
      const satietyRate = 78 / st.mealGapHours;
      const energyRate = st.tired ? 6 : 4.2;
      const sat = (Number(buddy.satiety) || 0) - satietyRate * hours;
      const eng = (Number(buddy.energy) || 0) - energyRate * hours;
      // 不在这里取整：每 0.5 秒一次的 tick 增量只有 ~0.001，四舍五入到 0.1 会把衰减全部吃掉；显示时再取整
      buddy.satiety = clamp(sat, 0, 100);
      buddy.energy = clamp(eng, 15, 100);
    }
  }
  buddy.decayAt = now;
  return buddyStatus(now, config, buddy, random);
}

function applyFood(buddy, item, now) {
  if (!item) return buddy;
  buddy.satiety = clamp(Math.round((Number(buddy.satiety) || 0) + (item.satiety || 0)), 0, 100);
  buddy.energy = clamp(Math.round((Number(buddy.energy) || 0) + (item.energy || 0)), 0, 100);
  if (item.kind !== 'drink') buddy.lastMealAt = now;
  buddy.lastFeed = { id: item.id, at: now };
  if (item.kind === 'meal') buddy.totalMeals = (Number(buddy.totalMeals) || 0) + 1;
  return buddy;
}

function mealPeriodFor(now, config) {
  const rc = rhythmConfig(config);
  const d = new Date(now);
  const minutes = d.getHours() * 60 + d.getMinutes();
  if (minutes < rc.wakeMinutes) return 'dinner';
  if (minutes < 10 * 60 + 30) return 'breakfast';
  if (minutes < 16 * 60) return 'lunch';
  return 'dinner';
}

function pickSelfOrder(period, random = Math.random, avoidId = null) {
  const pool = FOOD_MENU.filter((item) => item.kind === 'meal' && Array.isArray(item.meals) && item.meals.includes(period));
  const fresh = avoidId ? pool.filter((item) => item.id !== avoidId) : pool;
  const list = fresh.length ? fresh : pool;
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

function statusText(status) {
  if (!status) return '';
  if (!status.enabled) return '作息提醒未开启';
  if (status.asleep) return '睡着了，明早见';
  if (status.tired) return '夜深了，有些疲惫';
  if (status.hungry) return '肚子饿了，想找点吃的';
  if (status.satiety >= 85) return '吃得很饱，心满意足';
  if (status.satiety >= 60) return '不饿，状态不错';
  if (status.satiety >= 35) return '还不怎么饿';
  return '有点想吃东西了';
}

function meterLabel(value) {
  if (value >= 85) return '充足';
  if (value >= 60) return '不错';
  if (value >= 35) return '一般';
  return '偏低';
}

module.exports = {
  MINUTE,
  HOUR,
  WAKE_FLUCTUATION_MINUTES,
  BED_GAP_MINUTES,
  FOOD_MENU,
  FOOD_CLIPS,
  foodById,
  parseMinutes,
  formatMinutes,
  rhythmConfig,
  localMidnight,
  dayKeyOf,
  ensureWakeFluctuation,
  sleepEnergyAt,
  buddyStatus,
  normalizeBuddy,
  tickBuddy,
  applyFood,
  mealPeriodFor,
  pickSelfOrder,
  statusText,
  meterLabel,
};
