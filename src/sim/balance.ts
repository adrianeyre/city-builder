/**
 * Every tunable simulation constant lives here, so balance can be changed without touching logic
 * (PRD §5.3). Values are integers (ADR-0002).
 */

/** Map sizes the player can choose (tiles per side). */
export const MAP_SIZES = [64, 128, 256] as const;
export type MapSize = (typeof MAP_SIZES)[number];
export const DEFAULT_MAP_SIZE: MapSize = 128;

/** Time (PRD §5.2). One Tick is one in-game day. */
export const TICKS_PER_SECOND_AT_1X = 2;
/** A Month is a fixed number of Ticks. */
export const TICKS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;

/** Speed multipliers relative to 1x. Paused has multiplier 0. */
export const SPEED_MULTIPLIERS = {
  paused: 0,
  '1x': 1,
  '2x': 2,
  '4x': 4,
} as const;

/** Longest real-time gap (ms) the tick loop will catch up on, so a backgrounded tab does not burst. */
export const MAX_CATCH_UP_MS = 1000;

/** Terrain generation (PRD §4.1). Noise values are in [0, 255]. */
export const TERRAIN = {
  /** Lattice spacing (tiles) of the coarse and fine value-noise octaves. */
  coarseNoiseSpacing: 32,
  fineNoiseSpacing: 8,
  /** Weight (out of 4) given to the coarse octave; the fine octave gets the rest. */
  coarseWeight: 3,
  /** Noise below this becomes water. */
  waterThreshold: 78,
  /** Cellular-automaton smoothing passes that round off coastlines. */
  waterSmoothingPasses: 2,
  /** Forest density noise above this can hold trees. */
  forestThreshold: 140,
  /** Chance (out of 100) that a forest tile actually has a tree. */
  forestTreeChance: 70,
  /** Chance (out of 1000) of a lone tree on open grass. */
  loneTreeChancePerMille: 15,
  /** Trees are never placed directly on the shoreline closer than this (tiles). */
  shoreClearance: 1,
} as const;

/** Water, and the land along the shore, sit at this Elevation. */
export const FLAT_ELEVATION = 0;

/**
 * Stepped terrain (PRD §4.2: "simple stepped terrain elevation (hills, slopes for roads)"). Hill
 * noise lifts land in whole steps; the shore stays at water level, and neighbouring tiles never
 * differ by more than one step, so every hill can be climbed.
 */
export const ELEVATION = {
  /** Lattice spacing (tiles) of the hill noise. */
  noiseSpacing: 24,
  /** Hill noise at or above `base` lifts land one step, and one more for every `stepNoise`. */
  base: 128,
  stepNoise: 28,
  maxSteps: 3,
  /**
   * How high the rock face tool can raise a tile: it ignores the one-step slope, so a single tile
   * can stand several steps above its neighbours as a sheer rock face (ADR-0013).
   */
  maxRockSteps: 6,
  /** A Tunnel entrance needs a rock face at least this many steps high to be cut into. */
  tunnelFaceSteps: 2,
  /** Land within this many tiles of water stays at water level (beaches and riverbanks). */
  shoreFlat: 2,
  /** A road, rail or motorway may climb at most this many steps from one tile to the next. */
  maxNetworkStep: 1,
} as const;

/**
 * Buildings (PRD §5.2a). Growable Buildings occupy square Lots of 1x1, 2x2 or 3x3 tiles; every
 * per-tile figure below is multiplied by the Lot's tile count.
 */
export const BUILDINGS = {
  /** Residents per tile of a low-density residential Lot. */
  residentsPerTile: 10,
  /** Jobs per tile of a low-density commercial Lot. */
  commercialJobsPerTile: 6,
  /** Jobs per tile of a low-density industrial Lot. */
  industrialJobsPerTile: 8,
} as const;

/**
 * Power network (PRD §5.5). Units are abstract whole "power units" per Month. What each kind of
 * power plant supplies is data, in `src/data/utilities.ts`.
 */
export const POWER = {
  /** Consumption per tile of a growable Lot, by zone type. */
  residentialPerTile: 2,
  commercialPerTile: 3,
  industrialPerTile: 4,
} as const;

/**
 * Water network (PRD §5.5, ADR-0005). Pumps feed the Road network they touch. What each kind of
 * pump supplies is data, in `src/data/utilities.ts`.
 */
export const WATER = {
  /** Consumption per tile of a growable Lot, by zone type. */
  residentialPerTile: 3,
  commercialPerTile: 2,
  industrialPerTile: 3,
} as const;

/**
 * A tile has road access (and is reached by water carried along roads) when it is at most this
 * many steps from a road tile, walking over land.
 */
export const ROAD_ACCESS_RANGE = 3;

/**
 * Aggregate traffic (PRD §5.4, decisions 30 and 31), recomputed at every Month boundary. Capacities
 * per network live with the network data in `src/data/transport.ts`. Costs are per tile crossed
 * (or per change of network) in the shortest-path search, so they set which way trips go: rail
 * and motorways are faster than roads, but changing to them costs a little.
 */
export const TRAFFIC = {
  /** Percentage of a residential Building's residents who commute each Month. */
  tripsPercent: 50,
  roadStepCost: 4,
  motorwayStepCost: 1,
  railStepCost: 1,
  /** Joining or leaving a motorway at a Junction. */
  junctionCost: 2,
  /** Boarding or leaving a train at a Station (walking, waiting). */
  stationTransferCost: 10,
  /** Most a crowded Station can add to its transfer cost. */
  maxCrowdingPenalty: 40,
  /** Most a road tile loaded past its capacity can add to its step cost. */
  maxCongestionPenalty: 12,
  /** A Level crossing keeps this percentage of a road tile's capacity. */
  levelCrossingCapacityPercent: 50,
  /** Noise next to a motorway tile, and how far it spreads. */
  motorwayNoise: 10,
  motorwayNoiseRange: 2,
  /** Percentage of a residential Building's residents who go shopping each Month (PRD §5.4). */
  shoppingTripsPercent: 25,
  /**
   * Congestion (PRD §5.4 step 3): a road tile over capacity adds noise and air pollution around it.
   * At double capacity it adds these amounts, fading to nothing `congestionRange` tiles away.
   */
  congestionNoise: 20,
  congestionPollution: 15,
  congestionRange: 2,
  /**
   * Incremental assignment (decision 37, M5): trips are loaded in this many equal parts, and roads,
   * Stations and bus stops a part leaves over capacity cost more for the parts after it.
   */
  assignmentIncrements: 3,
  /** Boarding or leaving a bus at a stop (walking, waiting), and each road tile ridden by bus. */
  busBoardCost: 6,
  busStepCost: 3,
} as const;

/**
 * Demand (PRD §5.3). Demand per zone type is an integer in `[-max, max]`. Each target is an
 * external-market baseline plus a ratio term in the same units; the live value moves a fixed
 * percentage of the way towards its target every Tick, so it is smoothed over time.
 */
export const DEMAND = {
  max: 100,
  /** External-market baselines that keep an empty city from stalling. */
  residentialBaseline: 30,
  commercialBaseline: 10,
  industrialBaseline: 25,
  /** Percentage of residents who are workforce. */
  workforcePercent: 50,
  /** Commercial jobs the residents can support, per 100 residents. */
  shopJobsPer100Residents: 20,
  /** Scale of the ratio terms: a gap as large as the whole job market moves demand this much. */
  ratioScale: 150,
  /** Lower bound for ratio denominators, so a tiny city does not swing wildly. */
  minimumMarket: 40,
  /** Percentage of the gap to the target closed each Tick. */
  smoothingPercent: 8,
  /**
   * Residential Demand gained per point of residents' average happiness above `neutralHappiness`
   * (lost below it), in percent of a point (PRD §5.3: demand falls with bad happiness).
   */
  happinessPercent: 60,
  neutralHappiness: 50,
} as const;

/** Growth and decay on Lots (PRD §5.2a), evaluated at every Month boundary. */
export const GROWTH = {
  /** New Lots per zone type per Month at full positive Demand (fewer at lower Demand). */
  lotsPerMonthAtMaxDemand: 8,
  /** Chance (out of 100) that a candidate tries to grow as a 3x3 Lot, then as a 2x2 Lot. */
  lot3x3Chance: 15,
  lot2x2Chance: 35,
  /** Months of bad conditions (no road access, power or water) before a Building is removed. */
  decayMonths: 3,
  /** Below this Demand, a Building of that zone type may be abandoned... */
  abandonDemand: -50,
  /** ...with this chance (out of 1000) per point of Demand below the threshold, per Month. */
  abandonChancePerMillePerPoint: 2,
  /** Crime on a Building's origin tile above this may make it be abandoned (PRD §5.6: crime → decay)... */
  crimeAbandonThreshold: 30,
  /** ...with this chance (out of 1000) per point of crime above the threshold, per Month. */
  crimeAbandonChancePerMillePerPoint: 3,
  /** Homes do not grow on tiles with at least this much air pollution. */
  homesMaxPollution: 40,
} as const;

/** Economy (PRD §5.7). */
export const ECONOMY = {
  /** Funds a new city starts with. */
  startingFunds: 100_000,
} as const;

/**
 * Placement costs (PRD §4.1, M3). Network, Bridge, Junction, Service building, Leisure venue,
 * Station, Airport, power plant and water pump prices are data, next to their types in `src/data`;
 * these are the rest.
 * Undo refunds a Command's cost exactly (ADR-0004).
 */
export const COSTS = {
  /** Painting a Zone, per tile, by density. */
  zonePerTile: 5,
  highDensityZonePerTile: 10,
  powerLinePerTile: 5,
  /** Underground (ADR-0011): dearer than a power line, since they are dug in. */
  waterPipePerTile: 8,
  powerCablePerTile: 10,
  /** Bulldozing: per tile of a Building's Lot, and per tile of anything else (trees, networks, zones). */
  demolishBuildingPerTile: 10,
  clearPerTile: 1,
  /** Raising or lowering the land one Elevation step, per tile (earthworks). */
  terraformPerTile: 25,
  /** Tunnels (ADR-0013), per tile: bored through the rock, so dearer than the surface network. */
  roadTunnelPerTile: 60,
  railTunnelPerTile: 80,
  /** A Tunnel entrance cut into a rock face. */
  tunnelPortal: 500,
} as const;

/**
 * Monthly maintenance (PRD §5.7: "road and utility maintenance"). Rail, motorway and Bridge upkeep
 * are data in `src/data/transport.ts`, and power plant and water pump upkeep in
 * `src/data/utilities.ts`.
 */
export const MAINTENANCE = {
  roadPerTile: 1,
  powerLinePerTile: 1,
  waterPipePerTile: 1,
  powerCablePerTile: 1,
  /** Tunnels and Tunnel entrances (ADR-0013), counted under transport. */
  roadTunnelPerTile: 2,
  railTunnelPerTile: 2,
  tunnelPortal: 10,
} as const;

/**
 * Property tax (PRD §5.7: "property/zone tax scaled by building level, land value and tax rate").
 * Each tile of a growable Building is worth `valuePerTile` plus its land value, scaled by the
 * Building's density and level; the city takes `taxRate` percent of that every Month.
 */
export const TAX = {
  defaultRate: 9,
  minRate: 0,
  maxRate: 20,
  /** Rates above this lower Demand and happiness; rates below raise them. */
  neutralRate: 9,
  valuePerTile: 40,
  /** Demand lost per percentage point of tax above the neutral rate (gained below it). */
  demandPerPoint: 3,
  /** Happiness lost per percentage point of tax above the neutral rate (gained below it). */
  happinessPerPoint: 2,
} as const;

/** Bankruptcy (PRD §5.7, Standard mode): a warning stage before the city fails. */
export const BANKRUPTCY = {
  /** Month boundaries in a row with negative funds that the city survives; one more fails it. */
  graceMonths: 12,
} as const;

/**
 * High-density Zones (PRD §4.1). Every figure of a high-density Building (residents, jobs, tax) is
 * `figuresPercent` of the low-density one; it uses more power and water and adds more crime, fire
 * risk and pollution. High density only grows where land value reaches `minLandValue`.
 */
export const DENSITY = {
  figuresPercent: 300,
  utilityPercent: 250,
  pollutionPercent: 150,
  crimeBonus: 10,
  fireRiskBonus: 10,
  minLandValue: 60,
} as const;

/**
 * Building levels (PRD §4.1 Simulation: "zone growth, upgrade and decay"; §5.6 land value drives
 * building level). Indexed by level (1 small, 2 medium, 3 large); index 0 is unused.
 */
export const LEVELS = {
  /** Residents, jobs, utility use and tax of a Building at each level, in percent of level 1. */
  figuresPercent: [0, 100, 175, 250],
  /** Land value a Building's origin tile needs to upgrade from this level to the next. */
  upgradeLandValue: [0, 70, 100, 255],
  /** Below this land value, a Building at this level drops one level. */
  downgradeLandValue: [0, 0, 50, 75],
  /** Chance (out of 100) per Month that an eligible Building upgrades. */
  upgradeChance: 30,
  /** Most upgrades per zone type per Month. */
  upgradesPerMonth: 8,
} as const;

/**
 * Planned cities (PRD §4.4, M8, ADR-0015): the layout "Create City" lays out while founding. Lists
 * indexed by map size follow `MAP_SIZES` order (64, 128, 256).
 */
export const PLANNED = {
  /** Tiles left clear along every edge of the map. */
  margin: 2,
  /** Inside size of a block of the grid: tiles along x between road columns, and along y. */
  blockWidth: 6,
  blockDepth: 12,
  /**
   * Share (percent) of the reachable grass nearest the core that the blocks are chosen from. A
   * little over the 75% cover aimed at, since buildings and edges take some of it.
   */
  extentPercent: 100,
  /** A block is laid out only if it holds at least this much grass. */
  minBlockGrass: 6,
  /** A land mass beyond the largest one is used only if it has at least this much grass. */
  minIslandGrass: 120,
  /** Share (percent) of the blocks on the far side of the main rail line: the industry. */
  industryPercent: 30,
  /** Shares (percent) of the other plots: the commercial core, then high-density homes around it. */
  commercialPercent: 18,
  commercialHighPercent: 40,
  residentialHighPercent: 15,
  /** Tiles of rail per Station (there are always at least two). */
  railPerStation: 26,
  /** Stations stand at least this many tiles apart. */
  stationSpacing: 6,
  /** One Bus stop for every this many residential plots. */
  plotsPerBusStop: 4,
  /** Service buildings serve at most this share (percent) of their capacity, fully grown. */
  serviceLoadPercent: 100,
  /** Longest water pipe laid from a surface pump to the road. */
  maxPipe: 12,
  /** How many extras of each kind a city gets, by map size, plus a seeded extra of up to half. */
  parks: [6, 18, 48],
  leisure: [3, 8, 18],
  landmarks: [2, 5, 12],
  otherServices: [2, 5, 10],
  /** A city gets at most one of each kind of extra for every this many plots. */
  plotsPerExtra: 6,
  /** The largest footprint (tiles) an extra may have, by map size. */
  extraArea: [9, 24, 64],
  /**
   * A second rail line across the industry axis, on the homes' side of the core, and a second
   * branch beside the one through the core: with the main line they make a loop of track round
   * the core. Each stands this share (percent) of the core's distance from the main line away.
   */
  secondLinePercent: 100,
  /**
   * The motorway: a dual carriageway along the branch lines, with a road beside it on either side,
   * standing this share (percent) of the way from the core to the map's edge.
   */
  motorwayPercent: 45,
  /** Motorway lines tried, best first (see `layOutPlannedCity`). */
  motorwayTries: 3,
  /**
   * A layout with the motorway or the second rail lines is laid out only if it keeps every zone
   * kind and this share (percent) of the zoned land of the plain city without them.
   */
  richerKeepsPercent: 85,
  /** One road crossing the motorway in every this many carries a flyover over it. */
  roadsPerFlyover: 3,
  /** Junctions joining the roads beside the motorway to it, by map size. */
  junctions: [2, 3, 5],
  /** Junctions stand at least this many tiles apart. */
  junctionSpacing: 12,
  /**
   * Tunnels: hills of rock raised over a stretch of line, with a Tunnel entrance at either end.
   * By map size, how many carry a rail line and the road beside it, and how many a road alone.
   */
  railTunnels: [1, 2, 3],
  roadTunnels: [1, 1, 2],
  /** A city gets at most one tunnel for every this many blocks. */
  blocksPerTunnel: 10,
  /** Tiles of line a tunnel's hill covers: at least, and at most. */
  tunnelMin: 3,
  tunnelMax: 6,
  /** Steps a tunnel's hill stands above the highest ground beside it (at least the face's 2). */
  tunnelHillSteps: 3,
  /** Tunnel hills stand at least this many tiles apart. */
  tunnelSpacing: 14,
  /** Months of upkeep a Standard Planned city's funds cover with no tax income (decision 53). */
  fundedMonths: 24,
} as const;

/** Autosave (PRD §4.1 UI): the city is saved to its autosave slot every this many Months. */
export const AUTOSAVE = {
  everyMonths: 3,
} as const;

/** Notifications (PRD §7 Feedback): when the city tells the player about a problem. */
export const NOTIFICATIONS = {
  /** Warn about low funds when they cover fewer Months of net loss than this. */
  lowFundsMonths: 3,
  /** Road tiles over capacity before congestion is worth a notification. */
  congestedTiles: 5,
} as const;

/**
 * Service buildings (PRD §4.2, §5.6). Their types (footprint, range, capacity, cost, upkeep) are
 * data, in `src/data/services.ts`; these are the effects of their Coverage on the Layers.
 */
export const SERVICES = {
  /** Fire risk removed at full fire Coverage, as a percentage of the tile's base risk. */
  fireRiskReductionPercent: 80,
  /** Crime removed at full police Coverage, as a percentage of the tile's base crime. */
  crimeReductionPercent: 80,
  /** Happiness added at full health Coverage. */
  healthHappiness: 20,
  /** Share of air pollution's happiness cost that full health Coverage offsets, in percent. */
  healthPollutionOffsetPercent: 60,
  /** Land value added at full education Coverage. */
  educationLandValue: 40,
} as const;

/**
 * Layers (PRD §5.6), recomputed at every Month boundary. Values are on a 0 to 100 scale, except
 * land value and traffic (0 to 255). Sources fade linearly with distance (Chebyshev, in tiles).
 */
export const LAYERS = {
  /** Base fire risk on a Building's tiles, by kind; bigger Lots add `fireRiskPerLotStep` each step. */
  fireRiskResidential: 25,
  fireRiskCommercial: 35,
  fireRiskIndustrial: 60,
  fireRiskOther: 15,
  fireRiskPerLotStep: 5,
  /** Base crime on a Building's tiles, by kind; bigger Lots add `crimePerLotStep` each step. */
  crimeResidential: 30,
  crimeCommercial: 40,
  crimeIndustrial: 25,
  crimePerLotStep: 5,
  /**
   * Air pollution from each industrial tile, and how far it spreads (power plants' pollution is
   * data, in `src/data/utilities.ts`).
   */
  industryPollution: 12,
  industryPollutionRange: 4,
  /** Noise from each industrial tile, and how far it spreads. */
  industryNoise: 8,
  industryNoiseRange: 2,
  /** Land value of open land, plus a bonus within `waterViewRange` tiles of water. */
  landValueBase: 40,
  waterViewBonus: 15,
  waterViewRange: 3,
  /** Land value lost per point of pollution, crime and noise, in percent of a point. */
  landValuePollutionPercent: 50,
  landValueCrimePercent: 25,
  landValueNoisePercent: 25,
  /** Happiness of a tile with nothing good or bad nearby. */
  happinessBase: 55,
  /** Happiness lost per point of pollution, crime and noise, in percent of a point. */
  happinessPollutionPercent: 50,
  happinessCrimePercent: 25,
  happinessNoisePercent: 25,
} as const;
