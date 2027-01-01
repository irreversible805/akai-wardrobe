'use strict';

// 进食骨骼剪纸（试点 eatBowl）：把「挑起面条」关键帧 K 与「右臂放下」补洞底图 R 抠绿 → 同一裁切缩放进
// 560x560 画布 → 按配置多边形切出 eat-base / eat-arm / eat-noodles 三张全画布图层。
//   base    = K，但「手臂 ∪ 面条」洞区用 R 的像素补上（只在 K 不透明处补，透明洞保持透明）；静止时可复现 K
//   arm     = K 里的右手 + 筷子；noodles = K 里垂下的面条束（含搭在筷尖上的卷）
// 每项配置在 scripts/eat-rig-outfits.json（多边形/pivot/anchor 都是 raw 1024x1280 坐标）；
// 无参全量运行才写 src/renderer/eat-rig-data.js，带 key 只出该项部件与调试图。

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { keyGreen, GLOW_BOX, CANVAS_W, CANVAS_H } = require('./process-desks');
const { pointInPoly, rotateAbout } = require('./process-rig');

const ROOT = path.join(__dirname, '..');
const CONFIG_SRC = path.join(__dirname, 'eat-rig-outfits.json');
const DATA_OUT = path.join(ROOT, 'src', 'renderer', 'eat-rig-data.js');
const OUT_ROOT = path.join(ROOT, 'src', 'renderer', 'assets', 'outfits', 'eat-rig');
const SHOTS_DIR = path.join(ROOT, 'shots', 'eat-rig');

const RAW_W = 1024;
const RAW_H = 1280;
// 与 process-desks.normalize 相同的裁切/缩放/居中参数（560 画布，524x544 内容，left 18 top 8）
const CROP = { left: 56, top: 176, width: 905, height: 940 };
const PAD = 8;
const SCALE = Math.min((CANVAS_W - PAD * 2) / CROP.width, (CANVAS_H - PAD * 2) / CROP.height);
const OUT_W = Math.round(CROP.width * SCALE);
const OUT_H = Math.round(CROP.height * SCALE);
const OFF_X = Math.round((CANVAS_W - OUT_W) / 2);
const OFF_Y = Math.round((CANVAS_H - OUT_H) / 2);
const SX = OUT_W / CROP.width;
const SY = OUT_H / CROP.height;
const CSS_W = 418;

function rawToCanvas([rx, ry]) {
  return { x: Number((OFF_X + (rx - CROP.left) * SX).toFixed(2)), y: Number((OFF_Y + (ry - CROP.top) * SY).toFixed(2)) };
}

function loadOutfits() {
  return JSON.parse(fs.readFileSync(CONFIG_SRC, 'utf8'));
}

async function keyedCanvas(rawPath) {
  const { data, info } = await sharp(rawPath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== RAW_W || info.height !== RAW_H) throw new Error(`unexpected raw size ${info.width}x${info.height}: ${rawPath}`);
  const keyed = keyGreen(data, info.width, info.height, GLOW_BOX);
  const cropped = Buffer.alloc(CROP.width * CROP.height * 4);
  for (let y = 0; y < CROP.height; y += 1) {
    keyed.copy(cropped, y * CROP.width * 4, ((CROP.top + y) * RAW_W + CROP.left) * 4, ((CROP.top + y) * RAW_W + CROP.left + CROP.width) * 4);
  }
  const resized = await sharp(cropped, { raw: { width: CROP.width, height: CROP.height, channels: 4 } })
    .resize({ width: OUT_W, height: OUT_H, fit: 'fill', kernel: 'lanczos3' })
    .raw()
    .toBuffer();
  const out = Buffer.alloc(CANVAS_W * CANVAS_H * 4);
  for (let y = 0; y < OUT_H; y += 1) {
    resized.copy(out, ((OFF_Y + y) * CANVAS_W + OFF_X) * 4, y * OUT_W * 4, (y + 1) * OUT_W * 4);
  }
  return out;
}

// 2x2 超采样覆盖率掩膜（画布空间），采样点映回 raw 坐标判多边形
function coverage(poly) {
  const m = new Float32Array(CANVAS_W * CANVAS_H);
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(rawToCanvas([Math.min(...xs), 0]).x) - 1);
  const x1 = Math.min(CANVAS_W - 1, Math.ceil(rawToCanvas([Math.max(...xs), 0]).x) + 1);
  const y0 = Math.max(0, Math.floor(rawToCanvas([0, Math.min(...ys)]).y) - 1);
  const y1 = Math.min(CANVAS_H - 1, Math.ceil(rawToCanvas([0, Math.max(...ys)]).y) + 1);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      let c = 0;
      for (const sy of [0.25, 0.75]) {
        for (const sx of [0.25, 0.75]) {
          const rx = CROP.left + (x + sx - OFF_X) / SX;
          const ry = CROP.top + (y + sy - OFF_Y) / SY;
          if (pointInPoly(rx, ry, poly)) c += 1;
        }
      }
      m[y * CANVAS_W + x] = c / 4;
    }
  }
  return m;
}

// 三图层拆分：arm/noodles 取 K 的像素乘覆盖率；base = K 与 R 按 t = 洞区覆盖 × K 不透明度 混合
// （t=1 的洞区内部完全是 R；K 透明处 t=0 保持 K 的透明；边界环上 K≈R 的区域只差 ≤0.25·|K−R|）
function cutLayers(Kc, Rc, mL, mN) {
  const N = CANVAS_W * CANVAS_H;
  const base = Buffer.alloc(N * 4);
  const arm = Buffer.alloc(N * 4);
  const noodles = Buffer.alloc(N * 4);
  for (let i = 0; i < N; i += 1) {
    const o = i * 4;
    const n = mN[i];
    const a = mL[i] * (1 - mN[i]);
    const ka = Kc[o + 3] / 255;
    const ra = Rc[o + 3] / 255;
    arm[o] = Kc[o]; arm[o + 1] = Kc[o + 1]; arm[o + 2] = Kc[o + 2]; arm[o + 3] = Math.round(Kc[o + 3] * a);
    noodles[o] = Kc[o]; noodles[o + 1] = Kc[o + 1]; noodles[o + 2] = Kc[o + 2]; noodles[o + 3] = Math.round(Kc[o + 3] * n);
    const t = (1 - (1 - a) * (1 - n)) * ka;
    if (t <= 0) {
      base[o] = Kc[o]; base[o + 1] = Kc[o + 1]; base[o + 2] = Kc[o + 2]; base[o + 3] = Kc[o + 3];
      continue;
    }
    const ba = ka * (1 - t) + ra * t;
    if (ba <= 1e-6) continue;
    base[o] = Math.round((Kc[o] * ka * (1 - t) + Rc[o] * ra * t) / ba);
    base[o + 1] = Math.round((Kc[o + 1] * ka * (1 - t) + Rc[o + 1] * ra * t) / ba);
    base[o + 2] = Math.round((Kc[o + 2] * ka * (1 - t) + Rc[o + 2] * ra * t) / ba);
    base[o + 3] = Math.round(ba * 255);
  }
  return { base, arm, noodles };
}

// ---------- 离线合成（与渲染层 CSS 变换同语义） ----------

function samplePremult(rgba, W, H, ix, iy, out, o) {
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
      const q = (yy * W + xx) * 4;
      const a = rgba[q + 3] / 255;
      if (a === 0) continue;
      const wa = w * a;
      ar += rgba[q] * wa;
      ag += rgba[q + 1] * wa;
      ab += rgba[q + 2] * wa;
      aa += wa;
    }
  }
  if (aa > 0) {
    out[o] = Math.round(ar / aa);
    out[o + 1] = Math.round(ag / aa);
    out[o + 2] = Math.round(ab / aa);
    out[o + 3] = Math.round(Math.min(1, aa) * 255);
  }
}

// CSS: transform-origin anchor; transform: translate(dx,dy) rotate(deg) scaleY(s) → p' = O + d + R·S·(p−O)
function warpNoodles(rgba, deg, scaleY, dx, dy, anchor, W, H) {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const [ox, oy] = anchor;
  const out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const qx = x + 0.5 - ox - dx;
      const qy = y + 0.5 - oy - dy;
      const ux = c * qx + s * qy;
      const uy = (-s * qx + c * qy) / scaleY;
      samplePremult(rgba, W, H, ox + ux - 0.5, oy + uy - 0.5, out, (y * W + x) * 4);
    }
  }
  return out;
}

// 直通 alpha 图层按 over 叠到 premult 累加器（Float32 4 通道/像素）
function overLayer(acc, rgba, dx = 0, dy = 0) {
  const W = CANVAS_W;
  const H = CANVAS_H;
  for (let y = 0; y < H; y += 1) {
    const sy = y - dy;
    if (sy < 0 || sy >= H) continue;
    for (let x = 0; x < W; x += 1) {
      const sx = x - dx;
      if (sx < 0 || sx >= W) continue;
      const o = (sy * W + sx) * 4;
      const a = rgba[o + 3] / 255;
      if (a === 0) continue;
      const q = (y * W + x) * 4;
      const inv = 1 - a;
      acc[q] = rgba[o] * a + acc[q] * inv;
      acc[q + 1] = rgba[o + 1] * a + acc[q + 1] * inv;
      acc[q + 2] = rgba[o + 2] * a + acc[q + 2] * inv;
      acc[q + 3] = a + acc[q + 3] * inv;
    }
  }
}

function flatten(acc, bg) {
  // bg: Buffer W*H*3 或 null（保留透明）
  const W = CANVAS_W;
  const H = CANVAS_H;
  const out = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i += 1) {
    const q = i * 4;
    const a = acc[q + 3];
    if (bg) {
      const inv = 1 - a;
      out[q] = Math.round(acc[q] + bg[i * 3] * inv);
      out[q + 1] = Math.round(acc[q + 1] + bg[i * 3 + 1] * inv);
      out[q + 2] = Math.round(acc[q + 2] + bg[i * 3 + 2] * inv);
      out[q + 3] = 255;
    } else if (a > 1e-6) {
      out[q] = Math.round(acc[q] / a);
      out[q + 1] = Math.round(acc[q + 1] / a);
      out[q + 2] = Math.round(acc[q + 2] / a);
      out[q + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  return out;
}

function poseLayers(parts, cfgOut, pose) {
  const armImg = rotateAbout(parts.arm, pose.armDeg, [cfgOut.arm.pivot.x, cfgOut.arm.pivot.y], CANVAS_W, CANVAS_H);
  const noodlesImg = warpNoodles(parts.noodles, pose.noodleDeg, pose.noodleScaleY, pose.noodleDx, pose.noodleDy,
    [cfgOut.noodles.anchor.x, cfgOut.noodles.anchor.y], CANVAS_W, CANVAS_H);
  return { armImg, noodlesImg };
}

function composePose(parts, cfgOut, pose, bg) {
  const { armImg, noodlesImg } = poseLayers(parts, cfgOut, pose);
  const acc = new Float32Array(CANVAS_W * CANVAS_H * 4);
  const shift = Math.round(pose.bobY || 0);
  overLayer(acc, parts.base, 0, shift);
  overLayer(acc, armImg, 0, shift);
  overLayer(acc, noodlesImg, 0, shift);
  return flatten(acc, bg);
}

function grayBg(seed = 0) {
  const buf = Buffer.alloc(CANVAS_W * CANVAS_H * 3);
  for (let y = 0; y < CANVAS_H; y += 1) {
    for (let x = 0; x < CANVAS_W; x += 1) {
      const c = ((x >> 5) + (y >> 5) + seed) % 2 === 0 ? 236 : 222;
      const o = (y * CANVAS_W + x) * 3;
      buf[o] = c + 6; buf[o + 1] = c + 2; buf[o + 2] = c - 6;
    }
  }
  return buf;
}

// ---------- 调试图 ----------

async function writeMaskOverlay(slug, cfg) {
  const raw = path.join(ROOT, cfg.key);
  const crop = { left: 305, top: 555, width: 250, height: 165 };
  const zoom = 3;
  const W = crop.width * zoom;
  const H = crop.height * zoom;
  const zoomed = await sharp(raw).extract(crop).resize(W, H, { kernel: 'lanczos3' }).png().toBuffer();
  const toSvgPts = (poly) => poly.map(([rx, ry]) => `${((rx - crop.left) * zoom).toFixed(1)},${((ry - crop.top) * zoom).toFixed(1)}`).join(' ');
  const lines = [];
  for (let rx = Math.ceil(crop.left / 10) * 10; rx <= crop.left + crop.width; rx += 10) {
    const x = (rx - crop.left) * zoom;
    const strong = rx % 50 === 0;
    lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${strong ? '#ff2d55' : '#fff'}" stroke-opacity="${strong ? 0.9 : 0.28}" stroke-width="${strong ? 1.2 : 0.6}"/>`);
    if (rx % 20 === 0) lines.push(`<text x="${x + 2}" y="14" font-size="12" font-family="Arial" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${rx}</text>`);
  }
  for (let ry = Math.ceil(crop.top / 10) * 10; ry <= crop.top + crop.height; ry += 10) {
    const y = (ry - crop.top) * zoom;
    const strong = ry % 50 === 0;
    lines.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${strong ? '#ff2d55' : '#fff'}" stroke-opacity="${strong ? 0.9 : 0.28}" stroke-width="${strong ? 1.2 : 0.6}"/>`);
    if (ry % 20 === 0) lines.push(`<text x="2" y="${y - 3}" font-size="12" font-family="Arial" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${ry}</text>`);
  }
  lines.push(`<polygon points="${toSvgPts(cfg.arm.poly)}" fill="none" stroke="#ff2d55" stroke-width="2.2"/>`);
  lines.push(`<polygon points="${toSvgPts(cfg.noodles.poly)}" fill="none" stroke="#1e90ff" stroke-width="2.2"/>`);
  [[cfg.arm.pivot[0], cfg.arm.pivot[1], '#ff2d55', 5], [cfg.noodles.anchor[0], cfg.noodles.anchor[1], '#1e90ff', 5]].forEach(([rx, ry, col, r]) => {
    lines.push(`<circle cx="${((rx - crop.left) * zoom).toFixed(1)}" cy="${((ry - crop.top) * zoom).toFixed(1)}" r="${r}" fill="${col}" stroke="#fff" stroke-width="1.5"/>`);
  });
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${lines.join('')}</svg>`);
  await sharp(zoomed).composite([{ input: svg }]).png().toFile(path.join(SHOTS_DIR, `${slug}-mask.png`));
}

async function writeDebug(b) {
  const { id, cfg, cfgOut, parts, eatPose } = b;
  const slug = id.replace(/\|/g, '-');
  const W = CANVAS_W;
  const H = CANVAS_H;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await writeMaskOverlay(slug, cfg);

  // 部件三联（棋盘底）
  const tiles = [];
  for (const [buf, seed] of [[parts.base, 0], [parts.arm, 1], [parts.noodles, 0]]) {
    const bg = grayBg(seed);
    const acc = new Float32Array(W * H * 4);
    overLayer(acc, buf);
    tiles.push(await sharp(flatten(acc, bg), { raw: { width: W, height: H, channels: 4 } }).png().toBuffer());
  }
  await sharp({ create: { width: W * 3 + 20, height: H, channels: 3, background: { r: 40, g: 40, b: 40 } } })
    .composite(tiles.map((t, i) => ({ input: t, left: i * (W + 10), top: 0 })))
    .png()
    .toFile(path.join(SHOTS_DIR, `${slug}-parts.png`));

  // 静止恒等校验：t=0 合成应还原 K
  const Kc = await keyedCanvas(path.join(ROOT, cfg.key));
  const pose0 = eatPose(0, id);
  const rest = composePose(parts, cfgOut, pose0, null);
  let maxD = 0;
  let n6 = 0;
  let n16 = 0;
  let sum = 0;
  for (let i = 0; i < W * H; i += 1) {
    const q = i * 4;
    const d = Math.max(Math.abs(rest[q] - Kc[q]), Math.abs(rest[q + 1] - Kc[q + 1]), Math.abs(rest[q + 2] - Kc[q + 2]), Math.abs(rest[q + 3] - Kc[q + 3]));
    if (d > maxD) maxD = d;
    if (d > 6) n6 += 1;
    if (d > 16) n16 += 1;
    sum += d;
  }
  console.log(`  identity t=0: maxDiff=${maxD} >6:${n6}px >16:${n16}px mean=${(sum / (W * H)).toFixed(3)}`);

  // 关键帧合成（棋盘底）
  const bg = grayBg(0);
  const frames = [0, 380, 720, 1060, 1400, 1850, 2000, 2150];
  const strip = [];
  for (const ms of frames) {
    const png = composePose(parts, cfgOut, eatPose(ms, id), bg);
    if (ms === 720 || ms === 1060 || ms === 1850) {
      await sharp(png, { raw: { width: W, height: H, channels: 4 } }).png().toFile(path.join(SHOTS_DIR, `${slug}-sim-${ms}.png`));
    }
    strip.push(await sharp(png, { raw: { width: W, height: H, channels: 4 } }).resize(260, 260).png().toBuffer());
  }
  await sharp({ create: { width: 260 * frames.length + 5 * (frames.length - 1), height: 260, channels: 3, background: { r: 40, g: 40, b: 40 } } })
    .composite(strip.map((t, i) => ({ input: t, left: i * 265, top: 0 })))
    .png()
    .toFile(path.join(SHOTS_DIR, `${slug}-sim-strip.png`));

  // 峰值局部放大：手/袖口 与 筷尖/面条卷
  const peak = composePose(parts, cfgOut, eatPose(1060, id), bg);
  const peakRest = composePose(parts, cfgOut, eatPose(0, id), bg);
  const zooms = [
    ['hand', { left: 158, top: 238, width: 108, height: 80 }, 5],
    ['tip', { left: 228, top: 244, width: 80, height: 80 }, 6],
  ];
  for (const [name, rect, z] of zooms) {
    const a = await sharp(peakRest, { raw: { width: W, height: H, channels: 4 } }).extract(rect).resize(rect.width * z, rect.height * z, { kernel: 'nearest' }).png().toBuffer();
    const c = await sharp(peak, { raw: { width: W, height: H, channels: 4 } }).extract(rect).resize(rect.width * z, rect.height * z, { kernel: 'nearest' }).png().toBuffer();
    await sharp({ create: { width: rect.width * z * 2 + 10, height: rect.height * z, channels: 3, background: { r: 40, g: 40, b: 40 } } })
      .composite([{ input: a, left: 0, top: 0 }, { input: c, left: rect.width * z + 10, top: 0 }])
      .png()
      .toFile(path.join(SHOTS_DIR, `${slug}-zoom-${name}.png`));
  }
  // 峰值整图落盘（灰度底）供细看
  await sharp(peak, { raw: { width: W, height: H, channels: 4 } }).extract({ left: 130, top: 200, width: 300, height: 240 }).resize(900, 720, { kernel: 'lanczos3' })
    .png().toFile(path.join(SHOTS_DIR, `${slug}-peak.png`));
}

function writeData(rigs) {
  const body = JSON.stringify(rigs, null, 1);
  const js = `// 由 scripts/process-eat-rig.js 生成，勿手改（配置在 scripts/eat-rig-outfits.json）。
(function (root, factory) {
  const data = factory();
  if (typeof module === 'object' && module.exports) module.exports = data;
  else root.AkaiEatRigData = data;
})(typeof self !== 'undefined' ? self : this, function () {
  return { EAT_RIGS: ${body} };
});
`;
  fs.writeFileSync(DATA_OUT, js);
}

async function buildOne(id, cfg) {
  const Kc = await keyedCanvas(path.join(ROOT, cfg.key));
  const Rc = await keyedCanvas(path.join(ROOT, cfg.rest));
  const mL = coverage(cfg.arm.poly);
  const mN = coverage(cfg.noodles.poly);
  const parts = cutLayers(Kc, Rc, mL, mN);
  const slug = id.replace(/\|/g, '-');
  const outDir = path.join(OUT_ROOT, slug);
  fs.mkdirSync(outDir, { recursive: true });
  const save = (buf, name) => sharp(buf, { raw: { width: CANVAS_W, height: CANVAS_H, channels: 4 } })
    .png({ compressionLevel: 9 }).toFile(path.join(outDir, name));
  await save(parts.base, 'eat-base.png');
  await save(parts.arm, 'eat-arm.png');
  await save(parts.noodles, 'eat-noodles.png');
  const cfgOut = {
    canvas: { w: CANVAS_W, h: CANVAS_H },
    cssW: CSS_W,
    cycleMs: cfg.cycleMs || 2600,
    arm: { pivot: rawToCanvas(cfg.arm.pivot), liftDeg: cfg.arm.liftDeg },
    noodles: { anchor: rawToCanvas(cfg.noodles.anchor), stretch: cfg.noodles.stretch, swayDeg: cfg.noodles.swayDeg },
    parts: {
      base: `assets/outfits/eat-rig/${slug}/eat-base.png`,
      arm: `assets/outfits/eat-rig/${slug}/eat-arm.png`,
      noodles: `assets/outfits/eat-rig/${slug}/eat-noodles.png`,
    },
  };
  console.log(id, JSON.stringify(cfgOut));
  return { id, cfg, cfgOut, parts };
}

async function main() {
  const all = loadOutfits();
  const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const ids = only.length ? only : Object.keys(all);
  const built = [];
  for (const id of ids) {
    if (!all[id]) throw new Error(`unknown eat-rig ${id}`);
    built.push(await buildOne(id, all[id]));
  }
  let rigs = {};
  if (only.length) {
    try { rigs = require(DATA_OUT).EAT_RIGS || {}; } catch { rigs = {}; }
  }
  for (const b of built) rigs[b.id] = b.cfgOut;
  writeData(rigs);
  console.log('wrote', path.relative(ROOT, DATA_OUT));
  if (!process.env.EAT_RIG_NO_SIM) {
    delete require.cache[require.resolve(path.join(ROOT, 'src', 'renderer', 'eat-rig.js'))];
    delete require.cache[require.resolve(DATA_OUT)];
    const { eatPose } = require(path.join(ROOT, 'src', 'renderer', 'eat-rig.js'));
    for (const b of built) await writeDebug({ ...b, eatPose });
  }
  console.log('wrote parts to', path.relative(ROOT, OUT_ROOT));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  loadOutfits, keyedCanvas, coverage, cutLayers, warpNoodles, rotateAbout, overLayer, flatten,
  composePose, poseLayers, rawToCanvas, buildOne, CROP, OFF_X, OFF_Y, SX, SY, CANVAS_W, CANVAS_H, OUT_ROOT,
};
