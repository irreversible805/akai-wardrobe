'use strict';

// 由 shots/ 的实拍截图与 outfits 成品生成 docs/images/ 的 README 配图。
// 前置：npm run sheet（对比图）与 npx electron . --shot shots（窗口实拍）。
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { FOOD_MENU } = require('../src/rhythm');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'shots');
const OUTFITS = path.join(ROOT, 'src', 'renderer', 'assets', 'outfits');
const OUT = path.join(ROOT, 'docs', 'images');

const BG = '#F4EEE2';
const INK = '#3B2F23';
const MUTED = '#7A6A55';
const FONT = 'Microsoft YaHei';

function must(name) {
  const p = path.join(SHOTS, name);
  if (!fs.existsSync(p)) throw new Error(`缺少 shots/${name}：先跑 npm run sheet 与 npx electron . --shot shots`);
  return p;
}

async function copyShot(name, out) {
  await sharp(must(name)).png({ compressionLevel: 9 }).toFile(path.join(OUT, out));
}

function textSvg(width, height, items) {
  const body = items
    .map((t) => `<text x="${t.x}" y="${t.y}" text-anchor="${t.anchor || 'middle'}" font-family="${FONT}" font-size="${t.size || 17}" font-weight="${t.weight || 400}" fill="${t.fill || MUTED}">${t.text}</text>`)
    .join('');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`);
}

async function compose(outName, width, height, layers) {
  await sharp({ create: { width, height, channels: 3, background: BG } })
    .composite(layers)
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT, outName));
  console.log('wrote docs/images/' + outName, `${width}x${height}`);
}

// 关键帧横排：每帧裁切/缩放到等高格，下方配时间标签
async function strip(outName, frames, { crop, cellW, pad = 24, gap = 12, labelH = 36 }) {
  const cells = [];
  for (const f of frames) {
    let img = sharp(must(f.file));
    if (crop) img = img.extract(crop);
    const buf = await img.resize({ width: cellW }).png().toBuffer({ resolveWithObject: true });
    cells.push({ label: f.label, data: buf.data, h: buf.info.height });
  }
  const cellH = Math.max(...cells.map((c) => c.h));
  const width = pad * 2 + cells.length * cellW + (cells.length - 1) * gap;
  const height = pad * 2 + cellH + labelH;
  const layers = [];
  const labels = [];
  cells.forEach((c, i) => {
    const left = pad + i * (cellW + gap);
    layers.push({ input: c.data, left, top: pad });
    labels.push({ x: left + cellW / 2, y: pad + cellH + 25, text: c.label });
  });
  layers.push({ input: textSvg(width, height, labels), left: 0, top: 0 });
  await compose(outName, width, height, layers);
}

// 十六样吃喝：同一套穿搭 × 16 个食物场景，4x4 网格 + 菜名
async function foodsGrid(outName, outfitId) {
  const cols = 4;
  const cellW = 200;
  const imgH = Math.round((544 / 524) * cellW);
  const labelH = 30;
  const pad = 26;
  const gapX = 14;
  const gapY = 8;
  const rows = Math.ceil(FOOD_MENU.length / cols);
  const width = pad * 2 + cols * cellW + (cols - 1) * gapX;
  const height = pad * 2 + rows * (imgH + labelH) + (rows - 1) * gapY;
  const layers = [];
  const labels = [];
  for (let i = 0; i < FOOD_MENU.length; i += 1) {
    const item = FOOD_MENU[i];
    const buf = await sharp(path.join(OUTFITS, `${outfitId}-${item.clip}.png`))
      .resize({ width: cellW })
      .png()
      .toBuffer({ resolveWithObject: true });
    const col = i % cols;
    const row = Math.floor(i / cols);
    const left = pad + col * (cellW + gapX);
    const top = pad + row * (imgH + labelH + gapY);
    layers.push({ input: buf.data, left, top });
    labels.push({ x: left + cellW / 2, y: top + imgH + 22, text: item.name, size: 17, fill: INK });
  }
  layers.push({ input: textSvg(width, height, labels), left: 0, top: 0 });
  await compose(outName, width, height, layers);
}

// 1280x640 社交预览图（在仓库 Settings → Social preview 上传）
async function socialPreview(outName) {
  const W = 1280;
  const H = 640;
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FAF5EC"/><stop offset="1" stop-color="#E7D9C2"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/></svg>`
  );
  const base = await sharp(bg).png().toBuffer();
  const layers = [];
  const ids = ['trench-cream', 'shirt-ivory', 'cardigan-navy'];
  const figureH = 600;
  let x = 44;
  for (const id of ids) {
    const buf = await sharp(path.join(OUTFITS, `${id}.png`)).resize({ height: figureH }).png().toBuffer({ resolveWithObject: true });
    layers.push({ input: buf.data, left: x, top: H - 16 - buf.info.height });
    x += buf.info.width + 10;
  }
  layers.push({
    input: textSvg(W, H, [
      { x: 720, y: 268, anchor: 'start', size: 92, weight: 700, fill: INK, text: '阿楷 · 衣橱' },
      { x: 726, y: 336, anchor: 'start', size: 34, fill: '#6B5B45', text: '可换装的学者桌宠' },
      { x: 726, y: 404, anchor: 'start', size: 24, text: '周一至周日七套素雅穿搭 · 专注书桌 · 十六种吃喝' },
      { x: 726, y: 444, anchor: 'start', size: 24, text: '骨骼剪纸动画 · 分心护盾 · 手机专注监督' },
      { x: 726, y: 590, anchor: 'start', size: 20, text: 'Electron · Windows 10/11 x64 · MIT License' },
    ]),
    left: 0,
    top: 0,
  });
  await sharp(base)
    .composite(layers)
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT, outName));
  console.log('wrote docs/images/' + outName, `${W}x${H}`);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  await copyShot('outfits-sheet.png', 'outfits.png');
  await copyShot('desks-sheet.png', 'desks.png');
  await copyShot('panel.png', 'wardrobe.png');
  await copyShot('pet-focus.png', 'focus.png');
  await copyShot('pet-dock.png', 'dock.png');
  await copyShot('sheet-feed.png', 'feed.png');
  await copyShot('sheet-stats.png', 'stats.png');
  console.log('copied 7 shots');

  await foodsGrid('foods.png', 'trench-cream');

  await strip(
    'noodle-lift.png',
    [
      { file: 'eatrig-bowl-00-rest.png', label: '0.0s  坐定' },
      { file: 'eatrig-bowl-07-up.png', label: '0.7s  挑起' },
      { file: 'eatrig-bowl-11-pull.png', label: '1.1s  再顶' },
      { file: 'eatrig-bowl-15-shake.png', label: '1.5s  抖着保持' },
    ],
    { crop: { left: 105, top: 415, width: 330, height: 260 }, cellW: 396 }
  );

  await strip(
    'stretch.png',
    [
      { file: 'rig-stretch-04-raise.png', label: '0.4s  抬手' },
      { file: 'rig-stretch-12-push.png', label: '1.2s  再顶' },
      { file: 'rig-stretch-18-hold.png', label: '1.8s  保持微颤' },
      { file: 'rig-stretch-27-release.png', label: '2.7s  卸力' },
    ],
    { crop: { left: 0, top: 0, width: 539, height: 800 }, cellW: 250 }
  );

  await socialPreview('social-preview.png');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
