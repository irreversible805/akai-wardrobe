'use strict';

function clamp(value, min, max) {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function clampToArea(x, y, width, height, area) {
  return {
    x: Math.round(clamp(x, area.x, area.x + area.width - width)),
    y: Math.round(clamp(y, area.y, area.y + area.height - height)),
  };
}

function pickDisplayArea(point, areas) {
  if (!Array.isArray(areas) || !areas.length) return null;
  let best = null;
  let bestDist = Infinity;
  for (const area of areas) {
    const dx = point.x < area.x ? area.x - point.x : point.x > area.x + area.width ? point.x - (area.x + area.width) : 0;
    const dy = point.y < area.y ? area.y - point.y : point.y > area.y + area.height ? point.y - (area.y + area.height) : 0;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      best = area;
    }
  }
  return best;
}

function clampWindowToDisplays(x, y, width, height, point, areas) {
  const area = pickDisplayArea(point, areas);
  if (!area) return { x: Math.round(x), y: Math.round(y) };
  return clampToArea(x, y, width, height, area);
}

function normalizeWindowRect(win) {
  const x = Number(win && win.x);
  const y = Number(win && win.y);
  const width = Number(win && (win.width != null ? win.width : win.w));
  const height = Number(win && (win.height != null ? win.height : win.h));
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

function overlapArea(a, b) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

function coverageOf(rect, windows) {
  const own = rect.width * rect.height;
  if (own <= 0) return 1;
  let covered = 0;
  for (const win of windows) covered += overlapArea(rect, win);
  return Math.min(1, covered / own);
}

function edgeDistance(rect, area) {
  const left = rect.x - area.x;
  const right = area.x + area.width - (rect.x + rect.width);
  const top = rect.y - area.y;
  const bottom = area.y + area.height - (rect.y + rect.height);
  return Math.min(left, right, top, bottom);
}

function axisPositions(min, max, step) {
  const list = [];
  for (let value = min; value <= max + 0.5; value += step) list.push(Math.round(Math.min(value, max)));
  if (list.length === 0 || list[list.length - 1] !== Math.round(max)) list.push(Math.round(max));
  return [...new Set(list)];
}

const ROAM_DEFAULTS = {
  step: 70,
  minMove: 180,
  maxCoverage: 0.35,
  minWindowSize: 60,
};

// Where the visible pet sits inside the 430x720 window (see app.css .stage/.pet-wrap).
// Scaling happens around the bottom-center anchor, so the feet stay put.
const PET_BOX = { left: 69, top: 96, width: 292, height: 526 };
const PET_ANCHOR = { x: PET_BOX.left + PET_BOX.width / 2, y: PET_BOX.top + PET_BOX.height };
const FAR_DEFAULTS = { scale: 0.42, minScale: 0.32, maxScale: 0.52, coverageRatio: 0.62, sameCornerRadius: 60 };
const STROLL_MIN_MOVE = 220;

function petFootprint(scale = 1) {
  const s = Number(scale);
  const safe = Number.isFinite(s) && s > 0 ? s : 1;
  const width = PET_BOX.width * safe;
  const height = PET_BOX.height * safe;
  return {
    dx: PET_ANCHOR.x - width / 2,
    dy: PET_ANCHOR.y - height,
    width,
    height,
  };
}

function normalizeFootprint(footprint, width, height) {
  if (!footprint) return { dx: 0, dy: 0, width, height };
  const dx = Number(footprint.dx);
  const dy = Number(footprint.dy);
  const w = Number(footprint.width);
  const h = Number(footprint.height);
  if (![dx, dy, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return { dx: 0, dy: 0, width, height };
  return { dx, dy, width: w, height: h };
}

function clipOccupied(area, windows, minWindowSize) {
  const occupied = [];
  for (const win of windows || []) {
    const rect = normalizeWindowRect(win);
    if (!rect || rect.width * rect.height < minWindowSize * minWindowSize) continue;
    const clipped = {
      x: Math.max(rect.x, area.x),
      y: Math.max(rect.y, area.y),
      width: Math.min(rect.x + rect.width, area.x + area.width) - Math.max(rect.x, area.x),
      height: Math.min(rect.y + rect.height, area.y + area.height) - Math.max(rect.y, area.y),
    };
    if (clipped.width > 0 && clipped.height > 0) occupied.push(clipped);
  }
  return occupied;
}

function largestWindowRatio(area, windows = [], minWindowSize = ROAM_DEFAULTS.minWindowSize) {
  if (!area || !(area.width > 0) || !(area.height > 0)) return 0;
  let largest = 0;
  for (const win of clipOccupied(area, windows, minWindowSize)) {
    const ratio = (win.width * win.height) / (area.width * area.height);
    if (ratio > largest) largest = ratio;
  }
  return Math.min(1, Math.round(largest * 1000) / 1000);
}

function scaleForDestination(distance, options = {}) {
  if (options.far) return Number.isFinite(Number(options.farScale)) ? Number(options.farScale) : FAR_DEFAULTS.scale;
  const d = Number(distance);
  if (!Number.isFinite(d) || d <= 260) return 1;
  const t = Math.min(1, (d - 260) / 900);
  return Math.round((1 - t * 0.28) * 100) / 100;
}

function farScaleForCoverage(coverage) {
  const c = Number(coverage);
  if (!Number.isFinite(c) || c <= FAR_DEFAULTS.coverageRatio) return FAR_DEFAULTS.maxScale;
  const t = clamp((c - FAR_DEFAULTS.coverageRatio) / (1 - FAR_DEFAULTS.coverageRatio), 0, 1);
  const scale = FAR_DEFAULTS.maxScale - t * (FAR_DEFAULTS.maxScale - FAR_DEFAULTS.minScale);
  return Math.round(scale * 100) / 100;
}

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

function pickFarPerch(options = {}) {
  const {
    area,
    width,
    height,
    windows = [],
    current = null,
    scale = FAR_DEFAULTS.scale,
    random = Math.random,
    minWindowSize = ROAM_DEFAULTS.minWindowSize,
  } = options;
  if (!area || !(width > 0) || !(height > 0) || !(area.width > 0) || !(area.height > 0)) return null;
  const minX = area.x;
  const maxX = area.x + area.width - width;
  const minY = area.y;
  const maxY = area.y + area.height - height;
  if (maxX < minX || maxY < minY) return null;

  const occupied = clipOccupied(area, windows, minWindowSize);
  const fp = petFootprint(scale);
  const corners = [
    { id: 'bottom-right', x: Math.round(maxX), y: Math.round(maxY), bottom: true },
    { id: 'bottom-left', x: Math.round(minX), y: Math.round(maxY), bottom: true },
    { id: 'top-right', x: Math.round(maxX), y: Math.round(minY), bottom: false },
    { id: 'top-left', x: Math.round(minX), y: Math.round(minY), bottom: false },
  ];
  const cur = current && Number.isFinite(Number(current.x)) && Number.isFinite(Number(current.y))
    ? { x: Number(current.x), y: Number(current.y) }
    : null;

  for (const corner of corners) {
    const rect = { x: corner.x + fp.dx, y: corner.y + fp.dy, width: fp.width, height: fp.height };
    corner.coverage = coverageOf(rect, occupied);
    corner.distance = cur ? Math.hypot(corner.x - cur.x, corner.y - cur.y) : Infinity;
  }
  const bestCoverage = Math.min(...corners.map((corner) => corner.coverage));
  let pool = corners.filter((corner) => corner.coverage <= bestCoverage + 0.03);
  const bottomPool = pool.filter((corner) => corner.bottom);
  if (bottomPool.length) pool = bottomPool;

  if (cur) {
    const staying = pool.find((corner) => Math.hypot(corner.x - cur.x, corner.y - cur.y) <= FAR_DEFAULTS.sameCornerRadius);
    if (staying) {
      return { x: staying.x, y: staying.y, corner: staying.id, scale, coverage: round3(staying.coverage), distance: 0 };
    }
  }
  const r = Math.min(0.999999, Math.max(0, Number(random()) || 0));
  const choice = pool[Math.min(pool.length - 1, Math.floor(r * pool.length))];
  return {
    x: choice.x,
    y: choice.y,
    corner: choice.id,
    scale,
    coverage: round3(choice.coverage),
    distance: Math.round(choice.distance === Infinity ? 0 : choice.distance),
  };
}

// Window position that stands 阿楷 on the clicked point; the bottom-center anchor is the same at every scale,
// so his feet land under the cursor and the window is clamped to stay fully inside the work area.
function guideTargetFromPoint(point, options = {}) {
  const { area, width, height } = options;
  if (!point || !area || !(width > 0) || !(height > 0) || !(area.width > 0) || !(area.height > 0)) return null;
  const px = Number(point.x);
  const py = Number(point.y);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  return clampToArea(px - PET_ANCHOR.x, py - PET_ANCHOR.y, width, height, area);
}

function pickStrollTarget(options = {}) {
  const { current, width, height, area, minMove = STROLL_MIN_MOVE } = options;
  if (!current || !area || !(width > 0) || !(height > 0) || !(area.width > 0) || !(area.height > 0)) return null;
  const curX = Number(current.x);
  const curY = Number(current.y);
  if (!Number.isFinite(curX) || !Number.isFinite(curY)) return null;
  const minX = area.x;
  const maxX = area.x + area.width - width;
  const minY = area.y;
  const maxY = area.y + area.height - height;
  if (maxX < minX || maxY < minY) return null;
  const center = curX + width / 2;
  const areaCenter = area.x + area.width / 2;
  let targetX = center <= areaCenter ? maxX : minX;
  if (Math.abs(targetX - curX) < 40) targetX = targetX === maxX ? minX : maxX;
  const x = Math.round(clamp(targetX, minX, maxX));
  const y = Math.round(clamp(curY, minY, maxY));
  const dx = x - curX;
  const distance = Math.abs(dx);
  if (distance < minMove) return null;
  return { x, y, distance: Math.round(distance), facing: dx >= 0 ? 'right' : 'left' };
}

function nextStrollDelay(phase, random = Math.random) {
  const r = Math.min(0.999999, Math.max(0, Number(random()) || 0));
  if (phase === 'idle' || phase === 'break') return Math.round(80000 + r * 70000);
  if (phase === 'focusing') return Math.round(190000 + r * 170000);
  return 0;
}

function pickRoamTarget(options = {}) {
  const {
    current = null,
    width,
    height,
    area,
    windows = [],
    footprint = null,
    random = Math.random,
    step = ROAM_DEFAULTS.step,
    minMove = ROAM_DEFAULTS.minMove,
    maxCoverage = ROAM_DEFAULTS.maxCoverage,
    minWindowSize = ROAM_DEFAULTS.minWindowSize,
  } = options;
  if (!area || !(width > 0) || !(height > 0) || !(area.width > 0) || !(area.height > 0)) return null;

  const occupied = clipOccupied(area, windows, minWindowSize);
  const fp = normalizeFootprint(footprint, width, height);

  const minX = area.x;
  const maxX = area.x + area.width - width;
  const minY = area.y;
  const maxY = area.y + area.height - height;
  if (maxX < minX || maxY < minY) return null;

  const xs = axisPositions(minX, maxX, step);
  const ys = axisPositions(minY, maxY, step);
  const cur = current && Number.isFinite(Number(current.x)) && Number.isFinite(Number(current.y))
    ? { x: Number(current.x), y: Number(current.y) }
    : null;

  const candidates = [];
  let bestCoverage = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      const content = { x: x + fp.dx, y: y + fp.dy, width: fp.width, height: fp.height };
      const coverage = coverageOf(content, occupied);
      const distance = cur ? Math.hypot(x - cur.x, y - cur.y) : Infinity;
      const edge = edgeDistance({ x, y, width, height }, area);
      candidates.push({ x, y, coverage, distance, edge });
      if (coverage < bestCoverage) bestCoverage = coverage;
    }
  }

  if (!Number.isFinite(bestCoverage) || bestCoverage > maxCoverage) return null;

  const shortlist = candidates.filter((item) => item.coverage <= bestCoverage + 0.06);
  let movable = shortlist.filter((item) => item.distance >= minMove);
  if (!movable.length) movable = shortlist.filter((item) => item.distance >= Math.min(60, minMove));
  if (!movable.length) return null;

  movable.sort((a, b) => a.coverage - b.coverage || a.edge - b.edge || a.distance - b.distance);
  const pool = movable.slice(0, Math.max(1, Math.ceil(movable.length / 2)));
  const r = Math.min(0.999999, Math.max(0, Number(random()) || 0));
  const choice = pool[Math.min(pool.length - 1, Math.floor(r * pool.length))];
  return {
    x: choice.x,
    y: choice.y,
    coverage: Number(choice.coverage.toFixed(3)),
    edge: Math.round(choice.edge),
    distance: Math.round(choice.distance === Infinity ? 0 : choice.distance),
  };
}

function nextRoamDelay(phase, random = Math.random) {
  const r = Math.min(0.999999, Math.max(0, Number(random()) || 0));
  if (phase === 'focusing') return Math.round(180000 + r * 180000);
  if (phase === 'idle' || phase === 'break') return Math.round(75000 + r * 75000);
  return 0;
}

module.exports = {
  ROAM_DEFAULTS,
  PET_BOX,
  PET_ANCHOR,
  FAR_DEFAULTS,
  STROLL_MIN_MOVE,
  clampToArea,
  pickDisplayArea,
  clampWindowToDisplays,
  overlapArea,
  coverageOf,
  petFootprint,
  largestWindowRatio,
  scaleForDestination,
  farScaleForCoverage,
  pickFarPerch,
  guideTargetFromPoint,
  pickStrollTarget,
  nextStrollDelay,
  pickRoamTarget,
  nextRoamDelay,
};
