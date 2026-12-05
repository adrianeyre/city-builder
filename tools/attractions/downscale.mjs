// node downscale.mjs <sprites4x dir> <repo root>: each 4x master PNG to `<name>@2x.png` and
// `<name>@1x.png` in assets/sprites/<group>/ (Lanczos), and each venue's tool icon (its unturned
// sprite fitted in a square) to assets/icons/<id>@1x.webp and @2x.webp (64 and 128 px).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const [src, root] = process.argv.slice(2);
const require = createRequire(join(root, 'package.json'));
const sharp = require('sharp');
const icons = JSON.parse(readFileSync(join(src, '..', 'icons.json'), 'utf8'));
let n = 0;
for (const group of readdirSync(src)) {
  for (const f of readdirSync(join(src, group)).filter((x) => x.endsWith('.png'))) {
    const base = f.replace(/\.png$/, '');
    const img = sharp(join(src, group, f));
    const { width, height } = await img.metadata();
    for (const [scale, div] of [
      [2, 2],
      [1, 4],
    ]) {
      await sharp(join(src, group, f))
        .resize(Math.round(width / div), Math.round(height / div), { kernel: 'lanczos3' })
        .png({ compressionLevel: 9 })
        .toFile(join(root, 'assets', 'sprites', group, `${base}@${scale}x.png`));
    }
    n++;
    const icon = icons[base];
    if (icon) {
      for (const [scale, size] of [
        [1, 64],
        [2, 128],
      ]) {
        const inner = Math.round(size * 0.94);
        const fitted = await sharp(join(src, group, f))
          .trim()
          .resize(inner, inner, {
            fit: 'contain',
            background: { r: 0, g: 0, b: 0, alpha: 0 },
            kernel: 'lanczos3',
          })
          .toBuffer();
        await sharp({
          create: {
            width: size,
            height: size,
            channels: 4,
            background: { r: 0, g: 0, b: 0, alpha: 0 },
          },
        })
          .composite([{ input: fitted, gravity: 'centre' }])
          .webp({ quality: 92, alphaQuality: 100 })
          .toFile(join(root, 'assets', 'icons', `${icon}@${scale}x.webp`));
      }
    }
  }
}
console.log(`downscaled ${n} sprites`);
