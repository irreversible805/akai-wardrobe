'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { RIGS, CYCLE, stretchPose } = require('../src/renderer/rig');
const { OUTFITS } = require('../src/wardrobe');

const RENDERER = path.join(__dirname, '..', 'src', 'renderer');
const RIG_IDS = Object.keys(RIGS);

test('rig: every outfit has a consistent rig config and matching part PNGs', async () => {
  assert.deepEqual([...RIG_IDS].sort(), OUTFITS.map((o) => o.id).sort(), 'rigs cover exactly the wardrobe outfits');
  for (const id of RIG_IDS) {
    const cfg = RIGS[id];
    assert.ok(cfg, `${id} rig exists`);
    assert.equal(cfg.cycleMs, CYCLE);
    // 手举得更高的套（sweatshirt-mist）画布往上加高了 11px，其余与基准一致
    assert.equal(cfg.canvas.w, 520, `${id} canvas width`);
    assert.equal(cfg.canvas.h, id === 'sweatshirt-mist' ? 894 : 883, `${id} canvas height`);
    for (const key of ['base', 'armL', 'armR']) {
      const file = path.join(RENDERER, cfg.parts[key]);
      assert.ok(fs.existsSync(file), `${key} part exists: ${cfg.parts[key]}`);
      const meta = await sharp(file).metadata();
      assert.equal(meta.width, cfg.canvas.w, `${id} ${key} width`);
      assert.equal(meta.height, cfg.canvas.h, `${id} ${key} height`);
      assert.equal(meta.channels, 4, `${id} ${key} has alpha`);
    }
    for (const arm of [cfg.armL, cfg.armR]) {
      assert.ok(arm.pivot.x > 0 && arm.pivot.x < cfg.canvas.w, `${id} pivot x in canvas`);
      assert.ok(arm.pivot.y > 0 && arm.pivot.y < cfg.canvas.h, `${id} pivot y in canvas`);
      assert.ok(Math.abs(arm.downDeg) > 90, `${id}: horizontal pose must rotate more than 90deg down`);
    }
    assert.ok(cfg.armL.downDeg < 0 && cfg.armR.downDeg > 0, `${id}: left arm swings CCW, right arm CW`);
    assert.ok(cfg.feetY > cfg.canvas.h - 20 && cfg.feetY < cfg.canvas.h, `${id} feet near canvas bottom`);
  }
});

test('rig: stretch timeline envelope (fade in, hold, fade out, push above 1)', () => {
  const p0 = stretchPose(0);
  assert.equal(p0.opacity, 0);
  for (let t = 140; t < 2900; t += 20) {
    assert.equal(stretchPose(t).opacity, 1, `opacity 1 at ${t}`);
  }
  for (let t = 3060; t < CYCLE; t += 20) {
    assert.equal(stretchPose(t).opacity, 0, `opacity 0 at ${t}`);
  }
  // 中段有「再往上顶」：raisedness 超过 1（比关键帧还举高一点）
  let peak = -Infinity;
  for (let t = 1230; t <= 2300; t += 10) {
    const p = stretchPose(t);
    peak = Math.max(peak, p.raisedness);
    assert.ok(p.raisedness >= 1.03, `hold keeps arms up at ${t}: ${p.raisedness}`);
  }
  assert.ok(peak > 1.05, `push phase peaks above keyframe pose: ${peak}`);
  // 循环取模：负值/超周期都折回同一姿态
  assert.deepEqual(stretchPose(CYCLE + 1500), stretchPose(1500));
  assert.deepEqual(stretchPose(-2100), stretchPose(CYCLE - 2100));
});

test('rig: arms stay near keyframe while visible, release only inside fade-out', () => {
  for (const id of RIG_IDS) {
    const cfg = RIGS[id];
    for (let t = 0; t < CYCLE; t += 8) {
      const p = stretchPose(t, id);
      assert.ok(p.opacity >= 0 && p.opacity <= 1);
      assert.ok(p.armLDeg >= cfg.armL.downDeg - 1 && p.armLDeg <= 12, `${id} armL in range at ${t}: ${p.armLDeg}`);
      assert.ok(p.armRDeg >= -12 && p.armRDeg <= cfg.armR.downDeg + 1, `${id} armR in range at ${t}: ${p.armRDeg}`);
      assert.ok(p.bodyScaleY >= 1 && p.bodyScaleY <= 1.06, `${id} bodyScaleY at ${t}: ${p.bodyScaleY}`);
      assert.ok(Math.abs(p.swayDeg) <= 0.6, `${id} sway at ${t}: ${p.swayDeg}`);
      // 可见期内手臂不落到「下垂露馅」的区间（1 - raisedness <= 0.56）
      if (p.opacity >= 0.35) {
        assert.ok(1 - p.raisedness <= 0.56, `${id} visible pose stays in clean release range at ${t}: R=${p.raisedness}`);
      }
    }
    // 完全谢幕时手臂已经落下一大半（给下一次淡入留出空间）
    const gone = stretchPose(3060, id);
    assert.ok(1 - gone.raisedness > 0.55, `${id} release by fade-out end`);
    const tail = stretchPose(3100, id);
    assert.ok(1 - tail.raisedness > 0.6, `${id} release in tail`);
    assert.ok(tail.armLDeg < -80 && tail.armRDeg > 80, `${id} tail arms hang`);
  }
});

test('rig: timeline is frame-continuous while visible (no jumps)', () => {
  const step = 16;
  let prev = stretchPose(0);
  for (let t = step; t <= 3060; t += step) {
    const cur = stretchPose(t);
    assert.ok(Math.abs(cur.armLDeg - prev.armLDeg) < 6, `armL delta at ${t}: ${cur.armLDeg - prev.armLDeg}`);
    assert.ok(Math.abs(cur.armRDeg - prev.armRDeg) < 6, `armR delta at ${t}: ${cur.armRDeg - prev.armRDeg}`);
    assert.ok(Math.abs(cur.bodyScaleY - prev.bodyScaleY) < 0.01, `bodyScaleY delta at ${t}`);
    assert.ok(Math.abs(cur.swayDeg - prev.swayDeg) < 0.1, `sway delta at ${t}`);
    assert.ok(Math.abs(cur.opacity - prev.opacity) < 0.3, `opacity delta at ${t}`);
    prev = cur;
  }
});

test('rig: hands actually move — raised hold vs. dropped tail are far apart', () => {
  const hold = stretchPose(1800);
  const tail = stretchPose(3100);
  assert.ok(hold.armLDeg > -10 && hold.armRDeg < 10, 'on-screen arms are raised up');
  assert.ok(tail.armLDeg < -80 && tail.armRDeg > 80, 'tail arms hang toward downDeg');
  assert.ok(hold.bodyScaleY > 1.04, 'body stretched while holding');
  assert.equal(stretchPose(3200).bodyScaleY, 1);
});
