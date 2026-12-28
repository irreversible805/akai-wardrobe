'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  clampToArea,
  clampWindowToDisplays,
  overlapArea,
  coverageOf,
  pickRoamTarget,
  nextRoamDelay,
  PET_BOX,
  PET_ANCHOR,
  FAR_DEFAULTS,
  STROLL_MIN_MOVE,
  petFootprint,
  largestWindowRatio,
  scaleForDestination,
  pickFarPerch,
  pickStrollTarget,
  nextStrollDelay,
  farScaleForCoverage,
  guideTargetFromPoint,
} = require('../src/placement');
const { sanitizeConfig } = require('../src/logic');

const AREA = { x: 0, y: 0, width: 1920, height: 1040 };
const W = 430;
const H = 720;
const DEFAULT_CURRENT = { x: 1920 - W - 14, y: 1040 - H - 6 };

function inside(rect, area) {
  return rect.x >= area.x && rect.y >= area.y
    && rect.x + rect.width <= area.x + area.width
    && rect.y + rect.height <= area.y + area.height;
}

test('roam: blank desktop picks an edge spot inside the work area and moves far enough', () => {
  const first = pickRoamTarget({ current: DEFAULT_CURRENT, width: W, height: H, area: AREA, windows: [], random: () => 0 });
  assert.ok(first);
  assert.ok(inside({ x: first.x, y: first.y, width: W, height: H }, AREA));
  assert.equal(first.coverage, 0);
  assert.equal(first.edge, 0);
  assert.ok(first.distance >= 180);
  for (const r of [0.2, 0.5, 0.9]) {
    const target = pickRoamTarget({ current: DEFAULT_CURRENT, width: W, height: H, area: AREA, windows: [], random: () => r });
    assert.ok(inside({ x: target.x, y: target.y, width: W, height: H }, AREA));
    assert.equal(target.coverage, 0);
    assert.ok(target.distance >= 180);
    assert.notDeepEqual({ x: target.x, y: target.y }, DEFAULT_CURRENT);
  }
});

test('roam: avoids visible windows and prefers a truly blank spot', () => {
  const leftWindow = { x: 0, y: 0, width: 960, height: 1040 };
  const target = pickRoamTarget({
    current: DEFAULT_CURRENT,
    width: W,
    height: H,
    area: AREA,
    windows: [leftWindow],
    random: () => 0,
  });
  assert.ok(target);
  const rect = { x: target.x, y: target.y, width: W, height: H };
  assert.ok(inside(rect, AREA));
  assert.equal(target.coverage, 0);
  assert.equal(overlapArea(rect, leftWindow), 0);
  assert.ok(target.x >= 960);

  const rightWindow = { x: 1100, y: 0, width: 820, height: 1040 };
  const other = pickRoamTarget({
    current: { x: 0, y: 0 },
    width: W,
    height: H,
    area: AREA,
    windows: [rightWindow],
    random: () => 0.4,
  });
  assert.ok(other);
  assert.equal(overlapArea({ x: other.x, y: other.y, width: W, height: H }, rightWindow), 0);
});

test('roam: returns null when the screen is crowded or when already in the only blank spot', () => {
  const full = { x: 0, y: 0, width: 1920, height: 1040 };
  assert.equal(pickRoamTarget({ current: DEFAULT_CURRENT, width: W, height: H, area: AREA, windows: [full], random: () => 0 }), null);
  assert.equal(pickRoamTarget({ current: DEFAULT_CURRENT, width: W, height: H, area: AREA, windows: [full, { x: 100, y: 100, width: 500, height: 500 }], random: () => 0 }), null);

  const narrowArea = { x: 0, y: 0, width: 800, height: 720 };
  const blocker = { x: 0, y: 0, width: 370, height: 720 };
  const target = pickRoamTarget({ current: { x: 0, y: 0 }, width: W, height: H, area: narrowArea, windows: [blocker], random: () => 0 });
  assert.ok(target);
  assert.equal(target.x, 370);
  assert.equal(target.coverage, 0);
  assert.equal(pickRoamTarget({ current: { x: 370, y: 0 }, width: W, height: H, area: narrowArea, windows: [blocker], random: () => 0 }), null);
});

test('roam: tiny windows and invalid rects are ignored, windows are clipped to the work area', () => {
  const target = pickRoamTarget({
    current: DEFAULT_CURRENT,
    width: W,
    height: H,
    area: AREA,
    windows: [
      { x: 10, y: 10, width: 40, height: 40 },
      { x: 0, y: 0, width: 5000, height: 3000 },
      { x: NaN, y: 0, width: 100, height: 100 },
      null,
    ],
    random: () => 0.5,
  });
  assert.equal(target, null, 'the oversized window covers the whole area');

  const small = pickRoamTarget({
    current: DEFAULT_CURRENT,
    width: W,
    height: H,
    area: AREA,
    windows: [{ x: 10, y: 10, width: 40, height: 40 }, { x: NaN, y: 0, width: 100, height: 100 }],
    random: () => 0.5,
  });
  assert.ok(small);
  assert.equal(small.coverage, 0);

  assert.equal(coverageOf({ x: 0, y: 0, width: 100, height: 100 }, [{ x: 50, y: 50, width: 200, height: 200 }]), 0.25);
  assert.equal(coverageOf({ x: 0, y: 0, width: 100, height: 100 }, [{ x: 0, y: 0, width: 200, height: 200 }, { x: 0, y: 0, width: 200, height: 200 }]), 1);
});

test('roam: next roam delay follows the study rhythm', () => {
  assert.equal(nextRoamDelay('idle', () => 0), 75000);
  assert.equal(nextRoamDelay('break', () => 0), 75000);
  assert.equal(nextRoamDelay('break', () => 0.999), 149925);
  assert.equal(nextRoamDelay('focusing', () => 0), 180000);
  assert.ok(nextRoamDelay('focusing', () => 0.999) <= 360000);
  assert.equal(nextRoamDelay('paused', () => 0), 0);
  assert.equal(nextRoamDelay('done', () => 0), 0);
});

test('clamp: dragging keeps the window inside the display under the cursor', () => {
  const areas = [
    { x: 0, y: 0, width: 1920, height: 1040 },
    { x: 1920, y: 0, width: 1920, height: 1040 },
  ];
  assert.deepEqual(clampToArea(-50, -30, W, H, areas[0]), { x: 0, y: 0 });
  assert.deepEqual(clampToArea(5000, 5000, W, H, areas[0]), { x: 1490, y: 320 });
  assert.deepEqual(clampWindowToDisplays(1900, 900, W, H, { x: 2000, y: 500 }, areas), { x: 1920, y: 320 });
  assert.deepEqual(clampWindowToDisplays(1900, 900, W, H, { x: 500, y: 500 }, areas), { x: 1490, y: 320 });
  assert.deepEqual(clampWindowToDisplays(-100, -100, W, H, { x: 0, y: 0 }, areas), { x: 0, y: 0 });
  assert.deepEqual(clampToArea(0, 0, 3000, 3000, areas[0]), { x: 0, y: 0 });
});

test('config: auto roam is on by default and can be turned off', () => {
  assert.equal(sanitizeConfig({}).roamEnabled, true);
  assert.equal(sanitizeConfig({ roamEnabled: false }).roamEnabled, false);
  assert.equal(sanitizeConfig({ roamEnabled: 'no' }).roamEnabled, true);
});

test('footprint: pet box scales around its bottom-center anchor', () => {
  const full = petFootprint(1);
  assert.deepEqual(full, { dx: PET_BOX.left, dy: PET_BOX.top, width: PET_BOX.width, height: PET_BOX.height });
  assert.equal(PET_ANCHOR.x, PET_BOX.left + PET_BOX.width / 2);
  assert.equal(PET_ANCHOR.y, PET_BOX.top + PET_BOX.height);
  assert.equal(full.dx + full.width / 2, PET_ANCHOR.x);
  assert.equal(full.dy + full.height, PET_ANCHOR.y);

  const far = petFootprint(FAR_DEFAULTS.scale);
  assert.ok(Math.abs(far.dx + far.width / 2 - PET_ANCHOR.x) < 1e-9);
  assert.ok(Math.abs(far.dy + far.height - PET_ANCHOR.y) < 1e-9);
  assert.ok(far.width < full.width && far.height < full.height);
  assert.ok(Math.abs(far.width - PET_BOX.width * FAR_DEFAULTS.scale) < 1e-9);
  assert.deepEqual(petFootprint(0), full, 'invalid scale falls back to 1');
});

test('largestWindowRatio: measures how much of the work area the biggest window covers', () => {
  assert.equal(largestWindowRatio(AREA, []), 0);
  assert.equal(largestWindowRatio(AREA, [{ x: 0, y: 0, width: 1920, height: 1040 }]), 1);
  assert.equal(largestWindowRatio(AREA, [{ x: 0, y: 0, width: 960, height: 1040 }]), 0.5);
  assert.equal(largestWindowRatio(AREA, [{ x: 0, y: 0, width: 5000, height: 3000 }]), 1);
  assert.equal(largestWindowRatio(AREA, [{ x: 4000, y: 0, width: 800, height: 800 }]), 0);
  assert.equal(largestWindowRatio(AREA, [{ x: 10, y: 10, width: 40, height: 40 }]), 0, 'tiny windows are ignored');
  assert.equal(largestWindowRatio(AREA, [{ x: 0, y: 0, width: 1000, height: 1040 }, null, { x: NaN, y: 0, width: 10, height: 10 }]), 0.521);
  assert.equal(largestWindowRatio(null, [{ x: 0, y: 0, width: 100, height: 100 }]), 0);
});

test('perspective: farther destinations shrink the pet, far perch uses the far scale', () => {
  assert.equal(scaleForDestination(0), 1);
  assert.equal(scaleForDestination(260), 1);
  assert.equal(scaleForDestination(710), 0.86);
  assert.equal(scaleForDestination(1160), 0.72);
  assert.equal(scaleForDestination(4000), 0.72);
  assert.equal(scaleForDestination(NaN), 1);
  assert.equal(scaleForDestination(50, { far: true }), FAR_DEFAULTS.scale);
  assert.equal(scaleForDestination(50, { far: true, farScale: 0.5 }), 0.5);
});

test('far perch: sits in a bottom corner, avoids covering windows, and stays put once seated', () => {
  const blank = pickFarPerch({ area: AREA, width: W, height: H, windows: [], current: DEFAULT_CURRENT, random: () => 0 });
  assert.ok(blank);
  assert.equal(blank.corner, 'bottom-right');
  assert.equal(blank.x, 1920 - W);
  assert.equal(blank.y, 1040 - H);
  assert.equal(blank.scale, FAR_DEFAULTS.scale);
  assert.equal(blank.coverage, 0);
  assert.equal(blank.distance, 0, 'already at that corner');
  assert.ok(inside({ x: blank.x, y: blank.y, width: W, height: H }, AREA));

  const blankOther = pickFarPerch({ area: AREA, width: W, height: H, windows: [], current: { x: 0, y: 0 }, random: () => 0.99 });
  assert.equal(blankOther.corner, 'bottom-left');

  const bigWindow = { x: 0, y: 0, width: 1800, height: 1040 };
  const far = pickFarPerch({ area: AREA, width: W, height: H, windows: [bigWindow], current: DEFAULT_CURRENT, random: () => 0.99 });
  assert.ok(far.corner === 'bottom-right' || far.corner === 'bottom-left');
  assert.equal(far.distance, 0, 'stays at the same corner while the big window remains');
  const moved = pickFarPerch({ area: AREA, width: W, height: H, windows: [bigWindow], current: { x: 0, y: 0 }, random: () => 0 });
  assert.equal(moved.corner, 'bottom-right', 'bottom corners win over top corners');
  assert.ok(moved.distance > 0);

  const lowerLeft = { x: 0, y: 700, width: 800, height: 340 };
  const avoid = pickFarPerch({ area: AREA, width: W, height: H, windows: [lowerLeft], current: { x: 0, y: 0 }, random: () => 0 });
  assert.equal(avoid.corner, 'bottom-right');
  assert.equal(avoid.coverage, 0);

  assert.equal(pickFarPerch({ area: AREA, width: 3000, height: H }), null);
  assert.equal(pickFarPerch({ area: null, width: W, height: H }), null);
});

test('stroll: crosses the screen toward the opposite edge and faces the walking direction', () => {
  const fromRight = pickStrollTarget({ current: DEFAULT_CURRENT, width: W, height: H, area: AREA });
  assert.ok(fromRight);
  assert.equal(fromRight.x, 0);
  assert.equal(fromRight.y, DEFAULT_CURRENT.y);
  assert.equal(fromRight.facing, 'left');
  assert.equal(fromRight.distance, DEFAULT_CURRENT.x);
  assert.ok(fromRight.distance >= STROLL_MIN_MOVE);

  const fromLeft = pickStrollTarget({ current: { x: 0, y: 40 }, width: W, height: H, area: AREA });
  assert.ok(fromLeft);
  assert.equal(fromLeft.x, 1920 - W);
  assert.equal(fromLeft.y, 40);
  assert.equal(fromLeft.facing, 'right');

  const tight = { x: 0, y: 0, width: 600, height: 1040 };
  assert.equal(pickStrollTarget({ current: { x: 0, y: 0 }, width: W, height: H, area: tight }), null);
  const small = pickStrollTarget({ current: { x: 0, y: 0 }, width: W, height: H, area: tight, minMove: 100 });
  assert.ok(small);
  assert.equal(small.x, 170);
  assert.equal(small.facing, 'right');
  assert.equal(pickStrollTarget({ current: null, width: W, height: H, area: AREA }), null);
});

test('stroll: next stroll delay follows the study rhythm', () => {
  assert.equal(nextStrollDelay('idle', () => 0), 80000);
  assert.equal(nextStrollDelay('break', () => 0), 80000);
  assert.equal(nextStrollDelay('idle', () => 0.999), 149930);
  assert.equal(nextStrollDelay('focusing', () => 0), 190000);
  assert.ok(nextStrollDelay('focusing', () => 0.999) < 360000);
  assert.equal(nextStrollDelay('paused', () => 0), 0);
  assert.equal(nextStrollDelay('done', () => 0), 0);
});

test('far scale: shrinks further as the biggest window covers more of the screen', () => {
  assert.equal(farScaleForCoverage(0), FAR_DEFAULTS.maxScale);
  assert.equal(farScaleForCoverage(0.3), FAR_DEFAULTS.maxScale);
  assert.equal(farScaleForCoverage(FAR_DEFAULTS.coverageRatio), FAR_DEFAULTS.maxScale);
  assert.equal(farScaleForCoverage(1), FAR_DEFAULTS.minScale);
  assert.equal(farScaleForCoverage(1.5), FAR_DEFAULTS.minScale);
  assert.equal(farScaleForCoverage(NaN), FAR_DEFAULTS.maxScale);
  assert.ok(FAR_DEFAULTS.minScale < FAR_DEFAULTS.scale && FAR_DEFAULTS.scale < FAR_DEFAULTS.maxScale);
  let prev = Infinity;
  for (let c = 0; c <= 1.001; c += 0.05) {
    const s = farScaleForCoverage(c);
    assert.ok(s <= prev, `monotonic at ${c}`);
    assert.ok(s >= FAR_DEFAULTS.minScale && s <= FAR_DEFAULTS.maxScale, `within bounds at ${c}`);
    prev = s;
  }
  const half = farScaleForCoverage(0.81);
  assert.ok(half > farScaleForCoverage(0.95), 'denser screens shrink him more');
  assert.ok(half < FAR_DEFAULTS.maxScale, 'a big window already shrinks him below the loose case');
});

test('guide: pet feet land on the clicked point and the window stays inside the work area', () => {
  const hit = guideTargetFromPoint({ x: 600, y: 760 }, { area: AREA, width: W, height: H });
  assert.deepEqual(hit, { x: 600 - PET_ANCHOR.x, y: 760 - PET_ANCHOR.y });
  assert.equal(hit.x + PET_ANCHOR.x, 600);
  assert.equal(hit.y + PET_ANCHOR.y, 760);

  const topLeft = guideTargetFromPoint({ x: 20, y: 20 }, { area: AREA, width: W, height: H });
  assert.deepEqual(topLeft, { x: 0, y: 0 });
  const bottomRight = guideTargetFromPoint({ x: 1900, y: 1030 }, { area: AREA, width: W, height: H });
  assert.deepEqual(bottomRight, { x: 1920 - W, y: 1040 - H });

  const secondDisplay = { x: 1920, y: 0, width: 1920, height: 1040 };
  const other = guideTargetFromPoint({ x: 2500, y: 760 }, { area: secondDisplay, width: W, height: H });
  assert.deepEqual(other, { x: 2500 - PET_ANCHOR.x, y: 760 - PET_ANCHOR.y });

  assert.equal(guideTargetFromPoint(null, { area: AREA, width: W, height: H }), null);
  assert.equal(guideTargetFromPoint({ x: NaN, y: 10 }, { area: AREA, width: W, height: H }), null);
  assert.equal(guideTargetFromPoint({ x: 10, y: 10 }, { area: null, width: W, height: H }), null);
  assert.equal(guideTargetFromPoint({ x: 10, y: 10 }, { area: AREA, width: 0, height: H }), null);
});

test('roam: opt-in footprint ignores transparent window padding when measuring coverage', () => {
  const sideWindow = { x: 0, y: 0, width: 1100, height: 1040 };
  const current = { x: 700, y: 0 };
  const raw = pickRoamTarget({ current, width: W, height: H, area: AREA, windows: [sideWindow], random: () => 0 });
  assert.ok(raw);
  assert.equal(raw.coverage, 0);
  assert.ok(raw.x >= 1100);

  const withFootprint = pickRoamTarget({
    current,
    width: W,
    height: H,
    area: AREA,
    windows: [sideWindow],
    footprint: petFootprint(1),
    random: () => 0,
  });
  assert.ok(withFootprint);
  assert.equal(withFootprint.coverage, 0);
  assert.equal(withFootprint.x, 1050, 'the visible pet clears the window even though the window frame overlaps it');
});
