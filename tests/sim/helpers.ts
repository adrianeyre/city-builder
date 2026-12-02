/** Small hand-built worlds for unit tests (PRD §9: "small hand-built worlds"). */
import { TICKS_PER_MONTH } from '../../src/sim/balance';
import type { Simulation } from '../../src/sim/simulation';
import { createWorld, tileIndex, Terrain, type World } from '../../src/sim/world';

/** An all-grass world. */
export function flatWorld(width = 16, height = width, seed = 1): World {
  return createWorld(width, height, seed);
}

/** Turns a rectangle of tiles into water. */
export function addWater(world: World, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) world.terrain[tileIndex(world, x, y)] = Terrain.Water;
}

/**
 * Places a Building directly in the Layers (bypassing Commands), with its back tile at (x, y). The
 * Lot is `size` tiles along x and `depth` (default `size`) along y.
 */
export function addLot(
  world: World,
  x: number,
  y: number,
  size: number,
  kind: number,
  depth = size,
): number {
  const origin = tileIndex(world, x, y);
  for (let dy = 0; dy < depth; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const i = tileIndex(world, x + dx, y + dy);
      world.building[i] = kind;
      world.lot[i] = origin + 1;
      world.lotSize[i] = size;
      world.lotDepth[i] = depth;
      if (kind >= 1 && kind <= 3) world.zone[i] = kind;
    }
  }
  return origin;
}

export function runMonths(sim: Simulation, months: number): void {
  for (let i = 0; i < months * TICKS_PER_MONTH; i++) sim.tick();
}

/** Every Lot origin on the map. */
export function lotOrigins(world: World): number[] {
  const origins: number[] = [];
  for (let i = 0; i < world.lot.length; i++) if (world.lot[i] === i + 1) origins.push(i);
  return origins;
}
