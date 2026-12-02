/**
 * Heatmaps that explain why (PRD §3 pillar 3: "every simulation layer has a heatmap overlay and a
 * plain-language explanation of why something is happening"; M4 "heatmaps explain why"). Breaks a
 * tile's Layer value down into named parts that add up to it, using the same sources and formulas
 * as `updateLayers`, for example "Land value 62: open land 40, water view +15, school +20,
 * air pollution −8, noise −5".
 *
 * Pure: it reads the main-thread mirror (a World), so it is unit-tested headless.
 */
import { DENSITY, LAYERS } from '../sim/balance';
import { bridgeTypeAt } from '../sim/networks';
import {
  baseCrime,
  baseFireRisk,
  falloff,
  forEachSource,
  happinessParts,
  landValueParts,
  type SourceTarget,
} from '../sim/systems/layers';
import { BuildingKind, Density, Terrain, type World } from '../sim/world';
import type { HeatmapId } from '../render/heatmap';

/** The Layers that have an explanation (every heatmap except traffic). */
export const EXPLAINED = [
  'landValue',
  'happiness',
  'crime',
  'fireRisk',
  'pollution',
  'noise',
] as const;
export type ExplainedLayer = (typeof EXPLAINED)[number];

export function isExplained(id: HeatmapId | null): id is ExplainedLayer {
  return id !== null && (EXPLAINED as readonly string[]).includes(id);
}

export interface Part {
  readonly label: string;
  readonly amount: number;
}

export interface Explanation {
  readonly layer: ExplainedLayer;
  readonly name: string;
  readonly value: number;
  /** Named parts that add up to `value`. */
  readonly parts: readonly Part[];
}

const NAMES: Record<ExplainedLayer, string> = {
  landValue: 'Land value',
  happiness: 'Happiness',
  crime: 'Crime',
  fireRisk: 'Fire risk',
  pollution: 'Air pollution',
  noise: 'Noise',
};

/** Adds a part that brings the parts' total back within the Layer's range, when it was capped. */
function withLimit(parts: Part[], max: number): Part[] {
  const total = parts.reduce((sum, p) => sum + p.amount, 0);
  if (total > max) parts.push({ label: `Capped at ${max}`, amount: max - total });
  else if (total < 0) parts.push({ label: 'Cannot fall below 0', amount: -total });
  return parts;
}

/** What spreading sources add to tile (x, y) for one Layer, summed by source name, in map order. */
export function sourcesAt(world: World, target: SourceTarget, x: number, y: number): Part[] {
  const byLabel = new Map<string, number>();
  forEachSource(world, (source) => {
    if (source.target !== target) return;
    const dx = x < source.x0 ? source.x0 - x : x > source.x1 ? x - source.x1 : 0;
    const dy = y < source.y0 ? source.y0 - y : y > source.y1 ? y - source.y1 : 0;
    const amount = falloff(source.amount, source.range, dx, dy);
    if (amount > 0) byLabel.set(source.label, (byLabel.get(source.label) ?? 0) + amount);
  });
  return [...byLabel].map(([label, amount]) => ({ label, amount }));
}

/** True when a water tile is within the water-view range (steps along the grid) of (x, y). */
function nearWater(world: World, x: number, y: number): boolean {
  const r = LAYERS.waterViewRange;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > r) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= world.width || ny >= world.height) continue;
      if (world.terrain[ny * world.width + nx] === Terrain.Water) return true;
    }
  }
  return false;
}

/** The strongest landmark Bridge bonus reaching (x, y), as in `bridgeLandmarkBonus`. */
function bridgeBonusAt(world: World, x: number, y: number): number {
  let best = 0;
  for (let i = 0; i < world.bridge.length; i++) {
    if (world.bridge[i] === 0) continue;
    const landmark = bridgeTypeAt(world, i)?.landmark;
    if (!landmark) continue;
    const bx = i % world.width;
    const by = (i - bx) / world.width;
    const value = falloff(landmark.landValue, landmark.range, Math.abs(x - bx), Math.abs(y - by));
    if (value > best) best = value;
  }
  return best;
}

const BUILDING_LABEL: Record<number, string> = {
  [BuildingKind.Rubble]: 'Rubble here',
  [BuildingKind.Residential]: 'Homes here',
  [BuildingKind.Commercial]: 'Shops and offices here',
  [BuildingKind.Industrial]: 'Industry here',
};

/** Crime or fire risk: the Building's base risk, its density, and what cover removes. */
function riskParts(
  world: World,
  i: number,
  base: number,
  dense: number,
  value: number,
  coverLabel: string,
): Part[] {
  const kind = world.building[i]!;
  const parts: Part[] = [];
  if (base > 0) {
    parts.push({ label: BUILDING_LABEL[kind] ?? 'Building here', amount: base - dense });
    if (dense > 0) parts.push({ label: 'High density', amount: dense });
  }
  const covered = Math.min(value, 100) - base;
  if (covered !== 0) parts.push({ label: coverLabel, amount: covered });
  return parts;
}

/** Why tile (x, y) has the value it has on one Layer. */
export function explainLayer(
  world: World,
  layer: ExplainedLayer,
  x: number,
  y: number,
): Explanation {
  const i = y * world.width + x;
  const value = world[layer][i]!;
  const water = world.terrain[i] === Terrain.Water;
  let parts: Part[];
  switch (layer) {
    case 'pollution':
    case 'noise':
      parts = withLimit(sourcesAt(world, layer, x, y), 100);
      break;
    case 'crime': {
      const base = baseCrime(world, i);
      const dense = highDensity(world, i) ? DENSITY.crimeBonus : 0;
      parts = riskParts(world, i, base, dense, value, 'Police cover');
      break;
    }
    case 'fireRisk': {
      const base = baseFireRisk(world, i);
      const dense = highDensity(world, i) ? DENSITY.fireRiskBonus : 0;
      parts = riskParts(world, i, base, dense, value, 'Fire cover');
      break;
    }
    case 'landValue': {
      if (water) {
        parts = [];
        break;
      }
      const venues = sourcesAt(world, 'landValue', x, y);
      parts = withLimit(
        landValueParts(
          world,
          i,
          nearWater(world, x, y),
          venues,
          bridgeBonusAt(world, x, y),
          world.pollution[i]!,
          world.crime[i]!,
          world.noise[i]!,
        ),
        255,
      );
      break;
    }
    case 'happiness': {
      if (water) {
        parts = [];
        break;
      }
      const venues = sourcesAt(world, 'happiness', x, y);
      parts = withLimit(
        happinessParts(world, i, venues, world.pollution[i]!, world.crime[i]!, world.noise[i]!),
        100,
      );
      break;
    }
  }
  const kept = parts.filter((p, k) => p.amount !== 0 || k === 0);
  return { layer, name: NAMES[layer], value, parts: kept.length > 0 ? kept : parts.slice(0, 1) };
}

/** True on a tile of a high-density growable Building (whose base risks include a bonus). */
function highDensity(world: World, i: number): boolean {
  const kind = world.building[i]!;
  return (
    world.density[i] === Density.High &&
    (kind === BuildingKind.Residential ||
      kind === BuildingKind.Commercial ||
      kind === BuildingKind.Industrial)
  );
}

/** One part as text: the first part plain, the others signed, for example "noise −5". */
function partText(part: Part, first: boolean): string {
  const label = part.label.charAt(0).toLowerCase() + part.label.slice(1);
  if (first) return `${label} ${part.amount}`;
  return `${label} ${part.amount < 0 ? `−${-part.amount}` : `+${part.amount}`}`;
}

/** The explanation as one plain-language sentence. */
export function explanationText(explanation: Explanation): string {
  const { name, value, parts } = explanation;
  if (parts.length === 0) return `${name} ${value}: nothing here affects it.`;
  return `${name} ${value}: ${parts.map((p, k) => partText(p, k === 0)).join(', ')}.`;
}

/** Explanations of every explained Layer for tile (x, y), the active heatmap's first. */
export function explainTile(
  world: World,
  x: number,
  y: number,
  lead: HeatmapId | null,
): Explanation[] {
  const order = isExplained(lead) ? [lead, ...EXPLAINED.filter((l) => l !== lead)] : [...EXPLAINED];
  return order.map((layer) => explainLayer(world, layer, x, y));
}
