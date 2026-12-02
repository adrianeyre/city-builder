/**
 * Service buildings (PRD §4.2, §5.6; glossary: Service building, Capacity, Coverage).
 *
 * Each Service building reaches every tile within its `range` of its footprint (straight-line
 * distance, compared squared so it stays integer maths). It only works while a road touches its
 * footprint. Its load is the residents living on the tiles it reaches; a resident reached by `k`
 * buildings of the same category counts `1/k` against each, so overlapping buildings never count
 * anyone twice. Loads are kept in hundredths of a resident.
 *
 * Strength: 100 while the load is within capacity, otherwise `100 * capacity / load` (rounded
 * down), so an over-capacity building's Coverage weakens in proportion.
 *
 * Coverage of a tile, per category: the average strength of the `k` buildings that reach it, so
 * one full-strength building gives 100, and a clinic and a hospital that both reach a tile at full
 * strength still give 100 (no double counting).
 */
import { COVERAGE_LAYERS, SERVICE_CATEGORIES, serviceTypeOf } from '../placeables';
import type { ServiceCategory, ServiceType } from '../placeables';
import { rectTouchesRoad } from '../commands';
import { BuildingKind, lotArea, type World } from '../world';
import { lotResidents } from './buildings';

/** Loads are counted in hundredths of a resident. */
export const LOAD_SCALE = 100;

export interface ServiceBuilding {
  readonly origin: number;
  readonly type: ServiceType;
  /** Footprint rectangle, inclusive. */
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  /** False when no road touches the footprint: the building does not work. */
  readonly operating: boolean;
}

/** Every Service building on the map, in Lot origin order. */
export function serviceBuildings(world: World): ServiceBuilding[] {
  const out: ServiceBuilding[] = [];
  const n = world.width * world.height;
  for (let origin = 0; origin < n; origin++) {
    if (world.lot[origin] !== origin + 1) continue;
    const type = serviceTypeOf(world.building[origin]!);
    if (!type) continue;
    const x0 = origin % world.width;
    const y0 = (origin - x0) / world.width;
    const w = world.lotSize[origin]!;
    const h = world.lotDepth[origin]!;
    out.push({
      origin,
      type,
      x0,
      y0,
      x1: x0 + w - 1,
      y1: y0 + h - 1,
      operating: rectTouchesRoad(world, { x: x0, y: y0 }, w, h),
    });
  }
  return out;
}

/**
 * Calls `visit(i, dx, dy)` for every in-bounds tile within `range` of the inclusive rectangle
 * `x0..x1, y0..y1`, where `dx` and `dy` are the tile's distance from the rectangle along each axis
 * (0 inside it). Straight-line distance, compared squared.
 */
export function forEachInRange(
  world: Pick<World, 'width' | 'height'>,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  range: number,
  visit: (i: number, dx: number, dy: number) => void,
): void {
  const r2 = range * range;
  const ya = Math.max(0, y0 - range);
  const yb = Math.min(world.height - 1, y1 + range);
  const xa = Math.max(0, x0 - range);
  const xb = Math.min(world.width - 1, x1 + range);
  for (let y = ya; y <= yb; y++) {
    const dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
    for (let x = xa; x <= xb; x++) {
      const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0;
      if (dx * dx + dy * dy <= r2) visit(y * world.width + x, dx, dy);
    }
  }
}

/** Residents living on tile `i` (a residential Building's residents spread over its tiles). */
export function residentsOnTile(world: World, i: number): number {
  const kind = world.building[i]!;
  if (kind !== BuildingKind.Residential) return 0;
  const origin = world.lot[i]! - 1;
  const area = lotArea(world, origin);
  return area > 0 ? Math.floor(lotResidents(world, origin) / area) : 0;
}

/** Strength (0 to 100) of a building with this load (hundredths of a resident) and capacity. */
export function serviceStrength(load: number, capacity: number): number {
  const limit = capacity * LOAD_SCALE;
  if (load <= limit) return 100;
  return Math.floor((limit * 100) / load);
}

export interface ServiceResult {
  readonly origin: number;
  readonly category: ServiceCategory;
  /** Residents served, in hundredths. */
  readonly load: number;
  readonly capacity: number;
  /** 0 to 100; 0 when not operating. */
  readonly strength: number;
  readonly operating: boolean;
}

/** Scratch buffers per world, so a Month does not allocate per tile. */
const scratchByWorld = new WeakMap<World, { count: Uint8Array; sum: Int32Array }>();

function scratchFor(world: World): { count: Uint8Array; sum: Int32Array } {
  let scratch = scratchByWorld.get(world);
  if (!scratch) {
    const n = world.width * world.height;
    scratch = { count: new Uint8Array(n), sum: new Int32Array(n) };
    scratchByWorld.set(world, scratch);
  }
  return scratch;
}

/**
 * Recomputes `serviceLoad` and the four Coverage Layers. Adds every changed tile to `changed` and
 * returns each building's result.
 */
export function updateServices(world: World, changed?: Set<number>): ServiceResult[] {
  const buildings = serviceBuildings(world);
  const { count, sum } = scratchFor(world);
  const results: ServiceResult[] = [];
  const write = (layer: Uint8Array | Int32Array, i: number, value: number): void => {
    if (layer[i] !== value) {
      layer[i] = value;
      changed?.add(i);
    }
  };

  for (const category of SERVICE_CATEGORIES) {
    const active = buildings.filter((b) => b.type.category === category && b.operating);
    // 1. How many operating buildings of this category reach each tile.
    count.fill(0);
    for (const b of active)
      forEachInRange(world, b.x0, b.y0, b.x1, b.y1, b.type.range, (i) => {
        if (count[i]! < 255) count[i] = count[i]! + 1;
      });
    // 2. Each building's load: residents it reaches, shared between the buildings reaching them.
    const strengths = new Map<number, number>();
    for (const b of active) {
      let load = 0;
      forEachInRange(world, b.x0, b.y0, b.x1, b.y1, b.type.range, (i) => {
        const people = residentsOnTile(world, i);
        if (people > 0) load += Math.floor((people * LOAD_SCALE) / count[i]!);
      });
      const strength = serviceStrength(load, b.type.capacity);
      strengths.set(b.origin, strength);
      results.push({
        origin: b.origin,
        category,
        load,
        capacity: b.type.capacity,
        strength,
        operating: true,
      });
      write(world.serviceLoad, b.origin, load);
    }
    // 3. Coverage: the average strength of the buildings reaching each tile.
    sum.fill(0);
    for (const b of active) {
      const strength = strengths.get(b.origin)!;
      forEachInRange(world, b.x0, b.y0, b.x1, b.y1, b.type.range, (i) => {
        sum[i] = sum[i]! + strength;
      });
    }
    const layer = world[COVERAGE_LAYERS[category]];
    for (let i = 0; i < layer.length; i++)
      write(layer, i, count[i]! > 0 ? Math.floor(sum[i]! / count[i]!) : 0);
  }

  for (const b of buildings) {
    if (b.operating) continue;
    write(world.serviceLoad, b.origin, 0);
    results.push({
      origin: b.origin,
      category: b.type.category,
      load: 0,
      capacity: b.type.capacity,
      strength: 0,
      operating: false,
    });
  }
  return results.sort((a, b) => a.origin - b.origin);
}
