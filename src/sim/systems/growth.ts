/**
 * Growth and decay on Lots (PRD §5.2a), evaluated at every Month boundary with the seeded PRNG.
 *
 * Growth: for each zone type with positive Demand, empty zoned tiles that have road access, power
 * Coverage and water Coverage, and are not flooded, are candidates. A Lot grows only on flat land. High-density tiles also need enough land value, and
 * homes do not grow on heavily polluted tiles. Candidates are visited highest land value first
 * (ties in a seeded random order), and each may grow one Building, possibly merging contiguous
 * tiles of the same Zone and density into a 2x2 or 3x3 Lot. Higher Demand allows more new Lots per
 * Month. New Buildings start at level 1.
 *
 * Decay: a Building with no road access, power or water for `GROWTH.decayMonths` Months in a row
 * is removed, and very low Demand or high crime can make a Building be abandoned. Removed
 * Buildings leave their tiles zoned, so they can grow again.
 *
 * Building levels: a Building whose land value reaches its level's threshold may upgrade while
 * its zone type has positive Demand and it has power and water; one whose land value falls below
 * its level's lower threshold drops a level.
 */
import { DEMAND, DENSITY, GROWTH, LEVELS } from '../balance';
import { removeBuilding } from '../commands';
import { createRng, deriveSeed, type Rng } from '../rng';
import {
  BuildingKind,
  Density,
  isGrowable,
  lotTiles,
  MAX_LEVEL,
  MIN_LEVEL,
  Terrain,
  ZONES,
  Zone,
  type World,
  type ZoneType,
} from '../world';
import { hasRoadAccess, roadDistances } from './utilities';

/** Salt for the growth random stream; each Month mixes in its own index. */
const GROWTH_SALT = 0x67726f77;

export function growthRng(world: World, monthIndex: number): Rng {
  return createRng(deriveSeed(deriveSeed(world.seed, GROWTH_SALT), monthIndex));
}

export function demandFor(world: World, zone: ZoneType): number {
  switch (zone) {
    case Zone.Residential:
      return world.demand.residential;
    case Zone.Commercial:
      return world.demand.commercial;
    case Zone.Industrial:
      return world.demand.industrial;
  }
}

/** How many new Lots a zone type may grow this Month at the given Demand. */
export function growthBudget(demand: number): number {
  if (demand <= 0) return 0;
  return Math.ceil((demand * GROWTH.lotsPerMonthAtMaxDemand) / DEMAND.max);
}

function lotHas(world: World, origin: number, test: (i: number) => boolean): boolean {
  return lotTiles(world, origin).some(test);
}

/** Chance (out of 1000) per Month that a Building is abandoned, from Demand and crime. */
export function abandonChance(demand: number, crime: number): number {
  const fromDemand =
    demand < GROWTH.abandonDemand
      ? (GROWTH.abandonDemand - demand) * GROWTH.abandonChancePerMillePerPoint
      : 0;
  const fromCrime =
    crime > GROWTH.crimeAbandonThreshold
      ? (crime - GROWTH.crimeAbandonThreshold) * GROWTH.crimeAbandonChancePerMillePerPoint
      : 0;
  return fromDemand + fromCrime;
}

/** What a Month of growth did, for notifications. */
export interface GrowthReport {
  /** Buildings removed by decay or abandonment, and the origin of the first one (-1 if none). */
  removed: number;
  removedAt: number;
  grown: number;
  upgraded: number;
  downgraded: number;
}

export function emptyGrowthReport(): GrowthReport {
  return { removed: 0, removedAt: -1, grown: 0, upgraded: 0, downgraded: 0 };
}

/**
 * Decays or abandons Buildings whose conditions are bad. Returns how many were removed, and the
 * origin of the first one removed (-1 if none).
 */
export function decayBuildings(
  world: World,
  rng: Rng,
  distances: Uint8Array,
  changed: Set<number>,
): number {
  return decayBuildingsReport(world, rng, distances, changed).removed;
}

function decayBuildingsReport(
  world: World,
  rng: Rng,
  distances: Uint8Array,
  changed: Set<number>,
): { removed: number; removedAt: number } {
  let removed = 0;
  let removedAt = -1;
  const n = world.width * world.height;
  for (let origin = 0; origin < n; origin++) {
    if (world.lot[origin] !== origin + 1) continue;
    const kind = world.building[origin]!;
    if (!isGrowable(kind)) continue;
    // Always draw, so the stream does not depend on which Buildings are in a bad state.
    const roll = rng.nextInt(1000);
    const access = lotHas(world, origin, (i) => hasRoadAccess(distances, i));
    const bad = !access || world.powered[origin] === 0 || world.watered[origin] === 0;
    const months = bad ? world.decay[origin]! + 1 : 0;
    const chance = abandonChance(demandFor(world, kind), world.crime[origin]!);
    if (months >= GROWTH.decayMonths || roll < chance) {
      for (const i of lotTiles(world, origin)) changed.add(i);
      removeBuilding(world, origin);
      if (removed === 0) removedAt = origin;
      removed += 1;
    } else if (world.decay[origin] !== months) {
      world.decay[origin] = months;
      changed.add(origin);
    }
  }
  return { removed, removedAt };
}

/** True if tile `i` could become part of a new Lot of this zone type and density. */
function isFreeZoned(world: World, i: number, zone: ZoneType, density: number): boolean {
  return (
    world.zone[i] === zone &&
    world.density[i] === density &&
    world.building[i] === BuildingKind.None &&
    world.road[i] === 0 &&
    world.powerLine[i] === 0 &&
    world.floodWall[i] === 0 &&
    world.flood[i] === 0 &&
    world.terrain[i] !== Terrain.Water
  );
}

/**
 * True if the conditions on tile `i` let a Building of this zone type grow there: high density
 * needs enough land value, and homes avoid heavy air pollution.
 */
export function goodToGrow(world: World, i: number, zone: ZoneType): boolean {
  if (world.density[i] === Density.High && world.landValue[i]! < DENSITY.minLandValue) return false;
  if (zone === Zone.Residential && world.pollution[i]! >= GROWTH.homesMaxPollution) return false;
  return true;
}

/** True if a `size` x `size` Lot with its back tile at `origin` can grow now. */
function canGrowLot(
  world: World,
  origin: number,
  size: number,
  zone: ZoneType,
  density: number,
): boolean {
  const x0 = origin % world.width;
  const y0 = (origin - x0) / world.width;
  if (x0 + size > world.width || y0 + size > world.height) return false;
  // A Lot needs flat land: every tile at the same Elevation (PRD §4.2).
  const level = world.elevation[origin]!;
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const i = origin + dy * world.width + dx;
      if (!isFreeZoned(world, i, zone, density) || world.elevation[i] !== level) return false;
    }
  }
  return true;
}

/**
 * The largest Lot (trying `sizes` in order) that contains tile `seed` and can grow now. Every
 * placement of the square that covers `seed` is tried, back (top) placements first.
 */
function pickLot(
  world: World,
  seed: number,
  sizes: readonly number[],
  zone: ZoneType,
): { origin: number; size: number } | null {
  const sx = seed % world.width;
  const sy = (seed - sx) / world.width;
  const density = world.density[seed]!;
  for (const size of sizes) {
    for (let oy = size - 1; oy >= 0; oy--) {
      for (let ox = size - 1; ox >= 0; ox--) {
        const x = sx - ox;
        const y = sy - oy;
        if (x < 0 || y < 0) continue;
        const origin = y * world.width + x;
        if (canGrowLot(world, origin, size, zone, density)) return { origin, size };
      }
    }
  }
  return null;
}

function growLot(
  world: World,
  origin: number,
  size: number,
  zone: ZoneType,
  changed: Set<number>,
): void {
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const i = origin + dy * world.width + dx;
      world.building[i] = zone;
      world.lot[i] = origin + 1;
      world.lotSize[i] = size;
      world.lotDepth[i] = size;
      world.decay[i] = 0;
      world.level[i] = MIN_LEVEL;
      if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
      changed.add(i);
    }
  }
}

/** Fisher-Yates shuffle with the seeded PRNG. */
function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}

/** Grows new Buildings on zoned tiles. Returns how many Lots grew, per zone type. */
export function growBuildings(
  world: World,
  rng: Rng,
  distances: Uint8Array,
  changed: Set<number>,
): Record<ZoneType, number> {
  const grown: Record<ZoneType, number> = {
    [Zone.Residential]: 0,
    [Zone.Commercial]: 0,
    [Zone.Industrial]: 0,
  };
  const n = world.width * world.height;
  for (const zone of ZONES) {
    const budget = growthBudget(demandFor(world, zone));
    if (budget === 0) continue;
    const candidates: number[] = [];
    for (let i = 0; i < n; i++) {
      if (
        isFreeZoned(world, i, zone, world.density[i]!) &&
        hasRoadAccess(distances, i) &&
        world.powered[i] === 1 &&
        world.watered[i] === 1 &&
        goodToGrow(world, i, zone)
      ) {
        candidates.push(i);
      }
    }
    // Highest land value first; the seeded shuffle breaks ties (the sort is stable).
    shuffle(candidates, rng);
    candidates.sort((a, b) => world.landValue[b]! - world.landValue[a]!);
    for (const origin of candidates) {
      if (grown[zone] >= budget) break;
      const roll = rng.nextInt(100);
      if (!isFreeZoned(world, origin, zone, world.density[origin]!)) continue;
      const sizes =
        roll < GROWTH.lot3x3Chance
          ? [3, 2, 1]
          : roll < GROWTH.lot3x3Chance + GROWTH.lot2x2Chance
            ? [2, 1]
            : [1];
      const lot = pickLot(world, origin, sizes, zone);
      if (!lot) continue;
      growLot(world, lot.origin, lot.size, zone, changed);
      grown[zone] += 1;
    }
  }
  return grown;
}

/**
 * Upgrades and downgrades Building levels from land value (PRD §5.6: land value drives building
 * level). Returns how many Buildings went up and down a level.
 */
export function updateLevels(
  world: World,
  rng: Rng,
  changed: Set<number>,
): { upgraded: number; downgraded: number } {
  let upgraded = 0;
  let downgraded = 0;
  const upgrades: Record<ZoneType, number> = {
    [Zone.Residential]: 0,
    [Zone.Commercial]: 0,
    [Zone.Industrial]: 0,
  };
  const n = world.width * world.height;
  for (let origin = 0; origin < n; origin++) {
    if (world.lot[origin] !== origin + 1) continue;
    const kind = world.building[origin]!;
    if (!isGrowable(kind)) continue;
    // Always draw, so the stream does not depend on which Buildings can change level.
    const roll = rng.nextInt(100);
    const level = world.level[origin]! || MIN_LEVEL;
    const landValue = world.landValue[origin]!;
    let next = level;
    if (level > MIN_LEVEL && landValue < LEVELS.downgradeLandValue[level]!) next = level - 1;
    else if (
      level < MAX_LEVEL &&
      landValue >= LEVELS.upgradeLandValue[level]! &&
      demandFor(world, kind) > 0 &&
      world.powered[origin] === 1 &&
      world.watered[origin] === 1 &&
      roll < LEVELS.upgradeChance &&
      upgrades[kind] < LEVELS.upgradesPerMonth
    ) {
      next = level + 1;
      upgrades[kind] += 1;
    }
    if (next === world.level[origin]) continue;
    for (const i of lotTiles(world, origin)) {
      world.level[i] = next;
      changed.add(i);
    }
    if (next > level) upgraded += 1;
    else if (next < level) downgraded += 1;
  }
  return { upgraded, downgraded };
}

/** One Month of growth, decay and level changes. */
export function runGrowth(
  world: World,
  monthIndex: number,
  changed: Set<number>,
  report: GrowthReport = emptyGrowthReport(),
): GrowthReport {
  const rng = growthRng(world, monthIndex);
  const distances = roadDistances(world);
  const decay = decayBuildingsReport(world, rng, distances, changed);
  report.removed += decay.removed;
  if (report.removedAt < 0) report.removedAt = decay.removedAt;
  const grown = growBuildings(world, rng, distances, changed);
  report.grown += grown[Zone.Residential] + grown[Zone.Commercial] + grown[Zone.Industrial];
  const levels = updateLevels(world, rng, changed);
  report.upgraded += levels.upgraded;
  report.downgraded += levels.downgraded;
  return report;
}
