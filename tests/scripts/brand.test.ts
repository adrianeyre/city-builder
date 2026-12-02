import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AUTHOR,
  DESCRIPTION,
  NAME,
  OG_IMAGE_ALT,
  REPO_URL,
  SITE_URL,
  TITLE,
} from '../../src/brand/site';
import { fullBleedIconSvg, ico, iconArt, ogImageSvg } from '../../scripts/lib/brand';

const html = readFileSync('index.html', 'utf8');
const pub = (path: string) => `public/${path.replace(/^\//, '')}`;

/** The width and height in a PNG's IHDR chunk. */
function pngSize(path: string): [number, number] {
  const data = readFileSync(path);
  expect(data.subarray(1, 4).toString('latin1')).toBe('PNG');
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

const meta = (attr: 'name' | 'property', key: string) => {
  const match = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="([^"]*)"`, 'm').exec(
    html.replace(/\s*\n\s*/g, ' '),
  );
  return match?.[1];
};

describe('site metadata', () => {
  it('keeps the title and description short enough to show in full', () => {
    expect(TITLE.length).toBeLessThanOrEqual(60);
    expect(DESCRIPTION.length).toBeGreaterThanOrEqual(110);
    expect(DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it('says the same thing in index.html as in src/brand/site.ts', () => {
    expect(html).toContain(`<title>${TITLE}</title>`);
    expect(meta('name', 'description')).toBe(DESCRIPTION);
    expect(meta('property', 'og:title')).toBe(TITLE);
    expect(meta('property', 'og:description')).toBe(DESCRIPTION);
    expect(meta('name', 'twitter:title')).toBe(TITLE);
    expect(meta('name', 'twitter:description')).toBe(DESCRIPTION);
    expect(meta('property', 'og:image:alt')).toBe(OG_IMAGE_ALT);
    expect(meta('name', 'twitter:image:alt')).toBe(OG_IMAGE_ALT);
    expect(meta('name', 'author')).toBe(AUTHOR.name);
    expect(meta('property', 'og:site_name')).toBe(NAME);
    expect(meta('property', 'og:url')).toBe(`${SITE_URL}/`);
    expect(html).toContain(`<link rel="canonical" href="${SITE_URL}/" />`);
    expect(meta('name', 'twitter:card')).toBe('summary_large_image');
  });

  it('points link previews at an absolute 1200x630 share image', () => {
    expect(meta('property', 'og:image')).toBe(`${SITE_URL}/og-image.png`);
    expect(meta('name', 'twitter:image')).toBe(`${SITE_URL}/og-image.png`);
    expect(pngSize('public/og-image.png')).toEqual([1200, 630]);
  });

  it('has valid JSON-LD naming the game, its author and its source', () => {
    const json = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1];
    const data = JSON.parse(json ?? '') as { '@graph': Record<string, unknown>[] };
    const game = data['@graph'].find((node) => node['@id'] === `${SITE_URL}/#game`);
    expect(game?.['name']).toBe(NAME);
    expect(game?.['description']).toBe(DESCRIPTION);
    expect(game?.['codeRepository']).toBe(REPO_URL);
  });

  it('links only to icons that exist', () => {
    const hrefs = [
      ...html.matchAll(/<link rel="(?:icon|apple-touch-icon|mask-icon|manifest)" href="([^"]+)"/g),
    ].map((m) => m[1] ?? '');
    expect(hrefs.length).toBeGreaterThanOrEqual(8);
    for (const href of hrefs) expect(existsSync(pub(href)), href).toBe(true);
  });

  it('renders every icon at the size it claims', () => {
    for (const [file, size] of [
      ['favicon-16x16.png', 16],
      ['favicon-32x32.png', 32],
      ['favicon-96x96.png', 96],
      ['apple-touch-icon.png', 180],
      ['icon-192.png', 192],
      ['icon-512.png', 512],
      ['icon-maskable-192.png', 192],
      ['icon-maskable-512.png', 512],
      ['mstile-150x150.png', 150],
      ['mstile-310x310.png', 310],
    ] as const) {
      expect(pngSize(pub(file)), file).toEqual([size, size]);
    }
    const favicon = readFileSync('public/favicon.ico');
    expect(favicon.readUInt16LE(2)).toBe(1);
    expect(favicon.readUInt16LE(4)).toBe(3);
  });

  it('has a web app manifest whose icons exist, including maskable ones', () => {
    const manifest = JSON.parse(readFileSync('public/site.webmanifest', 'utf8')) as {
      name: string;
      icons: { src: string; sizes: string; purpose?: string }[];
    };
    expect(manifest.name).toBe(NAME);
    for (const icon of manifest.icons) {
      expect(existsSync(pub(icon.src)), icon.src).toBe(true);
      if (icon.sizes !== 'any') {
        const [w] = icon.sizes.split('x').map(Number);
        expect(pngSize(pub(icon.src))[0], icon.src).toBe(w);
      }
    }
    expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
  });

  it('lets crawlers in and lists the sitemap', () => {
    const robots = readFileSync('public/robots.txt', 'utf8');
    expect(robots).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    expect(readFileSync('public/sitemap.xml', 'utf8')).toContain(`<loc>${SITE_URL}/</loc>`);
    expect(readFileSync('public/CNAME', 'utf8').trim()).toBe(new URL(SITE_URL).host);
  });
});

describe('brand helpers', () => {
  const icon = readFileSync('src/brand/icon.svg', 'utf8');

  it('strips the tile, title and defs from the icon art', () => {
    const art = iconArt(icon);
    expect(art).not.toMatch(/<svg|<rect|<title|<defs/);
    expect(art).toContain('<polygon');
  });

  it('makes an opaque full-bleed icon with the art in the safe zone', () => {
    const svg = fullBleedIconSvg(icon, '#123456');
    expect(svg).toContain('<rect width="64" height="64" fill="#123456"/>');
    expect(svg).toMatch(/scale\(0\.72\)/);
  });

  it('names the host on the share image', () => {
    expect(ogImageSvg(icon, 'example.com')).toContain('>example.com</text>');
  });

  it('packs PNGs into an .ico directory', () => {
    const out = ico([
      { size: 16, data: Buffer.from([1, 2]) },
      { size: 256, data: Buffer.from([3]) },
    ]);
    expect(out.readUInt16LE(4)).toBe(2);
    expect(out.readUInt8(6)).toBe(16);
    expect(out.readUInt8(22)).toBe(0); // 256 is stored as 0
    expect(out.readUInt32LE(6 + 12)).toBe(6 + 32);
    expect([...out.subarray(-3)]).toEqual([1, 2, 3]);
  });
});
