'use strict';

// 伸懒腰骨骼剪纸：把 ImageGen 关键帧抠绿 → 按对齐参数映射到统一画布 → 按「手臂多边形 ∪ 肩关节圆盘」
// 切出 stretch-base / stretch-arm-l / stretch-arm-r 三张全画布 RGBA 部件。
// 每套衣服的原始坐标配置在 scripts/rig-outfits.json（坐标都是该套 raw 1024x1792 像素）；
// 画布统一 520x883（手举得高的套件顶部自动加高），底部锚定、水平居中，人物与站姿立绘同高对齐。

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { keyGreen, alphaBBox } = require('./process-standees');

const ROOT = path.join(__dirname, '..');
const CONFIG_SRC = path.join(__dirname, 'rig-outfits.json');
const RIG_ROOT = path.join(ROOT, 'src', 'renderer', 'assets', 'outfits', 'rig');
const DATA_OUT = path.join(ROOT, 'src', 'renderer', 'rig-data.js');
const SHOTS_DIR = path.join(ROOT, 'shots', 'rigfit');

const RAW_W = 1024;
const RAW_H = 1792;
// 对齐基准画布：500x883 是衬衫版验证过的规格；统一加宽到 520 容下风衣宽袖，中心 x=260。
const CANVAS_W = 520;
const BASE_H = 883;

function loadOutfits() {
  return JSON.parse(fs.readFileSync(CONFIG_SRC, 'utf8'));
}

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inArm(rx, ry, arm) {
  const dx = rx - arm.pivot[0];
  const dy = ry - arm.pivot[1];
  if (dx * dx + dy * dy <= arm.radius * arm.radius) {
    if (arm.guardX != null && rx < arm.guardX) return false;
    return true;
  }
  return pointInPoly(rx, ry, arm.poly);
}

// raw → 画布几何：rw/rh 缩放后的像素坐标，再裁掉 (left, top)
async function alignedKeyframe(cfg) {
  const src = path.join(ROOT, cfg.raw);
  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== RAW_W || info.height !== RAW_H) throw new Error(`unexpected raw size ${info.width}x${info.height}: ${cfg.raw}`);
  const keyed = keyGreen(data, info.width, info.height);
  const bb = alphaBBox(keyed, info.width, info.height);
  const rw = Math.round(RAW_W * cfg.s);
  const rh = Math.round(RAW_H * cfg.s);
  const sx = rw / RAW_W;
  const sy = rh / RAW_H;
  const [ax, ay] = cfg.anchor;
  const [tx0, ty0] = cfg.target;
  const tx = tx0 + (CANVAS_W - 500) / 2;
  // 手举得比 500x883 基准画布更高时，往上加高画布（底部锚定不变，人物位置不随之移动）
  const extraTop = Math.max(0, Math.ceil(-(ty0 + (bb.y0 - ay) * sy)));
  const W = CANVAS_W;
  const H = BASE_H + extraTop;
  const ty = ty0 + extraTop;
  const left = Math.round(ax * sx - tx);
  const top = Math.round(ay * sy - ty);
  if (top < 0 || top + H > rh) {
    throw new Error(`crop out of frame for ${cfg.raw}: left=${left} top=${top} W=${W} H=${H} rw=${rw} rh=${rh}`);
  }
  // 画布加宽后左右可能超出缩放图边界；只要人物（bbox）完整在框内，缺的列当透明补齐
  const srcX0 = Math.max(0, left);
  const srcX1 = Math.min(rw, left + W);
  const dstX0 = srcX0 - left;
  if (bb.x0 * sx < srcX0 - 1 || (bb.x1 + 1) * sx > srcX1 + 1) {
    throw new Error(`figure clipped for ${cfg.raw}: bbox x[${bb.x0}..${bb.x1}] -> [${(bb.x0 * sx).toFixed(1)}..${((bb.x1 + 1) * sx).toFixed(1)}] vs src [${srcX0}..${srcX1}]`);
  }
  const resized = await sharp(keyed, { raw: { width: RAW_W, height: RAW_H, channels: 4 } })
    .resize(rw, rh, { fit: 'fill', kernel: 'lanczos3' })
    .raw()
    .toBuffer();
  const out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    resized.copy(out, (y * W + dstX0) * 4, ((top + y) * rw + srcX0) * 4, ((top + y) * rw + srcX1) * 4);
  }
  return { rgba: out, W, H, sx, sy, left, top, extraTop, bboxRaw: bb };
}

function geoFor(cfg, frame) {
  return { W: frame.W, H: frame.H, sx: frame.sx, sy: frame.sy, left: frame.left, top: frame.top, leftArm: cfg.left, rightArm: cfg.right };
}

// 2x2 超采样得到 0..1 覆盖率掩膜，边缘抗锯齿
function buildMasks(geo) {
  const { W, H, sx, sy, left, top } = geo;
  const mL = new Float32Array(W * H);
  const mR = new Float32Array(W * H);
  const SUB = [0.25, 0.75];
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      let cl = 0;
      let cr = 0;
      for (const syy of SUB) {
        for (const sxx of SUB) {
          const rx = (x + sxx + left) / sx;
          const ry = (y + syy + top) / sy;
          if (inArm(rx, ry, geo.leftArm)) cl += 1;
          if (inArm(rx, ry, geo.rightArm)) cr += 1;
        }
      }
      mL[y * W + x] = cl / 4;
      mR[y * W + x] = cr / 4;
    }
  }
  return { mL, mR };
}

// 腋下补片（web）：R>1 顶举时手臂绕肩点向内上方转，袖窿缝下方会张开一条背景缝；
// 在 base 沿缝的袖子一侧多留一条原图纸料，手臂转开后露出来补住缝（静止时被手臂图完全盖住）。
const WEB_D = 26; // raw px 带宽（须大于最大张口 ~14px）

function buildWeb(rgba, mL, mR, geo) {
  const { W, H, sx, sy, left, top } = geo;
  const wL = new Float32Array(W * H);
  const wR = new Float32Array(W * H);
  const DIRS = 12;
  const ring = [];
  for (let k = 0; k < DIRS; k += 1) {
    const a = (k / DIRS) * Math.PI * 2;
    ring.push([Math.cos(a) * WEB_D, Math.sin(a) * WEB_D]);
  }
  const alphaAt = (rx, ry) => {
    const cx = Math.round(rx * sx - left);
    const cy = Math.round(ry * sy - top);
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) return 0;
    return rgba[(cy * W + cx) * 4 + 3];
  };
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = y * W + x;
      const rx = (x + 0.5 + left) / sx;
      const ry = (y + 0.5 + top) / sy;
      if (mL[i] > 0 && ry > geo.leftArm.pivot[1] + geo.leftArm.radius * 0.7) {
        for (const [dx, dy] of ring) {
          if (alphaAt(rx + dx, ry + dy) > 128 && !inArm(rx + dx, ry + dy, geo.leftArm)) { wL[i] = mL[i]; break; }
        }
      }
      if (mR[i] > 0 && ry > geo.rightArm.pivot[1] + geo.rightArm.radius * 0.7) {
        for (const [dx, dy] of ring) {
          if (alphaAt(rx + dx, ry + dy) > 128 && !inArm(rx + dx, ry + dy, geo.rightArm)) { wR[i] = mR[i]; break; }
        }
      }
    }
  }
  return { wL, wR };
}

function cutParts(rgba, mL, mR, web, W, H) {
  const base = Buffer.alloc(W * H * 4);
  const armL = Buffer.alloc(W * H * 4);
  const armR = Buffer.alloc(W * H * 4);
  const wL = web ? web.wL : null;
  const wR = web ? web.wR : null;
  for (let i = 0; i < W * H; i += 1) {
    const o = i * 4;
    const a = rgba[o + 3];
    const l = mL[i];
    const r = mR[i];
    const ml = Math.max(0, l - (wL ? wL[i] : 0));
    const mr = Math.max(0, r - (wR ? wR[i] : 0));
    const mb = Math.max(0, 1 - ml - mr);
    armL[o] = rgba[o]; armL[o + 1] = rgba[o + 1]; armL[o + 2] = rgba[o + 2]; armL[o + 3] = Math.round(a * l);
    armR[o] = rgba[o]; armR[o + 1] = rgba[o + 1]; armR[o + 2] = rgba[o + 2]; armR[o + 3] = Math.round(a * r);
    base[o] = rgba[o]; base[o + 1] = rgba[o + 1]; base[o + 2] = rgba[o + 2]; base[o + 3] = Math.round(a * mb);
  }
  return { base, armL, armR };
}

function checker(W, H, seed) {
  const buf = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const c = ((x >> 5) + (y >> 5) + seed) % 2 === 0 ? 236 : 222;
      const o = (y * W + x) * 3;
      buf[o] = c + 6;
      buf[o + 1] = c + 2;
      buf[o + 2] = c - 6;
    }
  }
  return buf;
}

// 绕 pivot 旋转 deg 度（CSS rotate 语义：正 = 屏幕顺时针），逆映射 + 预乘 alpha 双线性采样
function rotateAbout(rgba, deg, pivot, W, H) {
  if (!deg) return rgba;
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const [px, py] = pivot;
  const out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const dx = x + 0.5 - px;
      const dy = y + 0.5 - py;
      const ix = px + c * dx + s * dy - 0.5;
      const iy = py - s * dx + c * dy - 0.5;
      const x0 = Math.floor(ix);
      const y0 = Math.floor(iy);
      const fx = ix - x0;
      const fy = iy - y0;
      let ar = 0;
      let ag = 0;
      let ab = 0;
      let aa = 0;
      for (let j = 0; j < 2; j += 1) {
        const yy = y0 + j;
        if (yy < 0 || yy >= H) continue;
        const wy = j === 0 ? 1 - fy : fy;
        for (let i = 0; i < 2; i += 1) {
          const xx = x0 + i;
          if (xx < 0 || xx >= W) continue;
          const w = (i === 0 ? 1 - fx : fx) * wy;
          const o = (yy * W + xx) * 4;
          const a = rgba[o + 3] / 255;
          if (a === 0) continue;
          const wa = w * a;
          ar += rgba[o] * wa;
          ag += rgba[o + 1] * wa;
          ab += rgba[o + 2] * wa;
          aa += wa;
        }
      }
      if (aa > 0) {
        const o = (y * W + x) * 4;
        out[o] = Math.round(ar / aa);
        out[o + 1] = Math.round(ag / aa);
        out[o + 2] = Math.round(ab / aa);
        out[o + 3] = Math.round(Math.min(1, aa) * 255);
      }
    }
  }
  return out;
}

function canvasPivot(pivotRaw, geo) {
  return [pivotRaw[0] * geo.sx - geo.left, pivotRaw[1] * geo.sy - geo.top];
}

async function compositePose(parts, thetaL, thetaR, geo, bgSeed = 0) {
  const { W, H } = geo;
  const toPng = (rgba) => sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
  const bgPng = (buf) => sharp(buf, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
  const armL = await toPng(rotateAbout(parts.armL, thetaL, canvasPivot(geo.leftArm.pivot, geo), W, H));
  const armR = await toPng(rotateAbout(parts.armR, thetaR, canvasPivot(geo.rightArm.pivot, geo), W, H));
  return sharp(await bgPng(checker(W, H, bgSeed)))
    .composite([
      { input: await toPng(parts.base) },
      { input: armL },
      { input: armR },
    ])
    .png()
    .toBuffer();
}

// 由部件远端（手+袖口）质心方向推出手臂自然下垂角度：CSS rotate 从关键帧姿态转到垂直向下所需角度
function computeDownDeg(armPart, pivotCanvas, radiusCanvas, W, H) {
  let sumX = 0;
  let sumY = 0;
  let n = 0;
  const rMin = radiusCanvas * 1.8;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (armPart[(y * W + x) * 4 + 3] < 128) continue;
      const dx = x - pivotCanvas[0];
      const dy = y - pivotCanvas[1];
      if (dx * dx + dy * dy < rMin * rMin) continue;
      sumX += x;
      sumY += y;
      n += 1;
    }
  }
  if (!n) throw new Error('empty arm part');
  const ang = (Math.atan2(sumY / n - pivotCanvas[1], sumX / n - pivotCanvas[0]) * 180) / Math.PI;
  let deg = 90 - ang;
  while (deg > 180) deg -= 360;
  while (deg <= -180) deg += 360;
  return Number(deg.toFixed(1));
}

async function writeDebugShots(parts, geo, id) {
  const { W, H } = geo;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const toPng = (rgba) => sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
  const bgPng = (buf) => sharp(buf, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
  const tiles = [];
  for (const [buf, seed] of [[parts.base, 0], [parts.armL, 1], [parts.armR, 0]]) {
    const t = await sharp(await bgPng(checker(W, H, seed)))
      .composite([{ input: await toPng(buf) }])
      .png()
      .toBuffer();
    tiles.push(t);
  }
  await sharp({ create: { width: W * 3 + 20, height: H, channels: 3, background: { r: 40, g: 40, b: 40 } } })
    .composite(tiles.map((t, i) => ({ input: t, left: i * (W + 10), top: 0 })))
    .png()
    .toFile(path.join(SHOTS_DIR, `${id}-parts-preview.png`));

  const dl = geo.leftArm.downDeg;
  const dr = geo.rightArm.downDeg;
  const poses = [[0, 0], [dl * 0.45, dr * 0.45], [dl * 0.8, dr * 0.8], [dl, dr]];
  const strip = [];
  for (let i = 0; i < poses.length; i += 1) {
    const png = await compositePose(parts, poses[i][0], poses[i][1], geo, 0);
    strip.push(await sharp(png).resize(260, Math.round((H * 260) / W)).png().toBuffer());
  }
  const th = Math.round((H * 260) / W);
  await sharp({ create: { width: 260 * 4 + 15, height: th, channels: 3, background: { r: 40, g: 40, b: 40 } } })
    .composite(strip.map((t, i) => ({ input: t, left: i * 265, top: 0 })))
    .png()
    .toFile(path.join(SHOTS_DIR, `${id}-sim-poses.png`));

  const downPng = await compositePose(parts, dl, dr, geo, 0);
  await sharp(downPng)
    .extract({ left: 130, top: 90, width: 260, height: 300 })
    .resize(520, 600, { kernel: 'nearest' })
    .png()
    .toFile(path.join(SHOTS_DIR, `${id}-down-shoulders.png`));
}

function writeRigData(all) {
  const body = JSON.stringify(all, null, 1);
  const js = `// 由 scripts/process-rig.js 生成，勿手改（配置在 scripts/rig-outfits.json）。
(function (root, factory) {
  const data = factory();
  if (typeof module === 'object' && module.exports) module.exports = data;
  else root.AkaiRigData = data;
})(typeof self !== 'undefined' ? self : this, function () {
  return { RIGS: ${body} };
});
`;
  fs.writeFileSync(DATA_OUT, js);
}

async function processOne(id, cfg) {
  const frame = await alignedKeyframe(cfg);
  const geo = geoFor(cfg, frame);
  const { mL, mR } = buildMasks(geo);
  const web = buildWeb(frame.rgba, mL, mR, geo);
  const parts = cutParts(frame.rgba, mL, mR, web, geo.W, geo.H);
  const outDir = path.join(RIG_ROOT, id);
  fs.mkdirSync(outDir, { recursive: true });
  const save = (buf, name) => sharp(buf, { raw: { width: geo.W, height: geo.H, channels: 4 } })
    .png({ compressionLevel: 9 }).toFile(path.join(outDir, name));
  await save(parts.base, 'stretch-base.png');
  await save(parts.armL, 'stretch-arm-l.png');
  await save(parts.armR, 'stretch-arm-r.png');

  const pivL = canvasPivot(geo.leftArm.pivot, geo);
  const pivR = canvasPivot(geo.rightArm.pivot, geo);
  const radL = geo.leftArm.radius * ((geo.sx + geo.sy) / 2);
  const radR = geo.rightArm.radius * ((geo.sx + geo.sy) / 2);
  if (cfg.left.downDeg == null) geo.leftArm.downDeg = computeDownDeg(parts.armL, pivL, radL, geo.W, geo.H);
  if (cfg.right.downDeg == null) geo.rightArm.downDeg = computeDownDeg(parts.armR, pivR, radR, geo.W, geo.H);
  const cfgOut = {
    canvas: { w: geo.W, h: geo.H },
    feetY: Number((frame.bboxRaw.y1 * geo.sy - geo.top).toFixed(2)),
    armL: { pivot: { x: Number(pivL[0].toFixed(2)), y: Number(pivL[1].toFixed(2)) }, downDeg: geo.leftArm.downDeg },
    armR: { pivot: { x: Number(pivR[0].toFixed(2)), y: Number(pivR[1].toFixed(2)) }, downDeg: geo.rightArm.downDeg },
    parts: {
      base: `assets/outfits/rig/${id}/stretch-base.png`,
      armL: `assets/outfits/rig/${id}/stretch-arm-l.png`,
      armR: `assets/outfits/rig/${id}/stretch-arm-r.png`,
    },
    cycleMs: 3600,
  };
  if (!process.env.RIG_NO_SIM) await writeDebugShots(parts, geo, id);
  console.log(id, JSON.stringify(cfgOut));
  console.log(`  frame ${geo.W}x${geo.H} (extraTop=${frame.extraTop}) scale ${geo.sx.toFixed(5)},${geo.sy.toFixed(5)} crop left=${geo.left} top=${geo.top} feet=${cfgOut.feetY}`);
  return cfgOut;
}

async function main() {
  const all = loadOutfits();
  const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const ids = only.length ? only : Object.keys(all);
  const out = {};
  for (const id of ids) {
    if (!all[id]) throw new Error(`unknown outfit ${id}`);
    out[id] = await processOne(id, all[id]);
  }
  if (!only.length) {
    writeRigData(out);
    console.log('wrote', path.relative(ROOT, DATA_OUT));
  }
  console.log('wrote parts to', path.relative(ROOT, RIG_ROOT));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  loadOutfits, pointInPoly, inArm, alignedKeyframe, geoFor, buildMasks, buildWeb, cutParts,
  rotateAbout, compositePose, canvasPivot, computeDownDeg, processOne, CANVAS_W, BASE_H, WEB_D,
};
