'use strict';

// 把 ImageGen 产出的绿幕坐姿书桌场景抠成透明 PNG：
// 抠绿（含台灯暖光还原）→ 按统一的固定窗口裁切（七张原图的书桌/头顶位置实测一致）→ 缩放居中进 560x560 画布。
// 七套用同一个裁切窗口和画布，换装时书桌与人物位置完全不跳动。

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { OUTFITS } = require('../src/wardrobe');

const ROOT = path.join(__dirname, '..');
const RAW_DIR = path.join(ROOT, 'assets', 'raw', 'desks');
const OUT_DIR = path.join(ROOT, 'src', 'renderer', 'assets', 'outfits');
const CANVAS_W = 560;
const CANVAS_H = 560;
const PAD = 8;
// 1024x1280 原图上的统一裁切窗口：头顶 ~210，桌脚底 ~1040，书桌左右 74..943
const CROP = { left: 56, top: 176, width: 905, height: 940 };

// 台灯附近的黄绿光晕（归一化坐标，针对 1024x1280 原图：灯罩在左下方）
const GLOW_BOX = { x0: 0, y0: 0.28, x1: 0.4, y1: 0.64 };

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isGlow(r, g, b) {
  return g > 112 && r > 60 && b < 0.55 * g && g - b > 95 && r <= 1.16 * g;
}

function keyGreen(rgb, w, h, glow) {
  const n = w * h;
  const gnMin = 40;
  const gMin = 95;
  const greenness = new Int16Array(n);
  const isGreen = new Uint8Array(n);
  const bx0 = glow ? glow.x0 * w : 0;
  const bx1 = glow ? glow.x1 * w : 0;
  const by0 = glow ? glow.y0 * h : 0;
  const by1 = glow ? glow.y1 * h : 0;
  const inGlowBox = (i) => {
    if (!glow) return false;
    const x = i % w;
    const y = (i - x) / w;
    return x >= bx0 && x < bx1 && y >= by0 && y < by1;
  };
  for (let i = 0; i < n; i += 1) {
    const r = rgb[i * 3];
    const g = rgb[i * 3 + 1];
    const b = rgb[i * 3 + 2];
    const gn = g - Math.max(r, b);
    greenness[i] = gn;
    if (gn > gnMin && g > gMin && !(inGlowBox(i) && isGlow(r, g, b))) isGreen[i] = 1;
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
    if (inGlowBox(i) && isGlow(r, g, b)) {
      // 黄绿光晕还原成半透明暖黄光
      const t = clamp((r - 90) / 140, 0, 1);
      rgba[o] = 255;
      rgba[o + 1] = Math.round(204 + 20 * t);
      rgba[o + 2] = Math.round(126 - 34 * t);
      rgba[o + 3] = Math.round(255 * Math.pow(t, 0.85));
      continue;
    }
    const d = dist[i];
    if (d <= 3) {
      const gn = greenness[i];
      alpha = Math.round(255 * clamp(1 - (gn - 16) / 30, 0, 1));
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
    rgba[o + 3] = clamp(alpha, 0, 255);
  }

  // 丢弃小块残留（<20 像素）
  const seen = new Uint8Array(n);
  const keep = new Uint8Array(n);
  for (let start = 0; start < n; start += 1) {
    if (seen[start] || rgba[start * 4 + 3] < 14) continue;
    head = 0;
    tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      const push = (j) => {
        if (!seen[j] && rgba[j * 4 + 3] >= 14) {
          seen[j] = 1;
          queue[tail++] = j;
        }
      };
      if (x > 0) push(idx - 1);
      if (x < w - 1) push(idx + 1);
      if (y > 0) push(idx - w);
      if (y < h - 1) push(idx + w);
    }
    if (tail >= 20) {
      for (let q = 0; q < tail; q += 1) keep[queue[q]] = 1;
    }
  }
  for (let i = 0; i < n; i += 1) {
    if (!keep[i]) rgba[i * 4 + 3] = 0;
  }
  return rgba;
}

async function normalize(rgba, w, h, outPath) {
  const { left, top, width: cw, height: ch } = CROP;
  if (left + cw > w || top + ch > h) throw new Error(`image ${w}x${h} smaller than crop window`);
  const cropped = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y += 1) {
    rgba.copy(cropped, y * cw * 4, ((top + y) * w + left) * 4, ((top + y) * w + left + cw) * 4);
  }
  const innerW = CANVAS_W - PAD * 2;
  const innerH = CANVAS_H - PAD * 2;
  const scale = Math.min(innerW / cw, innerH / ch);
  const outW = Math.max(1, Math.round(cw * scale));
  const outH = Math.max(1, Math.round(ch * scale));
  const resized = await sharp(cropped, { raw: { width: cw, height: ch, channels: 4 } })
    .resize({ width: outW, height: outH, fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toBuffer();
  await sharp({
    create: { width: CANVAS_W, height: CANVAS_H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{
      input: resized,
      left: Math.round((CANVAS_W - outW) / 2),
      top: Math.round((CANVAS_H - outH) / 2),
    }])
    .png({ compressionLevel: 9 })
    .toFile(outPath);
  return { outW, outH };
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
    const keyed = keyGreen(data, info.width, info.height, GLOW_BOX);
    const outPath = path.join(OUT_DIR, `${id}-desk.png`);
    const r = await normalize(keyed, info.width, info.height, outPath);
    report.push({ id, srcW: info.width, srcH: info.height, ...r });
  }
  for (const r of report) {
    console.log(`${r.id}-desk: ${r.srcW}x${r.srcH} -> ${r.outW}x${r.outH} in ${CANVAS_W}x${CANVAS_H}`);
  }
  const missing = OUTFITS.filter((o) => !report.some((r) => r.id === o.id));
  if (missing.length) console.warn('missing desk scene:', missing.map((o) => o.id).join(', '));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { keyGreen, normalize, GLOW_BOX, CANVAS_W, CANVAS_H, OUT_DIR };
