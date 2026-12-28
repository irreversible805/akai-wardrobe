'use strict';

// 把七套立绘拼成横排对比图（无文字），用于检查比例、配色与边缘抠像质量。
// 同时产出坐姿书桌场景对比图 shots/desks-sheet.png。
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { OUTFITS } = require('../src/wardrobe');

const ROOT = path.join(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src', 'renderer', 'assets', 'outfits');
const OUT = path.join(ROOT, 'shots', 'outfits-sheet.png');
const OUT_DESK = path.join(ROOT, 'shots', 'desks-sheet.png');

const CELL_W = 250;
const CELL_H = 560;
const IMG_H = 500;
const DESK_CELL = 290;
const DESK_IMG = 270;
const BG = { r: 244, g: 238, b: 226, alpha: 1 };

async function main() {
  const layers = [];
  const deskLayers = [];
  for (let i = 0; i < OUTFITS.length; i += 1) {
    const outfit = OUTFITS[i];
    const file = path.join(SRC_DIR, `${outfit.id}.png`);
    if (!fs.existsSync(file)) {
      console.warn('missing', outfit.id);
      continue;
    }
    const img = await sharp(file).resize({ height: IMG_H, fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
    const left = i * CELL_W + Math.round((CELL_W - img.info.width) / 2);
    const top = CELL_H - img.info.height - 16;
    layers.push({ input: img.data, left, top });

    const deskFile = path.join(SRC_DIR, `${outfit.id}-desk.png`);
    if (fs.existsSync(deskFile)) {
      const desk = await sharp(deskFile).resize({ height: DESK_IMG, fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
      deskLayers.push({
        input: desk.data,
        left: i * DESK_CELL + Math.round((DESK_CELL - desk.info.width) / 2),
        top: DESK_CELL - desk.info.height - 12,
      });
    }
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  await sharp({
    create: { width: CELL_W * OUTFITS.length, height: CELL_H, channels: 4, background: BG },
  })
    .composite(layers)
    .png()
    .toFile(OUT);
  console.log('wrote', OUT);
  if (deskLayers.length) {
    await sharp({
      create: { width: DESK_CELL * OUTFITS.length, height: DESK_CELL, channels: 4, background: BG },
    })
      .composite(deskLayers)
      .png()
      .toFile(OUT_DESK);
    console.log('wrote', OUT_DESK);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
