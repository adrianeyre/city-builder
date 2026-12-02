/**
 * Coverage overlay data (issue #33): when a Service building, Leisure venue, park or landmark tool
 * is selected, the
 * overlay shows the reach of every building of that type, shaded by its Coverage strength (an
 * over-capacity building shows paler), plus the reach the one under the cursor would have. Pure,
 * so it is unit-tested headless against a hand-built world.
 */
import { LEISURE_TYPES } from '../data/leisure';
import { PARK_TYPES } from '../data/parks';
import { SERVICE_TYPES } from '../data/services';
import { rectTouchesRoad } from '../sim/commands';
import {
  footprintOf,
  isLeisureId,
  isParkId,
  isServiceId,
  PLACEABLE_KINDS,
  type PlaceableName,
} from '../sim/placeables';
import { forEachInRange, serviceStrength } from '../sim/systems/services';
import type { TilePos, World } from '../sim/world';

export interface ReachTile extends TilePos {
  /** 0 to 100: the strength of the strongest building reaching the tile. */
  readonly strength: number;
}

/** Reach in tiles of a Service building, Leisure venue, park or landmark, or null for others. */
export function reachOf(name: PlaceableName): number | null {
  if (isServiceId(name)) return SERVICE_TYPES[name].range;
  if (isLeisureId(name)) return LEISURE_TYPES[name].range;
  if (isParkId(name)) return PARK_TYPES[name].range;
  return null;
}

function rectReach(
  world: World,
  x0: number,
  y0: number,
  w: number,
  h: number,
  range: number,
  strength: number,
  into: Map<number, number>,
): void {
  forEachInRange(world, x0, y0, x0 + w - 1, y0 + h - 1, range, (i) => {
    if ((into.get(i) ?? -1) < strength) into.set(i, strength);
  });
}

function toTiles(world: World, reach: Map<number, number>): ReachTile[] {
  return [...reach.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([i, strength]) => ({ x: i % world.width, y: Math.floor(i / world.width), strength }));
}

/** Tiles reached by every building of type `name` already on the map. */
export function existingReach(world: World, name: PlaceableName): ReachTile[] {
  const range = reachOf(name);
  if (range === null) return [];
  const kind = PLACEABLE_KINDS[name];
  const reach = new Map<number, number>();
  for (let origin = 0; origin < world.lot.length; origin++) {
    if (world.lot[origin] !== origin + 1 || world.building[origin] !== kind) continue;
    const x = origin % world.width;
    const y = Math.floor(origin / world.width);
    const w = world.lotSize[origin]!;
    const h = world.lotDepth[origin]!;
    let strength = 100;
    if (isServiceId(name)) {
      strength = rectTouchesRoad(world, { x, y }, w, h)
        ? serviceStrength(world.serviceLoad[origin]!, SERVICE_TYPES[name].capacity)
        : 0;
    }
    rectReach(world, x, y, w, h, range, strength, reach);
  }
  return toTiles(world, reach);
}

/** Tiles a new building of type `name` with its back tile at `at` would reach. */
export function placementReach(world: World, name: PlaceableName, at: TilePos): ReachTile[] {
  const range = reachOf(name);
  if (range === null) return [];
  const { w, h } = footprintOf(name);
  const reach = new Map<number, number>();
  rectReach(world, at.x, at.y, w, h, range, 100, reach);
  return toTiles(world, reach);
}
