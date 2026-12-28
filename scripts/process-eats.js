'use strict';

// 把 ImageGen 产出的绿幕进食场景抠成透明 PNG：
// assets/raw/eats/<clip>/<outfitId>.png → src/renderer/assets/outfits/<outfitId>-<clip>.png。
// 与书桌坐姿场景共用同一套抠像与固定裁切窗口，换装/换食物时书桌与人物位置不跳动。

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { OUTFITS } = require('../src/wardrobe');
const { FOOD_CLIPS } = require('../src/rhythm');
const { keyGreen, normalize, GLOW_BOX, OUT_DIR } = require('./process-desks');

const RAW_DIR = path.join(__dirname, '..', 'assets', 'raw', 'eats');

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const dirs = fs.readdirSync(RAW_DIR, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const d of dirs) {
    const clip = d.name;
    if (!FOOD_CLIPS.includes(clip)) {
      console.warn('skip (unknown clip):', clip);
      continue;
    }
    const dir = path.join(RAW_DIR, clip);
    const report = [];
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.png'))) {
      const id = path.basename(f, '.png');
      if (!OUTFITS.some((o) => o.id === id)) {
        console.warn('skip (not in OUTFITS):', clip, f);
        continue;
      }
      const { data, info } = await sharp(path.join(dir, f)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const keyed = keyGreen(data, info.width, info.height, GLOW_BOX);
      const r = await normalize(keyed, info.width, info.height, path.join(OUT_DIR, `${id}-${clip}.png`));
      report.push({ id, ...r });
    }
    console.log(`${clip}: ${report.length} processed`);
    const missing = OUTFITS.filter((o) => !report.some((r) => r.id === o.id));
    if (missing.length) console.warn(`  missing for ${clip}: ${missing.map((o) => o.id).join(', ')}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
