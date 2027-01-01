'use strict';

// 把 ImageGen 产出的绿幕立绘抠成透明 PNG：抠绿 → 裁到人物外框 → 统一人物高 760px → 四周留边。
// 原版米白风衣（akai 项目 idle.png）走同一套归一化，保证七套比例一致。

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { OUTFITS } = require('../src/wardrobe');

const ROOT = path.join(__dirname, '..');
const RAW_DIR = path.join(ROOT, 'assets', 'raw', 'outfits');
const OUT_DIR = path.join(ROOT, 'src', 'renderer', 'assets', 'outfits');
const CLASSIC_SRC = process.env.AKAI_IDLE
  || 'C:/Users/redsun/Documents/Qoder/2026-12-25/774ae591/src/renderer/assets/characters/idle.png';
const TARGET_H = 760;
const PAD = 12;
const CLASSIC_ID = 'trench-cream';

function keyGreen(rgb, w, h) {
  const n = w * h;
  const greenness = new Int16Array(n);
  const isGreen = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const r = rgb[i * 3];
    const g = rgb[i * 3 + 1];
    const b = rgb[i * 3 + 2];
    const gn = g - Math.max(r, b);
    greenness[i] = gn;
    if (gn > 40 && g > 95) isGreen[i] = 1;
  }

  const dist = new Uint8Array(n).fill(255);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i += 1) {
    if (isGreen[i]) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const idx = queue[head++];
    const d = dist[idx];
    if (d >= 4) continue;
    const x = idx % w;
    const y = (idx - x) / w;
    const next = d + 1;
    const visit = (j) => {
      if (dist[j] > next) {
        dist[j] = next;
        queue[tail++] = j;
      }
    };
    if (x > 0) visit(idx - 1);
    if (x < w - 1) visit(idx + 1);
    if (y > 0) visit(idx - w);
    if (y < h - 1) visit(idx + w);
  }

  const rgba = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    if (isGreen[i]) continue;
    let r = rgb[i * 3];
    let g = rgb[i * 3 + 1];
    let b = rgb[i * 3 + 2];
    let alpha = 255;
    const d = dist[i];
    if (d <= 3) {
      const gn = greenness[i];
      alpha = Math.round(255 * Math.min(1, Math.max(0, 1 - (gn - 16) / 30)));
      if (d <= 2) alpha = Math.round(alpha * (d === 1 ? 0.78 : 0.92));
      if (gn > 12) {
        const cap = Math.max(r, b) + 2;
        if (g > cap) g = cap;
        r = Math.min(255, Math.round(r * 1.02));
        b = Math.min(255, Math.round(b * 1.03));
      }
    }
    rgba[o] = r;
    rgba[o + 1] = g;
    rgba[o + 2] = b;
    rgba[o + 3] = alpha;
  }
  return rgba;
}

function alphaBBox(rgba, w, h) {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (rgba[(y * w + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) throw new Error('empty alpha bbox');
  return { x0, y0, x1, y1 };
}

async function normalize(rgba, w, h, outPath) {
  const { x0, y0, x1, y1 } = alphaBBox(rgba, w, h);
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const cropped = Buffer.alloc(bw * bh * 4);
  for (let y = 0; y < bh; y += 1) {
    rgba.copy(cropped, y * bw * 4, ((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + bw) * 4);
  }
  const resized = await sharp(cropped, { raw: { width: bw, height: bh, channels: 4 } })
    .resize({ height: TARGET_H, fit: 'inside', kernel: 'lanczos3' })
    .png({ compressionLevel: 9 })
    .toBuffer({ resolveWithObject: true });
  const outW = resized.info.width + PAD * 2;
  const outH = resized.info.height + PAD * 2;
  await sharp({
    create: { width: outW, height: outH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: resized.data, left: PAD, top: PAD }])
    .png({ compressionLevel: 9 })
    .toFile(outPath);
  return { outW, outH, bw, bh };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const report = [];

  const raws = fs.readdirSync(RAW_DIR).filter((f) => f.endsWith('.png'));
  for (const f of raws) {
    const id = path.basename(f, '.png');
    if (!OUTFITS.some((o) => o.id === id)) {
      console.warn('skip (not in OUTFITS):', f);
      continue;
    }
    const { data, info } = await sharp(path.join(RAW_DIR, f)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const keyed = keyGreen(data, info.width, info.height);
    const outPath = path.join(OUT_DIR, `${id}.png`);
    const r = await normalize(keyed, info.width, info.height, outPath);
    report.push({ id, ...r });
  }

  // 原版立绘：已经是透明 PNG，只需裁边归一化
  if (fs.existsSync(CLASSIC_SRC)) {
    const { data, info } = await sharp(CLASSIC_SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const r = await normalize(data, info.width, info.height, path.join(OUT_DIR, `${CLASSIC_ID}.png`));
    report.push({ id: CLASSIC_ID, ...r });
  } else {
    console.warn('classic idle.png not found:', CLASSIC_SRC);
  }

  for (const r of report) {
    console.log(`${r.id}: bbox ${r.bw}x${r.bh} -> ${r.outW}x${r.outH}`);
  }
  const missing = OUTFITS.filter((o) => !report.some((r) => r.id === o.id));
  if (missing.length) console.warn('missing:', missing.map((o) => o.id).join(', '));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { keyGreen, normalize, alphaBBox, TARGET_H, PAD };
