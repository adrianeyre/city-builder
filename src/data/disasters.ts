/**
 * Disaster types (PRD §4.2, §5.8; glossary: Disaster). Each disaster has a warning, an impact and a
 * recovery phase, with a length in Ticks for each. The scheduler rolls for each type at every
 * Month boundary. Every figure is a whole number (ADR-0002); the schema is checked at build time by
 * `validateDisasterTypes`.
 *
 * This file has no runtime imports, so the build-time check can load it directly with Node.
 */

export const DISASTER_IDS = ['fire', 'flood', 'outage', 'monster'] as const;
export type DisasterTypeId = (typeof DISASTER_IDS)[number];

export interface DisasterType {
  readonly id: DisasterTypeId;
  readonly name: string;
  /** Ticks of warning before the impact. */
  readonly warningTicks: number;
  /** Longest the impact lasts, in Ticks (a fire ends sooner once it is out). */
  readonly impactTicks: number;
  /** Ticks of recovery after the impact; rubble is cleared when it ends. */
  readonly recoveryTicks: number;
  /** Chance (out of 1000) per Month that a random one starts, when random disasters are on. */
  readonly chancePerMille: number;
  /** Random ones only start once the city has this many residents. */
  readonly minPopulation: number;
}

export const DISASTER_TYPES: Readonly<Record<DisasterTypeId, DisasterType>> = {
  fire: {
    id: 'fire',
    name: 'Fire',
    warningTicks: 3,
    impactTicks: 40,
    recoveryTicks: 60,
    chancePerMille: 40,
    minPopulation: 300,
  },
  flood: {
    id: 'flood',
    name: 'Flood',
    warningTicks: 10,
    impactTicks: 20,
    recoveryTicks: 60,
    chancePerMille: 15,
    minPopulation: 500,
  },
  outage: {
    id: 'outage',
    name: 'Power outage',
    warningTicks: 5,
    impactTicks: 30,
    recoveryTicks: 10,
    chancePerMille: 20,
    minPopulation: 300,
  },
  monster: {
    id: 'monster',
    name: 'Chaos monster',
    warningTicks: 10,
    impactTicks: 200,
    recoveryTicks: 60,
    chancePerMille: 8,
    minPopulation: 2000,
  },
};

/** How each disaster behaves (the numbers its system uses), next to the types. */
export const FIRE = {
  /** Days a tile burns before its Building is burnt out. */
  burnTicks: 12,
  /** Chance (out of 100) a day that a burning tile sets each 4-neighbour Building or tree alight. */
  spreadPercent: 18,
  /** Of that chance, the share full fire Coverage removes, in percent. */
  coverSpreadReductionPercent: 85,
  /** Chance (out of 100) a day that a burning tile under full fire Coverage is put out. */
  extinguishPercentAtFullCover: 45,
} as const;

export const FLOOD = {
  /** Water rises over land up to this Elevation (water sits at 0). */
  level: 1,
  /** The flood spreads at most this far (straight line) from where it starts. */
  radius: 14,
  /** Chance (out of 100) that a flooded Building is destroyed when the water recedes. */
  destroyPercent: 35,
  /** Flood wall price and upkeep per tile. */
  wallCostPerTile: 30,
  wallUpkeepPerTile: 1,
} as const;

export const OUTAGE = {
  /** Fee to repair a failed power plant at once. */
  repairCost: 2500,
} as const;

export const MONSTER = {
  /** Ticks per tile the monster walks. */
  ticksPerStep: 2,
  /** It wrecks this many tiles either side of its path. */
  halfWidth: 1,
} as const;
