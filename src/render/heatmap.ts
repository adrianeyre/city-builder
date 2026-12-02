/**
 * Heatmap overlays (PRD §3 pillar 3, §5.6, §7: "one-click heatmaps for each layer with a legend",
 * "colour-blind-safe heatmap palettes"). Pure: which Layers have a heatmap, how each value maps to
 * a colour, and what the legend says. The Pixi drawing is in `heatmapLayer.ts`.
 *
 * The palette is viridis: perceptually uniform, ordered from dark to light, and readable with
 * every common colour-vision deficiency and in greyscale, so low and high never depend on hue.
 */
import { Terrain, type LayerName, type World } from '../sim/world';

export const HEATMAP_IDS = [
  'landValue',
  'pollution',
  'noise',
  'crime',
  'fireRisk',
  'happiness',
  'traffic',
] as const;
export type HeatmapId = (typeof HEATMAP_IDS)[number];

export function isHeatmapId(value: unknown): value is HeatmapId {
  return typeof value === 'string' && (HEATMAP_IDS as readonly string[]).includes(value);
}

export interface HeatmapInfo {
  readonly id: HeatmapId;
  readonly layer: LayerName;
  readonly name: string;
  /** The value drawn at the top of the scale; anything higher is drawn the same. */
  readonly max: number;
  /** Plain-language legend lines. */
  readonly raisedBy: string;
  readonly loweredBy: string;
  /** True when a high value is good for the city (land value, happiness). */
  readonly highIsGood: boolean;
  /** Only network tiles have a value (traffic). */
  readonly networksOnly?: boolean;
}

export const HEATMAPS: Readonly<Record<HeatmapId, HeatmapInfo>> = {
  landValue: {
    id: 'landValue',
    layer: 'landValue',
    name: 'Land value',
    max: 160,
    raisedBy: 'water views, schools, leisure venues and landmark bridges',
    loweredBy: 'air pollution, crime and noise',
    highIsGood: true,
  },
  pollution: {
    id: 'pollution',
    layer: 'pollution',
    name: 'Air pollution',
    max: 100,
    raisedBy: 'industry, power plants and congested roads',
    loweredBy: 'distance from them',
    highIsGood: false,
  },
  noise: {
    id: 'noise',
    layer: 'noise',
    name: 'Noise',
    max: 100,
    raisedBy: 'industry, motorways, the airport, leisure venues and congested roads',
    loweredBy: 'distance from them',
    highIsGood: false,
  },
  crime: {
    id: 'crime',
    layer: 'crime',
    name: 'Crime',
    max: 100,
    raisedBy: 'shops, homes and industry, more in big and high-density buildings',
    loweredBy: 'police stations',
    highIsGood: false,
  },
  fireRisk: {
    id: 'fireRisk',
    layer: 'fireRisk',
    name: 'Fire risk',
    max: 100,
    raisedBy: 'buildings, most of all industry and high density',
    loweredBy: 'fire stations',
    highIsGood: false,
  },
  happiness: {
    id: 'happiness',
    layer: 'happiness',
    name: 'Happiness',
    max: 100,
    raisedBy: 'clinics and hospitals, leisure venues and low taxes',
    loweredBy: 'air pollution, crime, noise and high taxes',
    highIsGood: true,
  },
  traffic: {
    id: 'traffic',
    layer: 'traffic',
    name: 'Traffic',
    max: 200,
    raisedBy: 'commuters and shoppers; the middle of the scale is a road at capacity',
    loweredBy: 'more routes, rail and motorways',
    highIsGood: false,
    networksOnly: true,
  },
};

/** Viridis, sampled at nine evenly spaced stops from dark purple to yellow. */
export const VIRIDIS: readonly number[] = [
  0x440154, 0x472d7b, 0x3b528b, 0x2c728e, 0x21918c, 0x28ae80, 0x5ec962, 0xaddc30, 0xfde725,
];

/** Colour (0xRRGGBB) for a position `t` in [0, 1] along the palette, linearly interpolated. */
export function heatColour(t: number): number {
  const clamped = t <= 0 ? 0 : t >= 1 ? 1 : t;
  const scaled = clamped * (VIRIDIS.length - 1);
  const k = Math.min(Math.floor(scaled), VIRIDIS.length - 2);
  const f = scaled - k;
  const a = VIRIDIS[k]!;
  const b = VIRIDIS[k + 1]!;
  const channel = (shift: number): number => {
    const ca = (a >> shift) & 0xff;
    const cb = (b >> shift) & 0xff;
    return Math.round(ca + (cb - ca) * f) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

/** WCAG relative luminance of a 0xRRGGBB colour, for the palette tests. */
export function relativeLuminance(colour: number): number {
  const linear = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * linear((colour >> 16) & 0xff) +
    0.7152 * linear((colour >> 8) & 0xff) +
    0.0722 * linear(colour & 0xff)
  );
}

/** Whether tile `i` gets a heatmap colour at all (water and, for traffic, non-network tiles do not). */
export function showsHeat(info: HeatmapInfo, world: World, i: number): boolean {
  if (info.networksOnly) return world.road[i] === 1 || world.motorway[i] === 1;
  return world.terrain[i] !== Terrain.Water;
}

/** Colour of tile `i` on a heatmap, or null when the tile is not drawn. */
export function tileHeatColour(info: HeatmapInfo, world: World, i: number): number | null {
  if (!showsHeat(info, world, i)) return null;
  return heatColour(world[info.layer][i]! / info.max);
}

/** CSS gradient of the palette, for the legend. */
export function legendGradient(): string {
  const stops = VIRIDIS.map(
    (c, k) =>
      `#${c.toString(16).padStart(6, '0')} ${Math.round((k * 100) / (VIRIDIS.length - 1))}%`,
  );
  return `linear-gradient(to right, ${stops.join(', ')})`;
}
