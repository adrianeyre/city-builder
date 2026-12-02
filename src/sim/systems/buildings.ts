/**
 * What each Building contributes to the city: residents, jobs and utility use, all derived from
 * its kind and Lot size with the coefficients in `balance.ts`. City totals are recomputed from
 * the Buildings themselves, so the counters always match the map (PRD §4.1 UI).
 */
import { FLOOD } from '../../data/disasters';
import { JUNCTION_TYPE, NETWORK_TYPES } from '../../data/transport';
import { BUILDINGS, DEMAND, DENSITY, LEVELS, MAINTENANCE, POWER, TAX, WATER } from '../balance';
import { bridgeTypeAt } from '../networks';
import { controlUpkeep } from '../trafficControl';
import {
  leisureTypeOf,
  parkTypeOf,
  powerPlantTypeOf,
  serviceTypeOf,
  upkeepOf,
  waterPumpTypeOf,
} from '../placeables';
import { BuildingKind, Density, MIN_LEVEL, type Budget, type World } from '../world';

/**
 * A growable Building's density and level, which scale its figures (residents, jobs, utility use
 * and tax). Player-placed Buildings have neither.
 */
export interface Scale {
  readonly density: number;
  readonly level: number;
}

const BASE_SCALE: Scale = { density: Density.Low, level: MIN_LEVEL };

/** Percentage applied to a figure for this density and level. */
function scalePercent(scale: Scale, densityPercent: number): number {
  const level = LEVELS.figuresPercent[scale.level] ?? 100;
  return Math.floor(((scale.density === Density.High ? densityPercent : 100) * level) / 100);
}

/** `base` scaled by a Building's density and level (`densityPercent` for high density). */
export function scaled(
  base: number,
  scale: Scale,
  densityPercent: number = DENSITY.figuresPercent,
): number {
  return Math.floor((base * scalePercent(scale, densityPercent)) / 100);
}

/** The density and level of the Building whose Lot origin is `origin`. */
export function scaleOf(world: Pick<World, 'density' | 'level'>, origin: number): Scale {
  return { density: world.density[origin]!, level: world.level[origin]! || MIN_LEVEL };
}

export function residents(kind: number, size: number, scale: Scale = BASE_SCALE): number {
  return kind === BuildingKind.Residential
    ? scaled(BUILDINGS.residentsPerTile * size * size, scale)
    : 0;
}

export function jobs(kind: number, size: number, scale: Scale = BASE_SCALE): number {
  if (kind === BuildingKind.Commercial)
    return scaled(BUILDINGS.commercialJobsPerTile * size * size, scale);
  if (kind === BuildingKind.Industrial)
    return scaled(BUILDINGS.industrialJobsPerTile * size * size, scale);
  return 0;
}

/** Power a Building consumes. Utilities consume none: pumps work without power. */
export function powerUse(kind: number, size: number, scale: Scale = BASE_SCALE): number {
  let perTile = 0;
  if (kind === BuildingKind.Residential) perTile = POWER.residentialPerTile;
  else if (kind === BuildingKind.Commercial) perTile = POWER.commercialPerTile;
  else if (kind === BuildingKind.Industrial) perTile = POWER.industrialPerTile;
  return scaled(perTile * size * size, scale, DENSITY.utilityPercent);
}

/** Water a Building consumes. Utilities consume none. */
export function waterUse(kind: number, size: number, scale: Scale = BASE_SCALE): number {
  let perTile = 0;
  if (kind === BuildingKind.Residential) perTile = WATER.residentialPerTile;
  else if (kind === BuildingKind.Commercial) perTile = WATER.commercialPerTile;
  else if (kind === BuildingKind.Industrial) perTile = WATER.industrialPerTile;
  return scaled(perTile * size * size, scale, DENSITY.utilityPercent);
}

/** Residents of the Building whose Lot origin is `origin` (0 if it is not a home). */
export function lotResidents(world: World, origin: number): number {
  return residents(world.building[origin]!, world.lotSize[origin]!, scaleOf(world, origin));
}

/** Jobs in the Building whose Lot origin is `origin`. */
export function lotJobs(world: World, origin: number): number {
  return jobs(world.building[origin]!, world.lotSize[origin]!, scaleOf(world, origin));
}

/** Power used by the Building whose Lot origin is `origin`. */
export function lotPowerUse(world: World, origin: number): number {
  return powerUse(world.building[origin]!, world.lotSize[origin]!, scaleOf(world, origin));
}

/** Water used by the Building whose Lot origin is `origin`. */
export function lotWaterUse(world: World, origin: number): number {
  return waterUse(world.building[origin]!, world.lotSize[origin]!, scaleOf(world, origin));
}

/**
 * Monthly property tax of the growable Building whose Lot origin is `origin`, at `taxRate`
 * percent: every tile is worth `TAX.valuePerTile` plus its land value, scaled by density and level.
 */
export function lotTax(world: World, origin: number, taxRate: number = world.taxRate): number {
  const w = world.lotSize[origin]!;
  const h = world.lotDepth[origin]!;
  let value = 0;
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++)
      value += TAX.valuePerTile + world.landValue[origin + dy * world.width + dx]!;
  return Math.floor((scaled(value, scaleOf(world, origin)) * taxRate) / 100);
}

export interface CityTotals {
  readonly population: number;
  readonly commercialJobs: number;
  readonly industrialJobs: number;
  readonly jobs: number;
  /** Growable Buildings by zone type, and how many tiles they cover. */
  readonly buildings: {
    readonly residential: number;
    readonly commercial: number;
    readonly industrial: number;
    readonly powerPlants: number;
    readonly waterPumps: number;
    readonly services: number;
    readonly leisureVenues: number;
    readonly stations: number;
    readonly airports: number;
    readonly busStops: number;
    readonly parks: number;
    readonly landmarks: number;
    /** Tiles of rubble left by disasters. */
    readonly rubble: number;
  };
  /** Airports with a road along one side: only a working airport raises Demand. */
  readonly operatingAirports: number;
  /** Average happiness of the city's residents (0 to 100; the neutral value when nobody lives here). */
  readonly residentHappiness: number;
  /** Growable Buildings by Lot size: index 1, 2 and 3 for 1x1, 2x2 and 3x3. */
  readonly lotsBySize: readonly [number, number, number, number];
  /**
   * The budget the next Month boundary will settle, at today's tax rate, land values and map:
   * property tax in, upkeep and maintenance out.
   */
  readonly budget: Budget;
  /** Every expense in `budget`: what the next Month boundary charges before income. */
  readonly upkeep: number;
}

/** True when a road tile touches a side of the Lot whose origin is `origin`. */
export function lotTouchesRoad(world: World, origin: number): boolean {
  const { width, height } = world;
  const x0 = origin % width;
  const y0 = (origin - x0) / width;
  const w = world.lotSize[origin]!;
  const h = world.lotDepth[origin]!;
  const road = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && world.road[y * width + x] === 1;
  for (let dx = 0; dx < w; dx++) if (road(x0 + dx, y0 - 1) || road(x0 + dx, y0 + h)) return true;
  for (let dy = 0; dy < h; dy++) if (road(x0 - 1, y0 + dy) || road(x0 + w, y0 + dy)) return true;
  return false;
}

/** Monthly upkeep of the networks: rail and motorway tiles, Junctions and Bridges. */
export function networkUpkeep(world: World): number {
  return networkCosts(world).transport;
}

/**
 * Monthly costs of the networks: transport (rail and motorway tiles, Junctions and Bridges), road
 * maintenance, and power-line, underground pipe and cable, and flood-wall maintenance.
 */
export function networkCosts(world: World): {
  transport: number;
  roads: number;
  powerLines: number;
} {
  let transport = 0;
  let roads = 0;
  let powerLines = 0;
  const { rail, motorway, junction, bridge, road, powerLine, floodWall, waterPipe, powerCable } =
    world;
  const { roadTunnel, railTunnel, tunnelPortal } = world;
  for (let i = 0; i < rail.length; i++) {
    if (road[i] === 1) roads += MAINTENANCE.roadPerTile;
    if (powerLine[i] === 1) powerLines += MAINTENANCE.powerLinePerTile;
    if (waterPipe[i] === 1) powerLines += MAINTENANCE.waterPipePerTile;
    if (powerCable[i] === 1) powerLines += MAINTENANCE.powerCablePerTile;
    if (floodWall[i] === 1) powerLines += FLOOD.wallUpkeepPerTile;
    if (rail[i] === 1) transport += NETWORK_TYPES.rail.upkeepPerTile;
    if (motorway[i] === 1) transport += NETWORK_TYPES.motorway.upkeepPerTile;
    if (junction[i] === 1) transport += JUNCTION_TYPE.upkeep;
    if (bridge[i] !== 0) transport += bridgeTypeAt(world, i)?.upkeepPerTile ?? 0;
    if (roadTunnel[i] === 1) transport += MAINTENANCE.roadTunnelPerTile;
    if (railTunnel[i] === 1) transport += MAINTENANCE.railTunnelPerTile;
    if (tunnelPortal[i] !== 0) transport += MAINTENANCE.tunnelPortal;
    if (world.trafficControl[i] !== 0) transport += controlUpkeep(world, i);
  }
  return { transport, roads, powerLines };
}

/** Sums every Building on the map. Each Building is counted once, at its Lot's origin tile. */
export function cityTotals(world: World): CityTotals {
  let population = 0;
  let commercialJobs = 0;
  let industrialJobs = 0;
  const counts = {
    residential: 0,
    commercial: 0,
    industrial: 0,
    powerPlants: 0,
    waterPumps: 0,
    services: 0,
    leisureVenues: 0,
    stations: 0,
    airports: 0,
    busStops: 0,
    parks: 0,
    landmarks: 0,
    rubble: 0,
  };
  let operatingAirports = 0;
  let happinessSum = 0;
  const network = networkCosts(world);
  const income = { residential: 0, commercial: 0, industrial: 0 };
  const expenses = {
    services: 0,
    leisure: 0,
    transport: network.transport,
    roads: network.roads,
    utilities: network.powerLines,
  };
  const lotsBySize: [number, number, number, number] = [0, 0, 0, 0];
  const { building, lot, lotSize } = world;
  for (let i = 0; i < building.length; i++) {
    if (lot[i] !== i + 1) continue;
    const kind = building[i]!;
    const size = lotSize[i]!;
    switch (kind) {
      case BuildingKind.Residential: {
        const people = lotResidents(world, i);
        population += people;
        happinessSum += people * world.happiness[i]!;
        counts.residential += 1;
        lotsBySize[size] = (lotsBySize[size] ?? 0) + 1;
        income.residential += lotTax(world, i);
        break;
      }
      case BuildingKind.Commercial:
        commercialJobs += lotJobs(world, i);
        counts.commercial += 1;
        lotsBySize[size] = (lotsBySize[size] ?? 0) + 1;
        income.commercial += lotTax(world, i);
        break;
      case BuildingKind.Industrial:
        industrialJobs += lotJobs(world, i);
        counts.industrial += 1;
        lotsBySize[size] = (lotsBySize[size] ?? 0) + 1;
        income.industrial += lotTax(world, i);
        break;
      case BuildingKind.Station:
        counts.stations += 1;
        expenses.transport += upkeepOf(kind);
        break;
      case BuildingKind.BusStop:
        counts.busStops += 1;
        expenses.transport += upkeepOf(kind);
        break;
      case BuildingKind.Rubble:
        counts.rubble += 1;
        break;
      case BuildingKind.Airport:
        counts.airports += 1;
        if (lotTouchesRoad(world, i)) operatingAirports += 1;
        expenses.transport += upkeepOf(kind);
        break;
      default:
        if (powerPlantTypeOf(kind)) {
          counts.powerPlants += 1;
          expenses.utilities += powerPlantTypeOf(kind)!.upkeep;
        } else if (waterPumpTypeOf(kind)) {
          counts.waterPumps += 1;
          expenses.utilities += waterPumpTypeOf(kind)!.upkeep;
        } else if (serviceTypeOf(kind)) {
          counts.services += 1;
          expenses.services += upkeepOf(kind);
        } else if (leisureTypeOf(kind)) {
          counts.leisureVenues += 1;
          expenses.leisure += upkeepOf(kind);
        } else if (parkTypeOf(kind)) {
          if (parkTypeOf(kind)!.landmark) counts.landmarks += 1;
          else counts.parks += 1;
          expenses.leisure += upkeepOf(kind);
        }
    }
  }
  const budget: Budget = { income, expenses };
  return {
    population,
    commercialJobs,
    industrialJobs,
    jobs: commercialJobs + industrialJobs,
    buildings: counts,
    operatingAirports,
    residentHappiness:
      population > 0 ? Math.floor(happinessSum / population) : DEMAND.neutralHappiness,
    lotsBySize,
    budget,
    upkeep:
      expenses.services +
      expenses.leisure +
      expenses.transport +
      expenses.roads +
      expenses.utilities,
  };
}
