/**
 * Renders every icon and the share image in `public/` from the SVG sources in `src/brand/`:
 * favicons for browser tabs, Apple touch and Android/PWA icons (plain and maskable), Windows
 * tiles, the Safari pinned tab, and the 1200x630 Open Graph image for link previews.
 *
 * Run `pnpm brand` after changing a source SVG, and commit the output: the build does not run it,
 * so CI does not depend on the fonts the share image is set in.
 */
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { BRAND, SITE_URL } from '../src/brand/site.ts';
import { fullBleedIconSvg, ico, OG_HEIGHT, OG_WIDTH, ogImageSvg } from './lib/brand.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const brand = (name: string) => join(ROOT, 'src', 'brand', name);
const pub = (name: string) => join(ROOT, 'public', name);

const iconSvg = await readFile(brand('icon.svg'), 'utf8');
// Sizes up to 48px use a simplified mark that stays legible at 16px.
const smallSvg = await readFile(brand('icon-small.svg'), 'utf8');
const fullBleed = fullBleedIconSvg(iconSvg, BRAND.tile);
// Windows tiles sit on their own coloured square, so the art can be larger than the safe zone.
const tileSvg = fullBleedIconSvg(iconSvg, BRAND.tile, 0.86);

/** Rasterises at the target size (not scaled up from a small render), so edges stay crisp. */
const png = (svg: string, size: number) =>
  sharp(Buffer.from(svg), { density: Math.max(72, (72 * size) / 64) })
    .resize(size, size)
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();

const write = async (name: string, data: Promise<Buffer> | Buffer) =>
  writeFile(pub(name), await data);

const favicons = await Promise.all(
  [16, 32, 48].map(async (size) => ({ size, data: await png(smallSvg, size) })),
);

await Promise.all([
  write('favicon.ico', ico(favicons)),
  copyFile(brand('icon-small.svg'), pub('favicon.svg')),
  copyFile(brand('icon.svg'), pub('icon.svg')),
  copyFile(brand('safari-pinned-tab.svg'), pub('safari-pinned-tab.svg')),
  write('favicon-16x16.png', png(smallSvg, 16)),
  write('favicon-32x32.png', png(smallSvg, 32)),
  // Google Search shows a favicon that is a multiple of 48px.
  write('favicon-96x96.png', png(iconSvg, 96)),
  write('icon-192.png', png(iconSvg, 192)),
  write('icon-512.png', png(iconSvg, 512)),
  write('icon-maskable-192.png', png(fullBleed, 192)),
  write('icon-maskable-512.png', png(fullBleed, 512)),
  // iOS draws its own rounded corners on an opaque, full-bleed square.
  write('apple-touch-icon.png', png(fullBleedIconSvg(iconSvg, BRAND.tile, 0.84), 180)),
  write('mstile-150x150.png', png(tileSvg, 150)),
  write('mstile-310x310.png', png(tileSvg, 310)),
  write(
    'og-image.png',
    sharp(Buffer.from(ogImageSvg(iconSvg, new URL(SITE_URL).host)))
      .resize(OG_WIDTH, OG_HEIGHT)
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer(),
  ),
]);

console.log('Brand assets written to public/');
