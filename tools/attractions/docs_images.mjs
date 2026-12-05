// The docs' pictures as WebP, from the renders and the map sprites.
//   node tools/attractions/docs_images.mjs <render dir> <repo root> <frame>...
// Each `<render dir>/<name>.png` (from `docs_render.py`) becomes
// `docs/images/explore-models/<name>.webp`; each frame given (`buildings/tankmuseum_l1_5x4_a`,
// `vehicles/car-hyper-gt-silver_l1_1x1_xp`) has its 2x map sprite made
// `docs/images/models/<name>.webp`, a Building's no wider than 560 px.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const [renders, root, ...frames] = process.argv.slice(2);
for (const f of readdirSync(renders).filter((n) => n.endsWith('.png'))) {
  await sharp(join(renders, f))
    .webp({ quality: 82 })
    .toFile(join(root, 'docs/images/explore-models', f.replace(/\.png$/, '.webp')));
}
for (const frame of frames) {
  const [group, name] = frame.split('/');
  let img = sharp(join(root, 'assets/sprites', group, `${name}@2x.png`));
  if (group === 'buildings') img = img.resize({ width: 560, withoutEnlargement: true });
  const out = join(root, 'docs/images/models', `${name}.webp`);
  const info = await img.webp({ quality: 85 }).toFile(out);
  console.log(`${name} ${info.width}x${info.height}`);
}
