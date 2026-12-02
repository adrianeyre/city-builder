/**
 * The City menu's Overview: what the city is made of, read from the main thread's tile mirror (so
 * it needs nothing new from the worker), and the monthly history the charts draw from.
 */
import { TICKS_PER_MONTH, DEMAND } from '../sim/balance';
import { cityTotals } from '../sim/systems/buildings';
import { Zone, type World, type ZoneType, type Demand } from '../sim/world';

export const ZONE_KEYS = ['residential', 'commercial', 'industrial'] as const;
export type ZoneKey = (typeof ZONE_KEYS)[number];

export const ZONE_NAMES: Readonly<Record<ZoneKey, string>> = {
  residential: 'Residential',
  commercial: 'Commercial',
  industrial: 'Industrial',
};

const ZONE_OF: Readonly<Record<ZoneType, ZoneKey>> = {
  [Zone.Residential]: 'residential',
  [Zone.Commercial]: 'commercial',
  [Zone.Industrial]: 'industrial',
};

/** Zoned tiles of one type: how many, how many have grown a Building, and at which density. */
export interface ZoneLand {
  readonly zoned: number;
  readonly built: number;
  /** Zoned tiles painted high density (the rest are low). */
  readonly high: number;
}

/** One kind of Building and how many the city has. */
export interface BuildingCount {
  readonly label: string;
  readonly count: number;
}

/** Averages over the tiles of the city's homes, shops and factories, each 0 to 100. */
export interface Conditions {
  readonly landValue: number;
  readonly happiness: number;
  readonly pollution: number;
  readonly crime: number;
}

export interface CityOverview {
  readonly land: Readonly<Record<ZoneKey, ZoneLand>>;
  /** Every kind of Building the city has at least one of, most first. */
  readonly buildings: readonly BuildingCount[];
  /** Null until anything has grown. */
  readonly conditions: Conditions | null;
}

type OverviewWorld = Pick<
  World,
  | 'width'
  | 'height'
  | 'zone'
  | 'density'
  | 'building'
  | 'landValue'
  | 'happiness'
  | 'pollution'
  | 'crime'
>;

/** Reads the overview from a world's Layers (the main thread's mirror, or the worker's world). */
export function cityOverview(world: World): CityOverview {
  return { ...landAndConditions(world), buildings: buildingCounts(world) };
}

function landAndConditions(world: OverviewWorld): Omit<CityOverview, 'buildings'> {
  const counts = {
    residential: { zoned: 0, built: 0, high: 0 },
    commercial: { zoned: 0, built: 0, high: 0 },
    industrial: { zoned: 0, built: 0, high: 0 },
  };
  let developed = 0;
  let landValue = 0;
  let happiness = 0;
  let pollution = 0;
  let crime = 0;
  const { zone, density, building } = world;
  for (let i = 0; i < zone.length; i++) {
    const z = zone[i]!;
    if (z === Zone.None) continue;
    const row = counts[ZONE_OF[z as ZoneType]];
    row.zoned += 1;
    if (density[i] === 1) row.high += 1;
    // Growable Buildings share their value with the Zone they grow on.
    if (building[i] !== z) continue;
    row.built += 1;
    developed += 1;
    landValue += world.landValue[i]!;
    happiness += world.happiness[i]!;
    pollution += world.pollution[i]!;
    crime += world.crime[i]!;
  }
  const mean = (sum: number): number => Math.round(sum / developed);
  return {
    land: counts,
    conditions:
      developed === 0
        ? null
        : {
            landValue: mean(landValue),
            happiness: mean(happiness),
            pollution: mean(pollution),
            crime: mean(crime),
          },
  };
}

function buildingCounts(world: World): BuildingCount[] {
  const b = cityTotals(world).buildings;
  const rows: BuildingCount[] = [
    { label: 'Homes', count: b.residential },
    { label: 'Shops & offices', count: b.commercial },
    { label: 'Factories', count: b.industrial },
    { label: 'Services', count: b.services },
    { label: 'Parks', count: b.parks },
    { label: 'Leisure', count: b.leisureVenues },
    { label: 'Landmarks', count: b.landmarks },
    { label: 'Power plants', count: b.powerPlants },
    { label: 'Water pumps', count: b.waterPumps },
    { label: 'Stations & stops', count: b.stations + b.busStops },
    { label: 'Airports', count: b.airports },
    { label: 'Rubble', count: b.rubble },
  ];
  return rows.filter((r) => r.count > 0).sort((a, b) => b.count - a.count);
}

/** The zone types the city most wants more of: positive Demand, strongest first. */
export function landNeeded(demand: Readonly<Demand>): ZoneKey[] {
  return ZONE_KEYS.filter((k) => demand[k] > DEMAND.max * 0.1).sort(
    (a, b) => demand[b] - demand[a],
  );
}

/** One month's figures, for the history charts. */
export interface CitySample {
  /** Months since the city was founded. */
  readonly month: number;
  readonly population: number;
  readonly jobs: number;
}

/** The longest history kept: twenty years of months. */
export const HISTORY_MONTHS = 240;

/**
 * Adds this Tick's figures to the history: one sample a month, the latest kept up to date while the
 * month runs. A tick earlier than the last sample (a city loaded, or a new one) starts again.
 */
export function recordSample(
  history: readonly CitySample[],
  tick: number,
  population: number,
  jobs: number,
): readonly CitySample[] {
  const month = Math.floor(tick / TICKS_PER_MONTH);
  const sample: CitySample = { month, population, jobs };
  const last = history.at(-1);
  if (!last || month < last.month) return [sample];
  if (month === last.month) {
    if (last.population === population && last.jobs === jobs) return history;
    return [...history.slice(0, -1), sample];
  }
  return [...history, sample].slice(-HISTORY_MONTHS);
}
