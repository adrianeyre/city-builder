/**
 * Pure helpers for scripts/build-brand.ts: they turn the icon SVG into the full-bleed variants
 * that iOS, Android and Windows want, compose the 1200x630 share image, and pack PNGs into an
 * .ico. Nothing here touches the file system, so tests/scripts/brand.test.ts can check it.
 */

/** The icon's drawing, without its <svg> wrapper, <title>, <defs> or rounded background tile. */
export function iconArt(iconSvg: string): string {
  return iconSvg
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/<defs>[\s\S]*?<\/defs>/, '')
    .replace(/<rect[^>]*\/>/, '')
    .trim();
}

/**
 * A maskable icon keeps its content inside the safe zone, a centred circle whose radius is 40%
 * of the width, so platforms can crop it to any shape. iOS also wants an opaque full-bleed square
 * and rounds the corners itself. This fills the canvas and scales the art into that zone.
 */
export const MASKABLE_SCALE = 0.72;

export function fullBleedIconSvg(iconSvg: string, background: string, scale = MASKABLE_SCALE) {
  const offset = (64 * (1 - scale)) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="${background}"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">${iconArt(iconSvg)}</g>
</svg>
`;
}

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const FONT = `font-family="'Helvetica Neue', Helvetica, Arial, sans-serif"`;

/** The isometric ground grid behind the art: 2:1 diamonds, faint, like the game's tiles. */
function isoGrid(): string {
  const lines: string[] = [];
  for (let x = -OG_HEIGHT * 2; x < OG_WIDTH + OG_HEIGHT * 2; x += 64) {
    lines.push(`M${x} 0l${OG_HEIGHT * 2} ${OG_HEIGHT}`, `M${x} 0l${-OG_HEIGHT * 2} ${OG_HEIGHT}`);
  }
  return `<path d="${lines.join('')}" stroke="#ffffff" stroke-opacity="0.05" stroke-width="2"/>`;
}

/** The share image: the name, what it is and where it lives, beside the icon's city. */
export function ogImageSvg(iconSvg: string, host: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <defs>
    <linearGradient id="og-sky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2c4656"/>
      <stop offset="1" stop-color="#121c23"/>
    </linearGradient>
    <radialGradient id="og-glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#5fb0e6" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#5fb0e6" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#og-sky)"/>
  ${isoGrid()}
  <ellipse cx="930" cy="330" rx="330" ry="270" fill="url(#og-glow)"/>
  <ellipse cx="930" cy="560" rx="210" ry="34" fill="#000000" fill-opacity="0.28"/>
  <g transform="translate(642 52) scale(9)">${iconArt(iconSvg)}</g>
  <g ${FONT}>
    <text x="80" y="170" fill="#8fcaf0" font-size="24" font-weight="700" letter-spacing="3">FREE · OPEN SOURCE · IN YOUR BROWSER</text>
    <text x="76" y="290" fill="#ffffff" font-size="100" font-weight="800" letter-spacing="-2">City Builder</text>
    <text x="80" y="370" fill="#d5e2ea" font-size="36" font-weight="500">Zone the land. Lay the roads.</text>
    <text x="80" y="420" fill="#d5e2ea" font-size="36" font-weight="500">The city decides what gets built.</text>
    <rect x="80" y="486" width="6" height="40" rx="3" fill="#5fb0e6"/>
    <text x="102" y="516" fill="#ffffff" font-size="28" font-weight="600">${host}</text>
  </g>
</svg>
`;
}

/** Packs PNG images into an .ico container (PNG-in-ICO, read by every current browser). */
export function ico(images: readonly { size: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);
  const entries: Buffer[] = [];
  let offset = 6 + 16 * images.length;
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2); // no palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // colour planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)]);
}
