'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { EAT_RIGS, CYCLE, eatPose } = require('../src/renderer/eat-rig');
const { OUTFITS } = require('../src/wardrobe');

const RENDERER = path.join(__dirname, '..', 'src', 'renderer');
const RIG_IDS = Object.keys(EAT_RIGS);
const OUTFIT_IDS = new Set(OUTFITS.map((o) => o.id));

async function alphaCount(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let n = 0;
  for (let i = 3; i < data.length; i += info.channels) if (data[i] > 8) n += 1;
  return n;
}

test('eat-rig: pilot config exists and every key is a valid outfit|eatVariant with matching part PNGs', async () => {
  assert.ok(RIG_IDS.includes('shirt-ivory|eatBowl'), 'pilot rig shirt-ivory|eatBowl present');
  for (const id of RIG_IDS) {
    const [outfit, mood, extra] = id.split('|');
    assert.ok(OUTFIT_IDS.has(outfit), `${id}: outfit exists in wardrobe`);
    assert.ok(/^eat[A-Z]/.test(mood), `${id}: mood is an eat variant`);
    assert.equal(extra, undefined, `${id}: key is outfit|mood`);
    const cfg = EAT_RIGS[id];
    assert.equal(cfg.cycleMs, CYCLE, `${id} cycleMs`);
    assert.equal(cfg.canvas.w, 560, `${id} canvas width`);
    assert.equal(cfg.canvas.h, 560, `${id} canvas height`);
    assert.equal(cfg.cssW, 418, `${id} cssW matches eat scene width`);
    assert.ok(cfg.arm.liftDeg > 0 && cfg.arm.liftDeg <= 16, `${id} liftDeg in range`);
    assert.ok(cfg.noodles.stretch > 0 && cfg.noodles.stretch <= 0.3, `${id} stretch in range`);
    assert.ok(cfg.noodles.swayDeg > 0 && cfg.noodles.swayDeg <= 6, `${id} swayDeg in range`);
    for (const pt of [cfg.arm.pivot, cfg.noodles.anchor]) {
      assert.ok(pt.x > 0 && pt.x < cfg.canvas.w && pt.y > 0 && pt.y < cfg.canvas.h, `${id} rig point in canvas`);
    }
    for (const key of ['base', 'arm', 'noodles']) {
      const file = path.join(RENDERER, cfg.parts[key]);
      assert.ok(fs.existsSync(file), `${key} part exists: ${cfg.parts[key]}`);
      const meta = await sharp(file).metadata();
      assert.equal(meta.width, cfg.canvas.w, `${id} ${key} width`);
      assert.equal(meta.height, cfg.canvas.h, `${id} ${key} height`);
      assert.equal(meta.channels, 4, `${id} ${key} has alpha`);
    }
    const [baseN, armN, noodleN] = await Promise.all(['base', 'arm', 'noodles'].map((k) => alphaCount(path.join(RENDERER, cfg.parts[k]))));
    assert.ok(baseN > 10000, `${id} base carries the scene`);
    assert.ok(armN > 400 && noodleN > 400, `${id} arm/noodles layers are non-empty (${armN}/${noodleN})`);
    assert.ok(baseN + armN + noodleN < cfg.canvas.w * cfg.canvas.h * 1.6, `${id} parts stay compact`);
  }
});

test('eat-rig: rest phase is the identity pose; cycle wraps cleanly', () => {
  for (const id of RIG_IDS) {
    for (const t of [0, 80, 159]) {
      const p = eatPose(t, id);
      assert.ok(p.effort === 0, `no effort at ${t}`);
      assert.ok(p.armDeg === 0, `arm at rest at ${t}`);
      assert.ok(p.noodleDx === 0 && p.noodleDy === 0, `noodles at rest at ${t}`);
      assert.ok(p.noodleDeg === 0, `noodleDeg at rest at ${t}`);
      assert.equal(p.noodleScaleY, 1);
      assert.ok(p.bobY === 0, `bob at rest at ${t}`);
    }
    // 收势之后回到零
    for (const t of [2520, 2599]) {
      const p = eatPose(t, id);
      assert.ok(p.effort === 0, `settled at ${t}`);
      assert.equal(p.noodleScaleY, 1);
      assert.ok(p.bobY === 0, `bob settled at ${t}`);
    }
    assert.deepEqual(eatPose(CYCLE + 1500, id), eatPose(1500, id));
    assert.deepEqual(eatPose(-900, id), eatPose(CYCLE - 900, id));
  }
});

test('eat-rig: noodles ride the chopsticks (anchor follows the arm transform exactly)', () => {
  for (const id of RIG_IDS) {
    const cfg = EAT_RIGS[id];
    const P = cfg.arm.pivot;
    const A = cfg.noodles.anchor;
    for (let t = 0; t < CYCLE; t += 40) {
      const p = eatPose(t, id);
      const th = (p.armDeg * Math.PI) / 180;
      const vx = A.x - P.x;
      const vy = A.y - P.y;
      const ax = P.x + vx * Math.cos(th) - vy * Math.sin(th);
      const ay = P.y + vx * Math.sin(th) + vy * Math.cos(th);
      assert.ok(Math.abs(ax - (A.x + p.noodleDx)) < 1e-6, `${id} anchor x follows arm at ${t}`);
      assert.ok(Math.abs(ay - (A.y + p.noodleDy)) < 1e-6, `${id} anchor y follows arm at ${t}`);
      // noodles 的旋转角 = 手臂角 + 小幅摆动：s=1、sway=0 时与手臂是同一个刚体变换
      const sway = p.noodleDeg - p.armDeg;
      assert.ok(Math.abs(sway) <= cfg.noodles.swayDeg + 1e-9, `${id} sway bounded at ${t}: ${sway}`);
    }
  }
});

test('eat-rig: lift envelope peaks while the hand pulls noodles up, stays in sane bounds', () => {
  for (const id of RIG_IDS) {
    const cfg = EAT_RIGS[id];
    let maxEffort = 0;
    let minArm = 0;
    let maxScale = 1;
    let minBob = 0;
    let maxDeg = 0;
    for (let t = 0; t < CYCLE; t += 8) {
      const p = eatPose(t, id);
      assert.ok(Number.isFinite(p.armDeg) && Number.isFinite(p.noodleDx) && Number.isFinite(p.noodleDy), `${id} finite at ${t}`);
      assert.ok(p.effort >= 0 && p.effort <= 1.15, `${id} effort in range at ${t}: ${p.effort}`);
      assert.ok(p.armDeg <= 0 && p.armDeg >= -cfg.arm.liftDeg * 1.15, `${id} arm lifts CCW within bound at ${t}: ${p.armDeg}`);
      assert.ok(p.noodleScaleY >= 1 && p.noodleScaleY <= 1 + cfg.noodles.stretch * 1.15, `${id} stretch bounded at ${t}: ${p.noodleScaleY}`);
      assert.ok(p.bobY <= 0 && p.bobY >= -2, `${id} bob is a small upward float at ${t}: ${p.bobY}`);
      maxEffort = Math.max(maxEffort, p.effort);
      minArm = Math.min(minArm, p.armDeg);
      maxScale = Math.max(maxScale, p.noodleScaleY);
      minBob = Math.min(minBob, p.bobY);
      maxDeg = Math.max(maxDeg, Math.abs(p.noodleDeg));
    }
    assert.ok(maxEffort > 1.05, `${id} pulls above the keyframe pose: ${maxEffort}`);
    assert.ok(minArm < -cfg.arm.liftDeg, `${id} chopstick hand rises above keyframe: ${minArm}`);
    assert.ok(maxScale > 1 + cfg.noodles.stretch * 0.9, `${id} noodles stretch at peak: ${maxScale}`);
    assert.ok(minBob < -0.8, `${id} body floats up a little at peak: ${minBob}`);
    assert.ok(maxDeg > cfg.noodles.swayDeg * 0.5, `${id} noodles swing while lifting: ${maxDeg}`);
    // 关键节点：t=720 挑起到位（R=1），t=1060 再顶（R=1.1）
    const up = eatPose(720, id);
    assert.ok(Math.abs(up.armDeg + cfg.arm.liftDeg) < 1e-6, `${id} t=720 arm at keyframe lift`);
    const pull = eatPose(1060, id);
    assert.ok(Math.abs(pull.effort - 1.1) < 1e-9, `${id} t=1060 pulls above keyframe`);
    assert.ok(Math.abs(pull.noodleScaleY - (1 + cfg.noodles.stretch * 1.1)) < 1e-9, `${id} t=1060 stretch`);
  }
});

test('eat-rig: timeline is frame-continuous across the whole loop', () => {
  for (const id of RIG_IDS) {
    const step = 16;
    let prev = eatPose(0, id);
    for (let t = step; t <= CYCLE; t += step) {
      const cur = eatPose(t, id);
      assert.ok(Math.abs(cur.armDeg - prev.armDeg) < 1.2, `${id} armDeg step at ${t}: ${cur.armDeg - prev.armDeg}`);
      assert.ok(Math.abs(cur.noodleDx - prev.noodleDx) < 1.2, `${id} noodleDx step at ${t}`);
      assert.ok(Math.abs(cur.noodleDy - prev.noodleDy) < 1.2, `${id} noodleDy step at ${t}`);
      assert.ok(Math.abs(cur.noodleDeg - prev.noodleDeg) < 1.2, `${id} noodleDeg step at ${t}`);
      assert.ok(Math.abs(cur.noodleScaleY - prev.noodleScaleY) < 0.008, `${id} noodleScaleY step at ${t}`);
      assert.ok(Math.abs(cur.bobY - prev.bobY) < 0.3, `${id} bobY step at ${t}`);
      prev = cur;
    }
    // 回落到 0 的那一帧（2072→2088 附近）不允许瞬间弹回
    const a = eatPose(2072, id);
    const b = eatPose(2088, id);
    assert.ok(Math.abs(a.effort - b.effort) < 0.08, `${id} fall-to-zero is continuous: ${a.effort} → ${b.effort}`);
  }
});

test('eat-rig: extra outfit|mood keys fall back to a known rig instead of throwing', () => {
  const p = eatPose(1060, 'no-such|eatNothing');
  assert.ok(Number.isFinite(p.armDeg) && p.armDeg < 0);
});
