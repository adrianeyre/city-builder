/**
 * Colour maths for the WCAG 2.2 contrast checks on the themes (src/ui/themes.ts). Colours are hex:
 * `#rrggbb`, or `#rrggbbaa` for a translucent one, which is laid over what is behind it first.
 */

export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  /** 0 to 1. */
  readonly a: number;
}

export function parseHex(hex: string): Rgba {
  const match = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex);
  if (!match?.[1]) throw new Error(`${hex} is not a #rrggbb or #rrggbbaa colour`);
  const n = parseInt(match[1], 16);
  return {
    r: (n >> 16) & 0xff,
    g: (n >> 8) & 0xff,
    b: n & 0xff,
    a: match[2] ? parseInt(match[2], 16) / 255 : 1,
  };
}

function toHex({ r, g, b }: Rgba): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

/** `top` laid over the solid `bottom`, as a solid `#rrggbb`. */
export function composite(top: string, bottom: string): string {
  const t = parseHex(top);
  const b = parseHex(bottom);
  if (b.a < 1) throw new Error(`${bottom} must be solid to composite onto`);
  const mix = (x: number, y: number): number => x * t.a + y * (1 - t.a);
  return toHex({ r: mix(t.r, b.r), g: mix(t.g, b.g), b: mix(t.b, b.b), a: 1 });
}

/** WCAG relative luminance of a solid colour. */
export function luminance(hex: string): number {
  const { r, g, b, a } = parseHex(hex);
  if (a < 1) throw new Error(`${hex} is translucent: composite it first`);
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (lr ?? 0) + 0.7152 * (lg ?? 0) + 0.0722 * (lb ?? 0);
}

/** WCAG contrast ratio of two solid colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}
