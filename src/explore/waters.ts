/**
 * Water in the Buildings' models: the lido's and the water park's pools, the zoo's and the
 * aquarium's animal pools, and the ponds, lakes and streams of the parks, gardens and farms. The
 * art models it as a level sheet the Explorer used to walk across. Here each sheet is found (by
 * its material) and placed in the city, so that people swim in the pools (`swimming.ts`), wade
 * with a splash through the ponds, and ducks, fish and penguins keep to it (`wildlife.ts`). Pure,
 * so it is unit-tested; `scene/waters.ts` reads the sheets from a loaded model.
 */
import type { Placement } from './placements';

/** What the Explorer does in it: swims (a pool), or wades with a splash (a pond, a stream). */
export type WaterKind = 'swim' | 'wade';

/** A sheet of water in a model: its material, its triangles across the ground (x, z) and height. */
export interface ModelWater {
  readonly material: string;
  /** x, z of each corner of each triangle in turn (model space). */
  readonly tris: Float32Array;
  readonly y: number;
}

/** A sheet of water out in the city (world metres). */
export interface PlacedWater {
  readonly kind: WaterKind;
  /** The Building it belongs to (its family, `lido`) and that Building's tile. */
  readonly family: string;
  readonly tile: number;
  readonly material: string;
  readonly tris: Float32Array;
  readonly y: number;
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  /** Its area across the ground (square metres). */
  readonly area: number;
}

/** Materials that are not water to be in (signs and maps of water, fountains' jets, tanks). */
const NOT_WATER = /map_water|fount|fwater|wm_|white_water|splash|spray|ripple|water_sheet/;

/**
 * What kind of water a material of a Building family is, or null when it is no water to be in.
 * Pools are swum in; everything else (ponds, lakes, moats, streams, a paddling pool's shallows)
 * is waded through.
 */
export function waterKindOf(family: string, material: string): WaterKind | null {
  const m = material.replace(/^custom_/, '');
  if (NOT_WATER.test(m)) return null;
  if (/lido_water|wp_deep|wp_mid|pool_water/.test(m)) return 'swim';
  if (/wp_shallow|koi_water|lp_lake|^water(_deep)?$|_water$/.test(m)) return 'wade';
  void family;
  return null;
}

/** A Building's family from its frame (`buildings/lido_l1_3x3_a` is `lido`). */
function familyOf(frame: string): string {
  return frame.replace(/^buildings\//, '').split('_')[0] ?? '';
}

/** The water of every placed Building, in world metres, from each model's sheets. */
export function placeWaters(
  placements: readonly Placement[],
  watersOf: (frame: string) => readonly ModelWater[] | undefined,
): PlacedWater[] {
  const out: PlacedWater[] = [];
  for (const p of placements) {
    if (p.kind !== 'building') continue;
    const sheets = watersOf(p.frame);
    if (!sheets) continue;
    const family = familyOf(p.frame);
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    for (const w of sheets) {
      const kind = waterKindOf(family, w.material);
      if (!kind) continue;
      const tris = new Float32Array(w.tris.length);
      let x0 = Infinity;
      let z0 = Infinity;
      let x1 = -Infinity;
      let z1 = -Infinity;
      for (let k = 0; k < w.tris.length; k += 2) {
        const lx = (w.tris[k]! - p.pivot[0]) * p.scale;
        const lz = (w.tris[k + 1]! - p.pivot[1]) * p.scale;
        const x = p.x + lx * c + lz * s;
        const z = p.z - lx * s + lz * c;
        tris[k] = x;
        tris[k + 1] = z;
        x0 = Math.min(x0, x);
        z0 = Math.min(z0, z);
        x1 = Math.max(x1, x);
        z1 = Math.max(z1, z);
      }
      out.push({
        kind,
        family,
        tile: p.tile,
        material: w.material,
        tris,
        y: p.y + w.y * p.scale * p.sy,
        x0,
        z0,
        x1,
        z1,
        area: trianglesArea(tris),
      });
    }
  }
  return out;
}

/** The area across the ground of triangles given as x, z corners. */
export function trianglesArea(tris: ArrayLike<number>): number {
  let a = 0;
  for (let k = 0; k + 5 < tris.length; k += 6)
    a +=
      Math.abs(
        (tris[k + 2]! - tris[k]!) * (tris[k + 5]! - tris[k + 1]!) -
          (tris[k + 4]! - tris[k]!) * (tris[k + 3]! - tris[k + 1]!),
      ) / 2;
  return a;
}

/** Whether (x, z) is on triangles given as x, z corners. */
export function inTriangles(tris: ArrayLike<number>, x: number, z: number): boolean {
  for (let k = 0; k + 5 < tris.length; k += 6) {
    const ax = tris[k]!;
    const az = tris[k + 1]!;
    const bx = tris[k + 2]!;
    const bz = tris[k + 3]!;
    const cx = tris[k + 4]!;
    const cz = tris[k + 5]!;
    const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
    const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
    const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
    const neg = d1 < 0 || d2 < 0 || d3 < 0;
    const pos = d1 > 0 || d2 > 0 || d3 > 0;
    if (!(neg && pos)) return true;
  }
  return false;
}

/**
 * The water at (x, z) whose surface is near height `y` (within `below` under it to `above` over
 * it), the highest if several; null when there is none.
 */
export function waterAt(
  waters: readonly PlacedWater[],
  x: number,
  z: number,
  y: number,
  below = 2.5,
  above = 0.6,
): PlacedWater | null {
  let best: PlacedWater | null = null;
  for (const w of waters) {
    if (x < w.x0 || x > w.x1 || z < w.z0 || z > w.z1) continue;
    if (w.y < y - above || w.y > y + below) continue;
    if (best && w.y <= best.y) continue;
    if (inTriangles(w.tris, x, z)) best = w;
  }
  return best;
}

/**
 * How far (metres) a point on the water is from its edge, up to `limit`: tested along eight
 * directions. Swimmers and ducks keep away from the edge.
 */
export function edgeDistance(w: PlacedWater, x: number, z: number, limit = 3): number {
  let best = limit;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    for (let d = 0.25; d < best; d += 0.25)
      if (!inTriangles(w.tris, x + dx * d, z + dz * d)) {
        best = d;
        break;
      }
  }
  return best;
}

/** A point on the water at least `margin` from its edge, picked with `rand`; null if none found. */
export function pointOn(
  w: PlacedWater,
  rand: () => number,
  margin = 0.8,
  tries = 24,
): { x: number; z: number } | null {
  for (let k = 0; k < tries; k++) {
    const x = w.x0 + rand() * (w.x1 - w.x0);
    const z = w.z0 + rand() * (w.z1 - w.z0);
    if (inTriangles(w.tris, x, z) && edgeDistance(w, x, z, margin + 0.01) >= margin)
      return { x, z };
  }
  return null;
}

/** Water is drawn as one sheet: what of a body stands in it, how deep a wader goes (metres). */
export const WATER = {
  /** How far under the surface a wader's feet are (a pond is shallow at its edges). */
  wade: 0.32,
  /** Where a swimmer's root is under the surface: lying on it, swimming the crawl. */
  swim: 0.16,
  /** Treading water: upright, head and shoulders out. */
  tread: 1.32,
  /** Swimming speeds (metres a second): swimming, and fast. */
  speed: 1.05,
  sprint: 1.7,
} as const;
