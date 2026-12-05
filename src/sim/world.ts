/**
 * The world model: a square grid of Tiles whose per-tile data is stored in Layers (flat integer
 * typed arrays sized `width * height`, ADR-0002). The simulation only knows Tiles; isometric
 * projection is purely a rendering concern.
 */
import { ECONOMY, TAX } from './balance';
import type { Seed } from './rng';

/** Game modes (PRD §4.2, decision 5; glossary: Sandbox, Standard). */
export const GameMode = {
  Standard: 0,
  Sandbox: 1,
} as const;
export type GameMode = (typeof GameMode)[keyof typeof GameMode];

export function isGameMode(value: unknown): value is GameMode {
  return value === GameMode.Standard || value === GameMode.Sandbox;
}

/** A per-tile integer array of length `width * height`. */
export type Layer = Uint8Array | Int16Array | Int32Array;

/** What covers the ground of a Tile. Stored in the `terrain` Layer. */
export const Terrain = {
  Grass: 0,
  Water: 1,
  Trees: 2,
} as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

/**
 * A Zone painted onto a Tile (PRD §4.1). Stored in the `zone` Layer; whether it is low or high
 * density is stored separately, in the `density` Layer.
 */
export const Zone = {
  None: 0,
  Residential: 1,
  Commercial: 2,
  Industrial: 3,
} as const;
export type Zone = (typeof Zone)[keyof typeof Zone];
export const ZONES = [Zone.Residential, Zone.Commercial, Zone.Industrial] as const;
export type ZoneType = (typeof ZONES)[number];

/** How densely a Zone is built up (glossary: Zone). Stored in the `density` Layer. */
export const Density = {
  Low: 0,
  High: 1,
} as const;
export type Density = (typeof Density)[keyof typeof Density];

export function isDensity(value: unknown): value is Density {
  return value === Density.Low || value === Density.High;
}

/** Building levels of growable Buildings: small, medium and large (glossary: Building level). */
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 3;

export function isZoneType(value: unknown): value is ZoneType {
  return value === Zone.Residential || value === Zone.Commercial || value === Zone.Industrial;
}

/**
 * What kind of Building occupies a Lot. Stored in the `building` Layer on every tile of the Lot.
 * Growable kinds share their value with the Zone they grow on.
 */
export const BuildingKind = {
  None: 0,
  Residential: Zone.Residential,
  Commercial: Zone.Commercial,
  Industrial: Zone.Industrial,
  PowerPlant: 10,
  WaterPump: 11,
  FireStation: 12,
  PoliceStation: 13,
  Clinic: 14,
  Hospital: 15,
  School: 16,
  FootballStadium: 20,
  IceRink: 21,
  Station: 22,
  Airport: 23,
  /** What a fire, flood or the chaos monster leaves behind: one 1x1 Lot per tile, until cleared. */
  Rubble: 24,
  BusStop: 25,
  SmallPark: 30,
  Plaza: 31,
  LargePark: 32,
  Monument: 33,
  ClockTower: 34,
  ObservationWheel: 35,
  FireHeadquarters: 40,
  FirePost: 41,
  PoliceHeadquarters: 42,
  PoliceBox: 43,
  Courthouse: 44,
  Prison: 45,
  AmbulanceStation: 46,
  CareHome: 47,
  Pharmacy: 48,
  Library: 49,
  Nursery: 50,
  College: 51,
  University: 52,
  Playground: 60,
  PicnicArea: 61,
  CommunityGarden: 62,
  SplashPad: 63,
  BasketballCourt: 64,
  Allotments: 65,
  SkatePark: 66,
  TennisCourts: 67,
  BowlingGreen: 68,
  DuckPond: 69,
  RoseGarden: 70,
  Bandstand: 71,
  WildflowerMeadow: 72,
  DogPark: 73,
  RockGarden: 74,
  HedgeMaze: 75,
  TownHall: 80,
  Cathedral: 81,
  ParishChurch: 82,
  CastleKeep: 83,
  Windmill: 84,
  Lighthouse: 85,
  Pagoda: 86,
  MemorialArch: 87,
  BroadcastTower: 88,
  Observatory: 89,
  PalmHouse: 90,
  Cinema: 100,
  Theatre: 101,
  ConcertHall: 102,
  Museum: 103,
  ArtGallery: 104,
  Aquarium: 105,
  Zoo: 106,
  Lido: 107,
  BowlingAlley: 108,
  Funfair: 109,
  FireTrainingGround: 120,
  FireWatchtower: 121,
  MountedPolice: 122,
  PoliceTrainingCollege: 123,
  DentalSurgery: 124,
  ChildrensHospital: 125,
  AirAmbulanceBase: 126,
  SecondarySchool: 127,
  ArtSchool: 128,
  ResearchInstitute: 129,
  Conservatoire: 130,
  SportsCentre: 140,
  Velodrome: 141,
  Racecourse: 142,
  GolfCourse: 143,
  Arcade: 144,
  Casino: 145,
  Nightclub: 146,
  Planetarium: 147,
  ScienceCentre: 148,
  OperaHouse: 149,
  WaterPark: 150,
  ClimbingCentre: 151,
  CricketGround: 152,
  GoKartTrack: 153,
  CircusTent: 154,
  TankMuseum: 155,
  RocketPad: 156,
  BalloonField: 157,
  WatersportsLake: 158,
  Dodgems: 159,
  Fountain: 160,
  JapaneseGarden: 161,
  SculptureGarden: 162,
  BoatingLake: 163,
  MiniGolf: 164,
  OutdoorGym: 165,
  AdventurePlayground: 166,
  Orchard: 167,
  CityFarm: 168,
  Arboretum: 169,
  BmxTrack: 170,
  ButterflyHouse: 171,
  VictoryColumn: 180,
  Obelisk: 181,
  AbbeyRuins: 182,
  StoneCircle: 183,
  MarketCross: 184,
  ObservationTower: 185,
  Mosque: 186,
  Synagogue: 187,
  HinduTemple: 188,
  Biodome: 189,
  StatelyHome: 190,
  Amphitheatre: 191,
  DieselGenerator: 200,
  WindTurbine: 201,
  WindFarm: 202,
  SolarFarm: 203,
  GasPowerStation: 204,
  BiomassPowerStation: 205,
  EnergyFromWaste: 206,
  GeothermalPowerStation: 207,
  TidalPowerStation: 208,
  HydroelectricPowerStation: 209,
  SolarTower: 210,
  NuclearPowerStation: 211,
  FusionReactor: 212,
  WindPump: 220,
  RainwaterTanks: 221,
  BoreholePump: 222,
  WaterTower: 223,
  IntakeTower: 224,
  PumpingStation: 225,
  DesalinationPlant: 226,
  TreatmentWorks: 227,
  Motocross: 228,
  MiniatureRailway: 229,
  ZipWire: 230,
  Aerodrome: 231,
  MonsterTruckArena: 232,
} as const;
export type BuildingKind = (typeof BuildingKind)[keyof typeof BuildingKind];

/** Buildings the player places directly (the city grows the rest on zoned Lots). */
export type PlaceableKind = Exclude<
  BuildingKind,
  ZoneType | typeof BuildingKind.None | typeof BuildingKind.Rubble
>;

export function isGrowable(kind: number): kind is ZoneType {
  return isZoneType(kind);
}

/** Logical coordinates of a Tile on the grid. */
export interface TilePos {
  readonly x: number;
  readonly y: number;
}

export interface WorldLayers {
  /** Ground cover (`Terrain`). */
  readonly terrain: Uint8Array;
  /** Height of each tile in Elevation steps: water at 0, hills up to `ELEVATION.maxSteps`. */
  readonly elevation: Int16Array;
  /** 1 where the tile is part of the Road network, else 0. */
  readonly road: Uint8Array;
  /** Painted `Zone`, kept when the Building on it is destroyed. */
  readonly zone: Uint8Array;
  /**
   * `Density` of the painted Zone (kept with it). A growable Building has the density of the tiles
   * it grew on.
   */
  readonly density: Uint8Array;
  /** 1 where a power line runs (it may share the tile with a road). */
  readonly powerLine: Uint8Array;
  /** `BuildingKind` of the Building occupying the tile, on every tile of its Lot. */
  readonly building: Uint8Array;
  /** Index of the Lot's origin (back, top) tile plus one, on every tile of a Lot; 0 if none. */
  readonly lot: Int32Array;
  /**
   * Width along x of the Lot the tile belongs to; 0 if none. Growable Lots are square (1, 2 or 3);
   * player-placed Buildings may be rectangular.
   */
  readonly lotSize: Uint8Array;
  /** Depth along y of the Lot the tile belongs to (equal to `lotSize` for square Lots); 0 if none. */
  readonly lotDepth: Uint8Array;
  /** 1 where the Power network serves the tile (a powered Building, or Coverage for growth). */
  readonly powered: Uint8Array;
  /** 1 where the Water network serves the tile (a watered Building, or Coverage for growth). */
  readonly watered: Uint8Array;
  /** On a Lot's origin tile: Months in a row its Building has had bad conditions. */
  readonly decay: Uint8Array;
  /**
   * Building level (1 small, 2 medium, 3 large) on every tile of a growable Building's Lot; 0
   * elsewhere.
   */
  readonly level: Uint8Array;
  /**
   * On a Service building's origin tile: the residents it is serving, in hundredths (a resident
   * covered by two buildings of the same category counts half against each). 0 elsewhere.
   */
  readonly serviceLoad: Int32Array;
  /** Coverage strength (0 to 100) of each service category, after capacity weakening. */
  readonly fireCover: Uint8Array;
  readonly policeCover: Uint8Array;
  readonly healthCover: Uint8Array;
  readonly educationCover: Uint8Array;
  /** Layers (PRD §5.6), recomputed at every Month boundary. Fire risk, 0 to 100. */
  readonly fireRisk: Uint8Array;
  /** Crime, 0 to 100. */
  readonly crime: Uint8Array;
  /** Air pollution, 0 to 100. */
  readonly pollution: Uint8Array;
  /** Noise, 0 to 100. */
  readonly noise: Uint8Array;
  /**
   * Traffic on road and motorway tiles: the Month's load as a percentage of the tile's capacity,
   * up to 255 (0 elsewhere).
   */
  readonly traffic: Uint8Array;
  /** Land value, 0 to 255. */
  readonly landValue: Uint8Array;
  /** Happiness, 0 to 100. */
  readonly happiness: Uint8Array;
  /** 1 where the tile is part of the Rail network (at ground level, or on a Bridge). */
  readonly rail: Uint8Array;
  /** 1 where the tile is part of the Motorway network (at ground level, or on a Bridge). */
  readonly motorway: Uint8Array;
  /** 1 on a road tile that holds a Junction: the only link between roads and motorways. */
  readonly junction: Uint8Array;
  /**
   * Bridge type index plus one (`BRIDGE_IDS` order) where a Bridge deck passes over the tile; 0 if
   * none. The deck carries that type's network; any other network on the tile runs underneath.
   */
  readonly bridge: Uint8Array;
  /**
   * Passengers a Month: on a rail tile, those riding along it; on a Station, those boarding or
   * leaving there. 0 elsewhere. Recomputed with the Layers.
   */
  readonly ridership: Int32Array;
  /**
   * Fire: days a burning tile has left to burn (0 when it is not burning). A Building burns on
   * every tile of its Lot.
   */
  readonly fire: Uint8Array;
  /** 1 where a flood covers the tile. Flooded Buildings lose power and water; flooded roads close. */
  readonly flood: Uint8Array;
  /** 1 where a flood wall stands: floods never pass it. */
  readonly floodWall: Uint8Array;
  /** 1 on every tile of a power plant that has failed (a power outage): it supplies nothing. */
  readonly outage: Uint8Array;
  /** Bus passengers a Month riding along each road tile (0 elsewhere); on a bus stop, its riders. */
  readonly busRiders: Int32Array;
  /**
   * 1 where an underground water pipe runs (ADR-0011). Pipes carry water from pumps like roads do,
   * and run under anything: roads, zones, Buildings and water.
   */
  readonly waterPipe: Uint8Array;
  /**
   * 1 where an underground power cable runs (ADR-0011). A cable conducts like a power line but
   * takes no room on the surface, and still passes power on under a Building that has none.
   */
  readonly powerCable: Uint8Array;
  /**
   * 1 where a road runs through a tunnel under the tile (ADR-0013). A tunnel takes no room on the
   * surface and links to the surface network only at a Tunnel entrance.
   */
  readonly roadTunnel: Uint8Array;
  /** 1 where rail runs through a tunnel under the tile (ADR-0013). */
  readonly railTunnel: Uint8Array;
  /**
   * On a Tunnel entrance's tile: the direction (`NEIGHBOURS` bit plus one) of the rock face it is
   * cut into, where its tunnel starts; 0 elsewhere. The road or rail on the tile runs into it.
   */
  readonly tunnelPortal: Uint8Array;
  /**
   * On a road junction (a road tile with three or four road neighbours): the `TrafficControl` that
   * runs it, traffic lights or a roundabout (ADR-0017); 0 for none.
   */
  readonly trafficControl: Uint8Array;
}

/** One Month's budget (PRD §5.7), in whole money units. */
export interface Budget {
  /** Property tax by zone type. */
  readonly income: {
    readonly residential: number;
    readonly commercial: number;
    readonly industrial: number;
  };
  /** Expenses by category. */
  readonly expenses: {
    /** Service buildings. */
    readonly services: number;
    /** Leisure venues, parks and landmarks. */
    readonly leisure: number;
    /** Rail, motorways, Junctions, Bridges, Stations and the Airport. */
    readonly transport: number;
    /** Road maintenance. */
    readonly roads: number;
    /** Power plants, water pumps, power-line and flood-wall maintenance. */
    readonly utilities: number;
  };
}

export const EMPTY_BUDGET: Budget = {
  income: { residential: 0, commercial: 0, industrial: 0 },
  expenses: { services: 0, leisure: 0, transport: 0, roads: 0, utilities: 0 },
};

/** Total income of a Budget. */
export function budgetIncome(budget: Budget): number {
  const { residential, commercial, industrial } = budget.income;
  return residential + commercial + industrial;
}

/** Total expenses of a Budget. */
export function budgetExpenses(budget: Budget): number {
  const { services, leisure, transport, roads, utilities } = budget.expenses;
  return services + leisure + transport + roads + utilities;
}

/** The disasters a city can suffer (PRD §5.8), in `DISASTER_IDS` order. */
export type DisasterId = 'fire' | 'flood' | 'outage' | 'monster';

/** Where a disaster is in its life: a warning, then the impact, then recovery (PRD §5.8). */
export type DisasterPhase = 'warning' | 'impact' | 'recovery';

/** A disaster under way. Plain data, so it is hashed, cloned and saved with the World. */
export interface ActiveDisaster {
  /** Unique within the city, increasing. */
  readonly id: number;
  readonly type: DisasterId;
  phase: DisasterPhase;
  /** Ticks left in the current phase. */
  ticksLeft: number;
  /** Where it is: the fire's first Building, the flood's shore, the failed plant, the monster. */
  x: number;
  y: number;
  /** The chaos monster's destination at the far edge of the map (its start for other types). */
  readonly tx: number;
  readonly ty: number;
}

/** A Scenario's progress (PRD §4.2). */
export type ScenarioStatus = 'active' | 'won' | 'lost';

export interface ScenarioState {
  /** Scenario id from `src/data/scenarios.ts`. */
  readonly id: string;
  status: ScenarioStatus;
  /** The Month the goals were met or failed (0 while active). */
  endedAtMonth: number;
}

/** Options chosen when the city was founded (the new-city dialog), kept with the World. */
export interface CityOptions {
  /** Random disasters happen (the player can still start one from the disasters menu). */
  disasters: boolean;
  /** The chaos monster is among the random disasters. Off by default. */
  monster: boolean;
}

/**
 * Options of a bare World (tests, benchmarks): no random disasters, so results depend only on the
 * Commands. A city founded from the new-city dialog starts with `NEW_CITY_OPTIONS`.
 */
export const DEFAULT_CITY_OPTIONS: CityOptions = { disasters: false, monster: false };

/** What the new-city dialog offers by default: random disasters on, the chaos monster off. */
export const NEW_CITY_OPTIONS: CityOptions = { disasters: true, monster: false };

/** Smoothed Demand per zone type, in `[-DEMAND.max, DEMAND.max]` (PRD §5.3). */
export interface Demand {
  residential: number;
  commercial: number;
  industrial: number;
}

export interface World extends WorldLayers {
  readonly width: number;
  readonly height: number;
  readonly seed: Seed;
  /** Ticks elapsed since the city was founded. */
  tick: number;
  readonly demand: Demand;
  /** City funds in whole money units. Negative funds are debt (see `monthsInDebt`). */
  funds: number;
  /** Property tax rate, in percent (PRD §5.7). */
  taxRate: number;
  /**
   * Month boundaries in a row at which funds were negative: the bankruptcy warning stage. 0 when
   * the city is solvent.
   */
  monthsInDebt: number;
  /** The last Month's budget, as settled at the last Month boundary. */
  lastBudget: Budget;
  /** Standard, or Sandbox (unlimited money, no bankruptcy). */
  mode: GameMode;
  options: CityOptions;
  /** Disasters under way, oldest first. */
  disasters: ActiveDisaster[];
  /** The id the next disaster gets. */
  nextDisasterId: number;
  /** The Scenario being played, or null for a free city. */
  scenario: ScenarioState | null;
}

/** Scalar (non-Layer) state that Commands may change, recorded in their Patches. */
export interface WorldScalars {
  readonly funds: number;
  readonly taxRate: number;
  /**
   * The disasters under way (a repair ends an outage early, the menu starts one) and the city's
   * options, as a JSON string.
   */
  readonly state: string;
}

export type LayerName = keyof WorldLayers;

/** Names of every Layer, in a fixed order (used for hashing, diffs and saves). */
export const LAYER_NAMES = [
  'terrain',
  'elevation',
  'road',
  'zone',
  'density',
  'powerLine',
  'building',
  'lot',
  'lotSize',
  'lotDepth',
  'powered',
  'watered',
  'decay',
  'level',
  'serviceLoad',
  'fireCover',
  'policeCover',
  'healthCover',
  'educationCover',
  'fireRisk',
  'crime',
  'pollution',
  'noise',
  'traffic',
  'landValue',
  'happiness',
  'rail',
  'motorway',
  'junction',
  'bridge',
  'ridership',
  'fire',
  'flood',
  'floodWall',
  'outage',
  'busRiders',
  'waterPipe',
  'powerCable',
  'roadTunnel',
  'railTunnel',
  'tunnelPortal',
  'trafficControl',
] as const satisfies readonly LayerName[];

/** The integer typed array used to store each Layer. */
export const LAYER_TYPES = {
  terrain: Uint8Array,
  elevation: Int16Array,
  road: Uint8Array,
  zone: Uint8Array,
  density: Uint8Array,
  powerLine: Uint8Array,
  building: Uint8Array,
  lot: Int32Array,
  lotSize: Uint8Array,
  lotDepth: Uint8Array,
  powered: Uint8Array,
  watered: Uint8Array,
  decay: Uint8Array,
  level: Uint8Array,
  serviceLoad: Int32Array,
  fireCover: Uint8Array,
  policeCover: Uint8Array,
  healthCover: Uint8Array,
  educationCover: Uint8Array,
  fireRisk: Uint8Array,
  crime: Uint8Array,
  pollution: Uint8Array,
  noise: Uint8Array,
  traffic: Uint8Array,
  landValue: Uint8Array,
  happiness: Uint8Array,
  rail: Uint8Array,
  motorway: Uint8Array,
  junction: Uint8Array,
  bridge: Uint8Array,
  ridership: Int32Array,
  fire: Uint8Array,
  flood: Uint8Array,
  floodWall: Uint8Array,
  outage: Uint8Array,
  busRiders: Int32Array,
  waterPipe: Uint8Array,
  powerCable: Uint8Array,
  roadTunnel: Uint8Array,
  railTunnel: Uint8Array,
  tunnelPortal: Uint8Array,
  trafficControl: Uint8Array,
} as const satisfies Record<
  LayerName,
  Uint8ArrayConstructor | Int16ArrayConstructor | Int32ArrayConstructor
>;

function createLayers(count: number): WorldLayers {
  const layers = {} as Record<LayerName, Layer>;
  for (const name of LAYER_NAMES) layers[name] = new LAYER_TYPES[name](count);
  return layers as unknown as WorldLayers;
}

export function createWorld(width: number, height: number, seed: Seed): World {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError(`World size must be positive integers, got ${width}x${height}`);
  }
  return {
    width,
    height,
    seed,
    tick: 0,
    demand: { residential: 0, commercial: 0, industrial: 0 },
    funds: ECONOMY.startingFunds,
    taxRate: TAX.defaultRate,
    monthsInDebt: 0,
    lastBudget: EMPTY_BUDGET,
    mode: GameMode.Standard,
    options: { ...DEFAULT_CITY_OPTIONS },
    disasters: [],
    nextDisasterId: 1,
    scenario: null,
    ...createLayers(width * height),
  };
}

/** A deep copy of the disasters under way. */
export function cloneDisasters(disasters: readonly ActiveDisaster[]): ActiveDisaster[] {
  return disasters.map((d) => ({ ...d }));
}

export function inBounds(world: Pick<World, 'width' | 'height'>, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < world.width && y < world.height;
}

export function tileIndex(world: Pick<World, 'width'>, x: number, y: number): number {
  return y * world.width + x;
}

export function tilePos(world: Pick<World, 'width'>, index: number): TilePos {
  return { x: index % world.width, y: (index - (index % world.width)) / world.width };
}

/**
 * Neighbour offsets in auto-tile bit order: bit 0 = north (y - 1), bit 1 = east (x + 1),
 * bit 2 = south (y + 1), bit 3 = west (x - 1).
 */
export const NEIGHBOURS: readonly TilePos[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

/** Index of the Lot origin a tile belongs to, or -1 when no Building occupies it. */
export function lotOrigin(world: Pick<World, 'lot'>, index: number): number {
  return world.lot[index]! - 1;
}

/** Every tile index of the Lot whose origin is `origin`, row by row. */
export function lotTiles(
  world: Pick<World, 'width' | 'lotSize' | 'lotDepth'>,
  origin: number,
): number[] {
  const w = world.lotSize[origin]!;
  const h = world.lotDepth[origin]!;
  const tiles: number[] = [];
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++) tiles.push(origin + dy * world.width + dx);
  return tiles;
}

/** Tile count of the Lot whose origin is `origin`. */
export function lotArea(world: Pick<World, 'lotSize' | 'lotDepth'>, origin: number): number {
  return world.lotSize[origin]! * world.lotDepth[origin]!;
}

/** Deep copy, used by tests and the undo property test. */
export function cloneWorld(world: World): World {
  const layers = {} as Record<LayerName, Layer>;
  for (const name of LAYER_NAMES) layers[name] = world[name].slice();
  return {
    width: world.width,
    height: world.height,
    seed: world.seed,
    tick: world.tick,
    demand: { ...world.demand },
    funds: world.funds,
    taxRate: world.taxRate,
    monthsInDebt: world.monthsInDebt,
    lastBudget: world.lastBudget,
    mode: world.mode,
    options: { ...world.options },
    disasters: cloneDisasters(world.disasters),
    nextDisasterId: world.nextDisasterId,
    scenario: world.scenario ? { ...world.scenario } : null,
    ...(layers as unknown as WorldLayers),
  };
}

const PHASE_CODES = { warning: 0, impact: 1, recovery: 2 } as const;
const TYPE_CODES = { fire: 0, flood: 1, outage: 2, monster: 3 } as const;
const STATUS_CODES = { active: 0, won: 1, lost: 2 } as const;

/** Every scalar that is not a Layer or a Budget, as integers in a fixed order. */
function scalarValues(world: World): number[] {
  const values = [
    world.mode,
    world.options.disasters ? 1 : 0,
    world.options.monster ? 1 : 0,
    world.nextDisasterId,
    world.disasters.length,
  ];
  for (const d of world.disasters)
    values.push(d.id, TYPE_CODES[d.type], PHASE_CODES[d.phase], d.ticksLeft, d.x, d.y, d.tx, d.ty);
  const scenario = world.scenario;
  if (scenario) {
    values.push(1, STATUS_CODES[scenario.status], scenario.endedAtMonth);
    for (let i = 0; i < scenario.id.length; i++) values.push(scenario.id.charCodeAt(i));
  } else values.push(0);
  return values;
}

/** Every figure of a Budget in a fixed order (for hashing and comparing). */
export function budgetValues(budget: Budget): number[] {
  const { income, expenses } = budget;
  return [
    income.residential,
    income.commercial,
    income.industrial,
    expenses.services,
    expenses.leisure,
    expenses.transport,
    expenses.roads,
    expenses.utilities,
  ];
}

/** 32-bit FNV-1a hash of the full world state. Equal worlds always hash equally. */
export function hashWorld(world: World): number {
  let hash = 0x811c9dc5;
  const mix = (value: number): void => {
    hash ^= value & 0xff;
    hash = Math.imul(hash, 0x01000193);
  };
  const mixInt = (value: number): void => {
    mix(value);
    mix(value >>> 8);
    mix(value >>> 16);
    mix(value >>> 24);
  };
  mixInt(world.width);
  mixInt(world.height);
  mixInt(world.seed);
  mixInt(world.tick);
  mixInt(world.demand.residential);
  mixInt(world.demand.commercial);
  mixInt(world.demand.industrial);
  mixInt(world.funds);
  mixInt(world.taxRate);
  mixInt(world.monthsInDebt);
  for (const value of budgetValues(world.lastBudget)) mixInt(value);
  for (const value of scalarValues(world)) mixInt(value);
  for (const name of LAYER_NAMES) {
    const layer = world[name];
    for (let i = 0; i < layer.length; i++) mixInt(layer[i]!);
  }
  return hash >>> 0;
}

export function worldsEqual(a: World, b: World): boolean {
  if (
    a.width !== b.width ||
    a.height !== b.height ||
    a.seed !== b.seed ||
    a.tick !== b.tick ||
    a.funds !== b.funds ||
    a.taxRate !== b.taxRate ||
    a.monthsInDebt !== b.monthsInDebt ||
    budgetValues(a.lastBudget).join() !== budgetValues(b.lastBudget).join() ||
    scalarValues(a).join() !== scalarValues(b).join()
  ) {
    return false;
  }
  if (
    a.demand.residential !== b.demand.residential ||
    a.demand.commercial !== b.demand.commercial ||
    a.demand.industrial !== b.demand.industrial
  ) {
    return false;
  }
  return LAYER_NAMES.every((name) => {
    const la = a[name];
    const lb = b[name];
    if (la.length !== lb.length) return false;
    for (let i = 0; i < la.length; i++) if (la[i] !== lb[i]) return false;
    return true;
  });
}
