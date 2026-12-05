/**
 * Planned cities (PRD §4.4, M8, decision 53, ADR-0015; glossary: Planned city).
 *
 * "Create City" lays a whole working city out on the freshly generated map while it is founded,
 * writing straight into the World: no Commands, so nothing is charged, nothing enters the Undo
 * history and population unlocks are ignored. It reuses the placement rules Commands check
 * (`placementProblem`), and enforces the rest itself: level ground for Buildings, one-step
 * slopes for networks, Bridge spans and road access.
 *
 * The layout, in order:
 *
 * 1. The land masses: the largest, plus any big enough within a road Bridge's span of it. Their
 *    grass, inside a margin at the map edge, is the grass the city can reach.
 * 2. A core point (near the middle of that grass, moved by the Seed) and an industry side (one of
 *    the four directions, from the Seed). The main rail line runs across the city on that side,
 *    with industry beyond it, and a second line runs across the homes' side; a branch runs through
 *    the core, and a second branch beside it, so the four lines make a loop of track round the core.
 * 3. The motorway: a dual carriageway right across the map along the branch lines, part way out
 *    from the core, on the line with the least water. Its ground is cut level, the hills either
 *    side sloping down to it a step at a time.
 * 4. A grid of blocks (`PLANNED.blockWidth` by `blockDepth` inside) whose lines are roads, with the
 *    rail lanes running beside a road and the motorway between two. Blocks are chosen around the
 *    core to cover about 75% of the reachable grass.
 * 5. Roads round the chosen blocks, on land; the motorway, bridging short gaps, with flyovers
 *    carrying some of the roads over it; rail along the lanes, bridging short gaps and the
 *    motorway; then road Bridges, shortest first, wherever they join two separate pieces of road.
 *    Pieces that still cannot be reached are taken away, so there is one Road network and one Rail
 *    network. Junctions join the roads beside the motorway to it.
 * 6. Tunnels: on the outskirts, hills of rock are raised over a few stretches of rail lane (with
 *    the road beside it) and of road, the line running through them in a tunnel between two Tunnel
 *    entrances, with a water pipe beside the road tunnel so the road's water carries on through.
 * 7. Stations on the rail beside a road, districts by plot (half a block), and Zones on every plot
 *    tile with road access.
 * 8. A seeded selection of extras (parks, Leisure venues, landmarks, other services), Bus stops,
 *    then fire, police, health and education buildings so that every zoned tile is in Coverage and
 *    no building is over capacity once the city is fully grown.
 * 9. Power plants (with the industry) and water pumps (surface pumps beside water, ground pumps
 *    elsewhere) for the layout fully grown, and underground power cables so that every zoned tile
 *    has power Coverage, all joined into one Power network.
 *
 * Everything comes from the Seed through its own random stream, in a fixed order, with integer
 * maths only (ADR-0002), so the same Seed always founds the same city.
 */
import { ATTRACTION_IDS, LEISURE_IDS, type LeisureId } from '../data/leisure';
import { PARK_IDS, PARK_TYPES, type ParkId } from '../data/parks';
import { SERVICE_IDS, type ServiceCategory, type ServiceId, SERVICE_TYPES } from '../data/services';
import { BRIDGE_TYPES, bridgeIdsFor, type BridgeId, type NetworkId } from '../data/transport';
import {
  POWER_PLANT_TYPES,
  WATER_PUMP_TYPES,
  type PowerPlantId,
  type WaterPumpId,
} from '../data/utilities';
import { ELEVATION, MAP_SIZES, PLANNED, ROAD_ACCESS_RANGE } from './balance';
import { placementProblem } from './commands';
import { bridgeCode, junctionProblem } from './networks';
import {
  footprintOf,
  PLACEABLE_KINDS,
  SERVICE_CATEGORIES,
  serviceTypeOf,
  type PlaceableName,
} from './placeables';
import { createRng, deriveSeed, type Rng } from './rng';
import { powerUse, residents, waterUse } from './systems/buildings';
import { forEachInRange, LOAD_SCALE } from './systems/services';
import { roadDistances } from './systems/utilities';
import { rockFaceDirection } from './tunnels';
import {
  BuildingKind,
  cloneWorld,
  Density,
  LAYER_NAMES,
  lotTiles,
  MAX_LEVEL,
  NEIGHBOURS,
  Terrain,
  Zone,
  type TilePos,
  type World,
  type ZoneType,
} from './world';

/** Salt of the layout's random stream (`deriveSeed`), so it never shares draws with the terrain. */
const PLANNED_SALT = 0x706c616e;

/** A population every unlock is below: the layout ignores unlocks (ADR-0015). */
const UNLOCKED = Number.MAX_SAFE_INTEGER;

/** The districts of a Planned city, each one Zone at one density. */
export const District = {
  CommercialHigh: 0,
  CommercialLow: 1,
  ResidentialHigh: 2,
  ResidentialLow: 3,
  IndustrialHigh: 4,
  IndustrialLow: 5,
} as const;
export type District = (typeof District)[keyof typeof District];

const DISTRICT_ZONES: readonly (readonly [ZoneType, Density])[] = [
  [Zone.Commercial, Density.High],
  [Zone.Commercial, Density.Low],
  [Zone.Residential, Density.High],
  [Zone.Residential, Density.Low],
  [Zone.Industrial, Density.High],
  [Zone.Industrial, Density.Low],
];

/**
 * The core services for each category: the standard building, a bigger one where the city will be
 * dense, and small ones to fill a gap where nothing bigger fits.
 */
const CORE_SERVICES: Readonly<
  Record<ServiceCategory, { std: ServiceId; big: ServiceId; small: readonly ServiceId[] }>
> = {
  fire: { std: 'fireStation', big: 'fireHeadquarters', small: ['firePost', 'fireWatchtower'] },
  police: { std: 'policeStation', big: 'policeHeadquarters', small: ['policeBox'] },
  health: { std: 'ambulanceStation', big: 'hospital', small: ['clinic', 'pharmacy'] },
  education: { std: 'school', big: 'university', small: ['library', 'nursery'] },
};

/**
 * Power plants that give the most power for their ground: big ones while the need is large (the
 * nuclear station only fits beside water), a seeded choice of middle ones, then coal, and single
 * wind turbines for a map with no room for anything bigger.
 */
const BIG_PLANTS: readonly PowerPlantId[] = ['fusionReactor', 'nuclearPowerStation'];
const MIDDLE_PLANTS: readonly PowerPlantId[] = ['gasPowerStation', 'geothermalPowerStation'];
const SMALL_PLANTS: readonly PowerPlantId[] = ['powerPlant', 'windTurbine'];

/** Surface pumps, biggest first, and the ground pump used where no surface pump fits. */
const SURFACE_PUMPS: readonly WaterPumpId[] = ['treatmentWorks', 'pumpingStation', 'waterPump'];
const GROUND_PUMP: WaterPumpId = 'waterTower';

/** What a layout produced, for tests: its districts, its core and the grass it could reach. */
export interface PlannedLayout {
  /** District of each tile of a laid-out plot (-1 elsewhere). */
  readonly district: Int8Array;
  /** The core point the districts are arranged around. */
  readonly core: TilePos;
  /**
   * Grass the city could reach, before anything was built: what the 75% is measured against. The
   * motorway and the tunnels' hills take theirs away.
   */
  readonly reachableGrass: Uint8Array;
  /** 1 where the layout changed the ground's height: the motorway's cutting and the tunnels' hills. */
  readonly reshaped: Uint8Array;
}

interface Interval {
  readonly lo: number;
  readonly hi: number;
}

/** A rail lane of the grid and the road line beside it. */
interface Lane {
  readonly rail: number;
  readonly road: number;
}

/** One axis of the grid: what runs along each line (0 none, 1 road, 2 rail, 3 motorway). */
interface AxisGrid {
  readonly kind: Uint8Array;
  /** The first rail lane: the main line, or the branch through the core. */
  readonly rail: number;
  /** The road line beside the first rail lane. */
  readonly railRoad: number;
  /** Every rail lane, the first one first. */
  readonly lanes: readonly Lane[];
  readonly intervals: readonly Interval[];
}

/** A stretch of line a tunnel could run under, with the hill raised over it. */
interface TunnelSite {
  /** True when the lines are columns (constant x), running along y. */
  readonly columns: boolean;
  /** The lines that go underground (rail and the road beside it, or a road alone). */
  readonly lines: readonly number[];
  /** First and last line the hill covers, across. */
  readonly from: number;
  readonly to: number;
  /** First tile of the hill along the lines, and its length. */
  readonly start: number;
  readonly length: number;
  readonly rail: boolean;
  /** Squared distance of its middle from the core. */
  readonly distance: number;
}

/** A Service building the layout has placed: its footprint and type. */
interface PlacedService {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly id: ServiceId;
}

interface Plot {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  district: number;
}

interface Block {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly plots: Plot[];
}

const ROAD_LINE = 1;
const RAIL_LINE = 2;
const MOTORWAY_LINE = 3;

/** Bridge types of a network, shortest span first. */
function bridgesBySpan(network: NetworkId): BridgeId[] {
  return bridgeIdsFor(network).sort((a, b) => BRIDGE_TYPES[a].maxSpan - BRIDGE_TYPES[b].maxSpan);
}
const ROAD_BRIDGES = bridgesBySpan('road');
const RAIL_BRIDGES = bridgesBySpan('rail');
const MOTORWAY_BRIDGES = bridgesBySpan('motorway');
const MAX_ROAD_SPAN = BRIDGE_TYPES[ROAD_BRIDGES[ROAD_BRIDGES.length - 1]!].maxSpan;
const MAX_RAIL_SPAN = BRIDGE_TYPES[RAIL_BRIDGES[RAIL_BRIDGES.length - 1]!].maxSpan;
const MAX_MOTORWAY_SPAN = BRIDGE_TYPES[MOTORWAY_BRIDGES[MOTORWAY_BRIDGES.length - 1]!].maxSpan;

/** The cheapest Bridge type that spans `span` tiles (the list is shortest first). */
function bridgeFor(types: readonly BridgeId[], span: number): BridgeId {
  return types.find((id) => BRIDGE_TYPES[id].maxSpan >= span) ?? types[types.length - 1]!;
}

/** Offsets within `MAX_SEARCH` tiles, nearest first (ties by row, then column). */
const MAX_SEARCH = 40;
const OFFSETS: readonly (readonly [number, number, number])[] = (() => {
  const out: [number, number, number][] = [];
  for (let dy = -MAX_SEARCH; dy <= MAX_SEARCH; dy++)
    for (let dx = -MAX_SEARCH; dx <= MAX_SEARCH; dx++) {
      const d2 = dx * dx + dy * dy;
      if (d2 <= MAX_SEARCH * MAX_SEARCH) out.push([dx, dy, d2]);
    }
  return out.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
})();

/** Fisher-Yates shuffle with the layout's stream. */
function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}

/** Residents on a zoned tile once fully grown (every Building at its highest level). */
export function fullResidents(zone: number, density: number): number {
  return zone === Zone.Residential
    ? residents(BuildingKind.Residential, 1, { density, level: MAX_LEVEL })
    : 0;
}

/**
 * Power and water a zoned tile uses once fully grown, in hundredths: a 10x10 Lot's use is exactly
 * a hundred times the most any Lot uses per tile, so the sum never falls short.
 */
export function fullUse(zone: number, density: number): { power: number; water: number } {
  const scale = { density, level: MAX_LEVEL };
  return { power: powerUse(zone, 10, scale), water: waterUse(zone, 10, scale) };
}

/** Zoned tiles of a laid-out city, and how many of the six zone kinds it has. */
function zoning(world: World): { tiles: number; kinds: number } {
  let tiles = 0;
  const kinds = new Set<number>();
  for (let i = 0; i < world.zone.length; i++) {
    if (world.zone[i] === Zone.None) continue;
    tiles++;
    kinds.add(world.zone[i]! * 2 + world.density[i]!);
  }
  return { tiles, kinds: kinds.size };
}

/** What a layout may add to the plain city of the main line and the branch. */
interface PlanOptions {
  /** Which of the motorway's lines to lay, best first; null for no motorway. */
  readonly motorwayRank: number | null;
  /** The second line across and the second branch. */
  readonly secondLines: boolean;
}

/**
 * Lays a Planned city out on a freshly generated World (ADR-0015).
 *
 * The motorway and the second rail lines take land, and the motorway can cut a city off from land
 * it would otherwise reach (an island joined by a Bridge where the motorway now runs). So a plain
 * city (no motorway, one line across and one branch) is laid out first, on a copy of the map, and
 * then richer ones in turn: the motorway on each of its best few lines with the second rail lines,
 * then without them, then the second lines alone. The first that keeps every zone kind of the plain
 * city and nearly all its zoned land is the one laid out; on an awkward map, the plain city.
 */
export function layOutPlannedCity(world: World): PlannedLayout {
  const attempt = (options: PlanOptions): { world: World; layout: PlannedLayout; ok: boolean } => {
    const copy = cloneWorld(world);
    const planner = new Planner(copy, options);
    const layout = planner.run();
    return { world: copy, layout, ok: planner.laidAll() };
  };
  const plain = attempt({ motorwayRank: null, secondLines: false });
  const enough = zoning(plain.world);
  const tries: PlanOptions[] = [];
  for (const secondLines of [true, false])
    for (let rank = 0; rank < PLANNED.motorwayTries; rank++)
      tries.push({ motorwayRank: rank, secondLines });
  tries.push({ motorwayRank: null, secondLines: true });
  let chosen = plain;
  for (const options of tries) {
    const tried = attempt(options);
    if (!tried.ok) continue;
    const got = zoning(tried.world);
    if (got.kinds >= enough.kinds && got.tiles * 100 >= enough.tiles * PLANNED.richerKeepsPercent) {
      chosen = tried;
      break;
    }
  }
  for (const name of LAYER_NAMES) world[name].set(chosen.world[name]);
  return chosen.layout;
}

class Planner {
  private readonly world: World;
  private readonly w: number;
  private readonly h: number;
  private readonly n: number;
  private readonly rng: Rng;
  private readonly lo: number;
  private readonly hiX: number;
  private readonly hiY: number;
  /** 1 on land the city may use: inside the margin, on a land mass it can reach. */
  private readonly usable: Uint8Array;
  private readonly grass: Uint8Array;
  /** 1 where trees stood before the layout: they grow back where a network is taken away. */
  private readonly trees: Uint8Array;
  private grassCount = 0;
  private core: TilePos = { x: 0, y: 0 };
  /** The industry side: along x or y, towards higher (+1) or lower (-1) coordinates. */
  private industryAlongX = true;
  private industrySign = 1;
  private gridX!: AxisGrid;
  private gridY!: AxisGrid;
  private blocks: Block[] = [];
  private readonly district: Int8Array;
  /** Block index of each tile inside a chosen block (-1 elsewhere). */
  private readonly blockOf: Int32Array;
  /** Fully-grown residents on each tile, kept up to date as Buildings replace Zones. */
  private readonly people: Int32Array;
  /** Where `spotAnywhere` carries on scanning, by placeable. */
  private readonly cursor = new Map<PlaceableName, number>();
  /** The grass the city can reach (the layout's `reachableGrass`). */
  private reachable: Uint8Array;
  /** 1 where the layout changed the ground's height. */
  private readonly reshaped: Uint8Array;
  private readonly options: PlanOptions;
  /** False when something the options asked for could not be laid. */
  private complete = true;
  /** The motorway's first line (it is two wide), across the industry axis; -1 for none. */
  private motorway = -1;

  /**
   * `motorwayRank`: which of the motorway's lines to lay, best first (null for no motorway).
   */
  constructor(world: World, options: PlanOptions) {
    this.world = world;
    this.options = options;
    this.w = world.width;
    this.h = world.height;
    this.n = world.width * world.height;
    this.rng = createRng(deriveSeed(world.seed, PLANNED_SALT));
    this.lo = PLANNED.margin;
    this.hiX = world.width - 1 - PLANNED.margin;
    this.hiY = world.height - 1 - PLANNED.margin;
    this.usable = new Uint8Array(this.n);
    this.grass = new Uint8Array(this.n);
    this.trees = new Uint8Array(this.n);
    for (let i = 0; i < this.n; i++) if (world.terrain[i] === Terrain.Trees) this.trees[i] = 1;
    this.district = new Int8Array(this.n).fill(-1);
    this.blockOf = new Int32Array(this.n).fill(-1);
    this.people = new Int32Array(this.n);
    this.reachable = new Uint8Array(this.n);
    this.reshaped = new Uint8Array(this.n);
  }

  run(): PlannedLayout {
    this.reachable = this.findLand();
    if (this.grassCount > 0) {
      this.chooseCore();
      this.planMotorway();
      this.buildGrid();
      this.layRoads();
      this.layMotorway();
      this.crossMotorway();
      this.layRail();
      this.joinRoads();
      this.keepServedRail();
      this.placeJunctions();
      this.cutTunnels();
      this.placeStations();
      this.assignDistricts();
      this.paintZones();
      this.placeExtras();
      this.placeBusStops();
      this.placeServices();
      this.placePower();
      this.placeWater();
      this.layCables();
    }
    return {
      district: this.district,
      core: this.core,
      reachableGrass: this.reachable,
      reshaped: this.reshaped,
    };
  }

  /** True when everything the options asked for was laid (the motorway, the second lines). */
  laidAll(): boolean {
    return this.complete;
  }

  private inside(x: number, y: number): boolean {
    return x >= this.lo && y >= this.lo && x <= this.hiX && y <= this.hiY;
  }

  private at(x: number, y: number): number {
    return y * this.w + x;
  }

  // ---------------------------------------------------------------------------------------------
  // 1. Land

  /** Labels the land masses and marks the usable land and the reachable grass. */
  private findLand(): Uint8Array {
    const { world, n, w } = this;
    const comp = new Int32Array(n).fill(-1);
    const queue = new Int32Array(n);
    const grassOf: number[] = [];
    for (let start = 0; start < n; start++) {
      if (comp[start] !== -1 || world.terrain[start] === Terrain.Water) continue;
      const id = grassOf.length;
      let count = 0;
      let head = 0;
      let tail = 0;
      comp[start] = id;
      queue[tail++] = start;
      while (head < tail) {
        const i = queue[head++]!;
        const x = i % w;
        const y = (i - x) / w;
        if (world.terrain[i] === Terrain.Grass && this.inside(x, y)) count++;
        for (const d of NEIGHBOURS) {
          const nx = x + d.x;
          const ny = y + d.y;
          if (nx < 0 || ny < 0 || nx >= w || ny >= this.h) continue;
          const j = ny * w + nx;
          if (comp[j] === -1 && world.terrain[j] !== Terrain.Water) {
            comp[j] = id;
            queue[tail++] = j;
          }
        }
      }
      grassOf.push(count);
    }
    if (grassOf.length === 0) return new Uint8Array(n);
    let main = 0;
    grassOf.forEach((count, id) => {
      if (count > grassOf[main]!) main = id;
    });
    // Other land masses join when a road Bridge could reach them from one already joined.
    const reached = grassOf.map((_, id) => id === main);
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < n; i++) {
        const c = comp[i]!;
        if (c < 0 || reached[c] || grassOf[c]! < PLANNED.minIslandGrass) continue;
        const x = i % w;
        const y = (i - x) / w;
        if (!this.inside(x, y)) continue;
        for (const d of NEIGHBOURS) {
          let k = 1;
          while (k <= MAX_ROAD_SPAN + 1) {
            const nx = x + d.x * k;
            const ny = y + d.y * k;
            if (!this.inside(nx, ny)) break;
            const j = this.at(nx, ny);
            if (world.terrain[j] !== Terrain.Water) {
              if (k > 1 && reached[comp[j]!]) {
                reached[c] = true;
                changed = true;
              }
              break;
            }
            k++;
          }
          if (reached[c]) break;
        }
      }
    }
    const reachable = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const c = comp[i]!;
      const x = i % w;
      const y = (i - x) / w;
      if (c < 0 || !reached[c] || !this.inside(x, y)) continue;
      this.usable[i] = 1;
      if (world.terrain[i] === Terrain.Grass) {
        this.grass[i] = 1;
        reachable[i] = 1;
        this.grassCount++;
      }
    }
    return reachable;
  }

  // ---------------------------------------------------------------------------------------------
  // 2. Core and industry side

  private chooseCore(): void {
    const { n, w, rng } = this;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < n; i++)
      if (this.grass[i]) {
        const x = i % w;
        xs.push(x);
        ys.push((i - x) / w);
      }
    xs.sort((a, b) => a - b);
    ys.sort((a, b) => a - b);
    const jitter = Math.max(1, Math.floor(w / 16));
    const tx = xs[xs.length >> 1]! + rng.nextRange(-jitter, jitter);
    const ty = ys[ys.length >> 1]! + rng.nextRange(-jitter, jitter);
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      if (!this.grass[i]) continue;
      const x = i % w;
      const dx = x - tx;
      const dy = (i - x) / w - ty;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    this.core = { x: best % w, y: (best - (best % w)) / w };
    const dir = rng.nextInt(4);
    this.industryAlongX = dir % 2 === 1;
    this.industrySign = dir === 1 || dir === 2 ? 1 : -1;
  }

  /** True when a gap of water or motorway is on tile `i` (a Bridge can cross it). */
  private isGap(i: number): boolean {
    return this.world.terrain[i] === Terrain.Water || this.world.motorway[i] === 1;
  }

  // ---------------------------------------------------------------------------------------------
  // 3. Motorway

  /** Tile `k` along the motorway's `row` (0 or 1): it runs along the industry axis. */
  private motorwayTile(k: number, row: number): number {
    return this.industryAlongX ? this.at(k, this.motorway + row) : this.at(this.motorway + row, k);
  }

  /**
   * Chooses the motorway's line: across the branch axis, `PLANNED.motorwayPercent` of the way from
   * the core to the edge (on a seeded side, the other when it does not fit), clear of the branch
   * through the core, crossing as little water as it can. Then cuts its ground level and keeps the
   * city's blocks off it.
   */
  private planMotorway(): void {
    const { world, rng } = this;
    const alongX = this.industryAlongX;
    const hiB = alongX ? this.hiY : this.hiX;
    const hiA = alongX ? this.hiX : this.hiY;
    const coreB = alongX ? this.core.y : this.core.x;
    const q = Math.min(hiB - 1, Math.max(this.lo + 1, coreB));
    const preferred = rng.nextInt(2) === 0 ? -1 : 1;
    const target = (sign: number): number => {
      const room = sign > 0 ? hiB - coreB : coreB - this.lo;
      return coreB + sign * Math.floor((room * PLANNED.motorwayPercent) / 100);
    };
    const rank = this.options.motorwayRank;
    if (rank === null) return;
    const tileAt = (k: number, m: number): number => (alongX ? this.at(k, m) : this.at(m, k));
    const scored: { m: number; score: number }[] = [];
    // Its roads (m - 1 and m + 2) stay inside the margin and clear of the branch's lane (q ± 1).
    for (let m = this.lo + 2; m <= hiB - 3; m++) {
      if (m + 2 > q - 4 && m - 1 < q + 4) continue;
      let water = 0;
      let unbridged = 0;
      let run = 0;
      let city = 0;
      for (let k = this.lo; k <= hiA + 1; k++) {
        if (k <= hiA) city += this.grass[tileAt(k, m)]! + this.grass[tileAt(k, m + 1)]!;
        const wet =
          k <= hiA &&
          (world.terrain[tileAt(k, m)] === Terrain.Water ||
            world.terrain[tileAt(k, m + 1)] === Terrain.Water);
        if (wet) {
          water++;
          run++;
          continue;
        }
        if (run > 0 && (run > MAX_MOTORWAY_SPAN || k > hiA || k - run === this.lo)) unbridged++;
        run = 0;
      }
      const sign = m < coreB ? -1 : 1;
      // It must cross the city's own land, not just any land.
      const score =
        (city < 2 * PLANNED.minBlockGrass ? 1_000_000 : 0) +
        unbridged * 100_000 +
        water * 100 +
        Math.abs(m - target(sign)) * 4 +
        (sign === preferred ? 0 : 40);
      scored.push({ m, score });
    }
    // The best line, then the best at least a block's depth from those already ranked, and so on;
    // none that misses the city.
    scored.sort((a, b) => a.score - b.score || a.m - b.m);
    const ranked: number[] = [];
    for (const { m, score } of scored) {
      if (score >= 1_000_000) break;
      if (ranked.some((r) => Math.abs(r - m) < PLANNED.blockDepth)) continue;
      ranked.push(m);
    }
    const best = ranked[rank];
    if (best === undefined) {
      this.complete = false;
      return;
    }
    this.motorway = best;
    const len = alongX ? this.w : this.h;
    // Its ground, cut level at its lowest land; the land beside slopes down to it a step a tile.
    let level = Infinity;
    for (let k = 0; k < len; k++)
      for (let row = 0; row < 2; row++) {
        const i = this.motorwayTile(k, row);
        if (world.terrain[i] !== Terrain.Water) level = Math.min(level, world.elevation[i]!);
      }
    if (level === Infinity) return;
    const queue: number[] = [];
    for (let k = 0; k < len; k++)
      for (let row = 0; row < 2; row++) {
        const i = this.motorwayTile(k, row);
        if (world.terrain[i] === Terrain.Water) continue;
        if (world.elevation[i] !== level) {
          world.elevation[i] = level;
          this.reshaped[i] = 1;
        }
        queue.push(i);
      }
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!;
      const x = i % this.w;
      const y = (i - x) / this.w;
      for (const d of NEIGHBOURS) {
        const nx = x + d.x;
        const ny = y + d.y;
        if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        const j = this.at(nx, ny);
        if (world.terrain[j] === Terrain.Water) continue;
        if (world.elevation[j]! > world.elevation[i]! + ELEVATION.maxNetworkStep) {
          world.elevation[j] = world.elevation[i]! + ELEVATION.maxNetworkStep;
          this.reshaped[j] = 1;
          queue.push(j);
        }
      }
    }
    // No block, building or Zone goes on it.
    for (let k = 0; k < len; k++)
      for (let row = 0; row < 2; row++) {
        const i = this.motorwayTile(k, row);
        this.usable[i] = 0;
        if (this.grass[i]) {
          this.grass[i] = 0;
          this.reachable[i] = 0;
          this.grassCount--;
        }
      }
  }

  // ---------------------------------------------------------------------------------------------
  // 4. Grid and blocks

  private buildGrid(): void {
    const { n, w, rng, core } = this;
    // The grass the blocks are chosen from: the share of the reachable grass nearest the core.
    const order: number[] = [];
    const dist = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      if (!this.grass[i]) continue;
      const x = i % w;
      const dx = x - core.x;
      const dy = (i - x) / w - core.y;
      dist[i] = dx * dx + dy * dy;
      order.push(i);
    }
    order.sort((a, b) => dist[a]! - dist[b]! || a - b);
    const take = Math.max(1, Math.floor((order.length * PLANNED.extentPercent) / 100));
    const near = new Uint8Array(n);
    const along: number[] = [];
    for (let k = 0; k < take; k++) {
      const i = order[k]!;
      near[i] = 1;
      const x = i % w;
      along.push(this.industryAlongX ? x : (i - x) / w);
    }
    // The main rail line: across the industry axis, with `industryPercent` of that grass beyond it.
    along.sort((a, b) => a - b);
    const s = this.industrySign;
    const cut = Math.floor((along.length * PLANNED.industryPercent) / 100);
    const pick = s > 0 ? along[along.length - 1 - cut]! : along[cut]!;
    const hiA = this.industryAlongX ? this.hiX : this.hiY;
    const hiB = this.industryAlongX ? this.hiY : this.hiX;
    const p = Math.min(hiA - 1, Math.max(this.lo + 1, pick));
    // The branch line: along the industry axis, through the core.
    const q = Math.min(hiB - 1, Math.max(this.lo + 1, this.industryAlongX ? core.y : core.x));
    const branchRoadSide = rng.nextInt(2) === 0 ? -1 : 1;
    const insideA = this.industryAlongX ? PLANNED.blockWidth : PLANNED.blockDepth;
    const insideB = this.industryAlongX ? PLANNED.blockDepth : PLANNED.blockWidth;
    // The second line across: as far on the homes' side of the core as the main line is beyond it
    // (or, where that does not fit, nearer in, or out beyond the industry), at least a block from
    // the main line.
    const coreA = this.industryAlongX ? core.x : core.y;
    const coreB = this.industryAlongX ? core.y : core.x;
    const gapA = Math.max(
      insideA + 3,
      Math.floor((Math.abs(p - coreA) * PLANNED.secondLinePercent) / 100),
    );
    const mainLanes = [{ rail: p, side: -s }];
    const p2 = [coreA - s * gapA, p - s * (insideA + 3), p + s * gapA, p + s * (insideA + 3)].find(
      (v) => v - 1 >= this.lo + 1 && v + 1 <= hiA - 1 && Math.abs(v - p) >= insideA + 3,
    );
    if (this.options.secondLines) {
      if (p2 === undefined) this.complete = false;
      else mainLanes.push({ rail: p2, side: p2 < p ? 1 : -1 });
    }
    // The second branch: on the far side of the core from the motorway (or, where that does not
    // fit, on its side, clear of it), at least a block from the first.
    const branchLanes = [{ rail: q, side: branchRoadSide }];
    const m = this.motorway;
    const away = m < 0 ? (rng.nextInt(2) === 0 ? -1 : 1) : m < coreB ? 1 : -1;
    const gapB = Math.max(insideB + 3, gapA);
    const clearOfMotorway = (v: number): boolean => m < 0 || v + 1 < m - 3 || v - 1 > m + 4;
    const q2 = [
      q + away * gapB,
      q + away * (insideB + 3),
      q - away * gapB,
      q - away * (insideB + 3),
    ].find((v) => v - 1 >= this.lo + 1 && v + 1 <= hiB - 1 && clearOfMotorway(v));
    if (this.options.secondLines) {
      if (q2 === undefined) this.complete = false;
      else branchLanes.push({ rail: q2, side: q2 < q ? 1 : -1 });
    }
    const main = this.axisGrid(hiA, insideA, mainLanes, -1);
    const branch = this.axisGrid(hiB, insideB, branchLanes, m);
    this.gridX = this.industryAlongX ? main : branch;
    this.gridY = this.industryAlongX ? branch : main;

    for (const iy of this.gridY.intervals)
      for (const ix of this.gridX.intervals) {
        let grass = 0;
        let close = 0;
        for (let y = iy.lo; y <= iy.hi; y++)
          for (let x = ix.lo; x <= ix.hi; x++) {
            const i = this.at(x, y);
            grass += this.grass[i]!;
            close += near[i]!;
          }
        if (grass < PLANNED.minBlockGrass || close * 2 < grass) continue;
        const id = this.blocks.length;
        const plots: Plot[] = [];
        // Plots are half a block, split across the block's longer side.
        const long = iy.hi - iy.lo >= ix.hi - ix.lo;
        const length = long ? iy.hi - iy.lo + 1 : ix.hi - ix.lo + 1;
        if (length >= 4) {
          const mid = (long ? iy.lo : ix.lo) + (length >> 1) - 1;
          if (long) {
            plots.push({ x0: ix.lo, y0: iy.lo, x1: ix.hi, y1: mid, district: -1 });
            plots.push({ x0: ix.lo, y0: mid + 1, x1: ix.hi, y1: iy.hi, district: -1 });
          } else {
            plots.push({ x0: ix.lo, y0: iy.lo, x1: mid, y1: iy.hi, district: -1 });
            plots.push({ x0: mid + 1, y0: iy.lo, x1: ix.hi, y1: iy.hi, district: -1 });
          }
        } else plots.push({ x0: ix.lo, y0: iy.lo, x1: ix.hi, y1: iy.hi, district: -1 });
        this.blocks.push({ x0: ix.lo, y0: iy.lo, x1: ix.hi, y1: iy.hi, plots });
        for (let y = iy.lo; y <= iy.hi; y++)
          for (let x = ix.lo; x <= ix.hi; x++) this.blockOf[this.at(x, y)] = id;
      }
  }

  /**
   * One axis of the grid, from `lo` to `hi`: rail lanes, each with a road beside it on its `side`,
   * the motorway's two lines at `motorway` and `motorway + 1` (when not -1) with a road either side,
   * and roads every `inside + 1` lines outward from each of those, leaving blocks `inside` long
   * (shorter where one group of lines meets the next).
   */
  private axisGrid(
    hi: number,
    inside: number,
    lanes: readonly { rail: number; side: number }[],
    motorway: number,
  ): AxisGrid {
    const size = hi + 1 + PLANNED.margin;
    const kind = new Uint8Array(size);
    const period = inside + 1;
    const set = (v: number, k: number): void => {
      if (v >= this.lo && v <= hi) kind[v] = k;
    };
    const groups: [number, number][] = [];
    const out: Lane[] = [];
    for (const { rail, side } of lanes) {
      set(rail, RAIL_LINE);
      set(rail + side, ROAD_LINE);
      groups.push([Math.min(rail, rail + side), Math.max(rail, rail + side)]);
      out.push({ rail, road: rail + side });
    }
    if (motorway >= 0) {
      set(motorway - 1, ROAD_LINE);
      set(motorway, MOTORWAY_LINE);
      set(motorway + 1, MOTORWAY_LINE);
      set(motorway + 2, ROAD_LINE);
      groups.push([motorway - 1, motorway + 2]);
    }
    groups.sort((a, b) => a[0] - b[0]);
    groups.forEach(([low, high], g) => {
      const next = g + 1 < groups.length ? groups[g + 1]![0] : hi + 2;
      for (let v = high + period; v <= hi && v < next - 1; v += period) kind[v] = ROAD_LINE;
      if (g === 0) for (let v = low - period; v >= this.lo; v -= period) kind[v] = ROAD_LINE;
    });
    const rail = out[0]!.rail;
    const intervals: Interval[] = [];
    let start = this.lo;
    for (let v = this.lo; v <= hi + 1; v++) {
      if (v <= hi && kind[v] === 0) continue;
      if (v > start) intervals.push({ lo: start, hi: v - 1 });
      start = v + 1;
    }
    return { kind, rail, railRoad: out[0]!.road, lanes: out, intervals };
  }

  // ---------------------------------------------------------------------------------------------
  // 5. Networks

  /** Road round every chosen block, on land (a rail lane side uses the road beside the lane). */
  private layRoads(): void {
    const want = new Uint8Array(this.n);
    const mark = (alongX: boolean, line: number, from: number, to: number): void => {
      for (let v = from; v <= to; v++) {
        const x = alongX ? v : line;
        const y = alongX ? line : v;
        if (this.inside(x, y)) want[this.at(x, y)] = 1;
      }
    };
    const side = (
      grid: AxisGrid,
      alongX: boolean,
      line: number,
      from: number,
      to: number,
    ): void => {
      const kind = grid.kind[line] ?? 0;
      if (kind === ROAD_LINE) mark(alongX, line, from, to);
      else if (kind === RAIL_LINE) {
        const lane = grid.lanes.find((l) => l.rail === line);
        if (lane) mark(alongX, lane.road, from, to);
      }
    };
    for (const b of this.blocks) {
      side(this.gridX, false, b.x0 - 1, b.y0 - 1, b.y1 + 1);
      side(this.gridX, false, b.x1 + 1, b.y0 - 1, b.y1 + 1);
      side(this.gridY, true, b.y0 - 1, b.x0 - 1, b.x1 + 1);
      side(this.gridY, true, b.y1 + 1, b.x0 - 1, b.x1 + 1);
    }
    const { world } = this;
    for (let i = 0; i < this.n; i++) {
      if (!want[i] || !this.usable[i] || world.terrain[i] === Terrain.Water) continue;
      this.setNetwork('road', i);
    }
  }

  private setNetwork(network: 'road' | 'rail', i: number, bridge?: BridgeId): void {
    const { world } = this;
    world[network][i] = 1;
    world.zone[i] = Zone.None;
    world.density[i] = Density.Low;
    if (bridge) world.bridge[i] = bridgeCode(bridge);
    if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
  }

  /**
   * The motorway's two carriageways right across the map, with a motorway Bridge over each gap of
   * water short enough to span (one carriageway's water bridges both).
   */
  private layMotorway(): void {
    if (this.motorway < 0) return;
    const { world } = this;
    const len = this.industryAlongX ? this.w : this.h;
    const wet = (k: number): boolean =>
      world.terrain[this.motorwayTile(k, 0)] === Terrain.Water ||
      world.terrain[this.motorwayTile(k, 1)] === Terrain.Water;
    const lay = (k: number, bridge?: BridgeId): void => {
      for (let row = 0; row < 2; row++) {
        const i = this.motorwayTile(k, row);
        world.motorway[i] = 1;
        world.zone[i] = Zone.None;
        world.density[i] = Density.Low;
        if (bridge) world.bridge[i] = bridgeCode(bridge);
        if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
      }
    };
    for (let k = 0; k < len; k++) {
      if (!wet(k)) {
        lay(k);
        continue;
      }
      let end = k;
      while (end + 1 < len && wet(end + 1)) end++;
      const span = end - k + 1;
      if (k > 0 && end + 1 < len && span <= MAX_MOTORWAY_SPAN) {
        const type = bridgeFor(MOTORWAY_BRIDGES, span);
        for (let j = k; j <= end; j++) lay(j, type);
      }
      k = end;
    }
  }

  /**
   * Flyovers: one road in every `PLANNED.roadsPerFlyover` that meets the motorway on both sides is
   * carried over it on a road Bridge, joining the two halves of the city.
   */
  private crossMotorway(): void {
    if (this.motorway < 0) return;
    const { world } = this;
    const m = this.motorway;
    // The lines crossing the motorway belong to the other axis.
    const crossing = this.industryAlongX ? this.gridX : this.gridY;
    const tileAt = (v: number, b: number): number =>
      this.industryAlongX ? this.at(v, b) : this.at(b, v);
    const type = bridgeFor(ROAD_BRIDGES, 2);
    let count = 0;
    for (let v = this.lo; v < crossing.kind.length; v++) {
      if (crossing.kind[v] !== ROAD_LINE) continue;
      const before = tileAt(v, m - 1);
      const after = tileAt(v, m + 2);
      if (world.road[before] !== 1 || world.road[after] !== 1) continue;
      const over = [tileAt(v, m), tileAt(v, m + 1)];
      if (over.some((i) => world.bridge[i] !== 0 || world.motorway[i] !== 1)) continue;
      if (count++ % PLANNED.roadsPerFlyover !== 0) continue;
      for (const i of over) this.setNetwork('road', i, type);
    }
  }

  /** Rail along every lane, across the chosen blocks beside it. */
  private layRail(): void {
    for (const columns of [true, false]) {
      const grid = columns ? this.gridX : this.gridY;
      for (const lane of grid.lanes) {
        let from = Infinity;
        let to = -Infinity;
        for (const b of this.blocks) {
          const a0 = columns ? b.x0 : b.y0;
          const a1 = columns ? b.x1 : b.y1;
          const beside =
            a0 - 1 === lane.rail ||
            a1 + 1 === lane.rail ||
            a0 - 1 === lane.road ||
            a1 + 1 === lane.road;
          if (!beside) continue;
          from = Math.min(from, (columns ? b.y0 : b.x0) - 1);
          to = Math.max(to, (columns ? b.y1 : b.x1) + 1);
        }
        if (from > to) continue;
        const tiles: number[] = [];
        for (let v = from; v <= to; v++) {
          const x = columns ? lane.rail : v;
          const y = columns ? v : lane.rail;
          tiles.push(this.inside(x, y) ? this.at(x, y) : -1);
        }
        this.layLane(tiles);
      }
    }
  }

  /**
   * Keeps one Rail network, once the roads are joined: the piece with the most track beside the
   * city's road (where its Stations can stand), the first such piece on a tie.
   */
  private keepServedRail(): void {
    const { world, w } = this;
    const { label, count } = this.pieces('rail');
    if (count <= 1) return;
    const served = new Int32Array(count);
    for (let i = 0; i < this.n; i++) {
      if (label[i]! < 0) continue;
      const x = i % w;
      const y = (i - x) / w;
      const besideRoad = NEIGHBOURS.some((d) => {
        const nx = x + d.x;
        const ny = y + d.y;
        return nx >= 0 && ny >= 0 && nx < w && ny < this.h && world.road[this.at(nx, ny)] === 1;
      });
      if (besideRoad) served[label[i]!]++;
    }
    let best = 0;
    for (let c = 1; c < count; c++) if (served[c]! > served[best]!) best = c;
    for (let i = 0; i < this.n; i++)
      if (label[i]! >= 0 && label[i] !== best) this.clearNetwork('rail', i);
  }

  /** Rail along a lane, bridging gaps of water or motorway no longer than a rail Bridge spans. */
  private layLane(tiles: readonly number[]): void {
    const { world } = this;
    const land = (i: number): boolean =>
      i >= 0 && this.usable[i] === 1 && world.terrain[i] !== Terrain.Water;
    for (let k = 0; k < tiles.length; k++) {
      const i = tiles[k]!;
      if (land(i)) {
        this.setNetwork('rail', i);
        continue;
      }
      if (i < 0 || !this.isGap(i)) continue;
      let end = k;
      while (end + 1 < tiles.length && tiles[end + 1]! >= 0 && this.isGap(tiles[end + 1]!)) end++;
      const span = end - k + 1;
      const before = tiles[k - 1];
      const after = tiles[end + 1];
      const clear = tiles
        .slice(k, end + 1)
        .every((j) => world.road[j] === 0 && world.rail[j] === 0 && world.bridge[j] === 0);
      if (
        before !== undefined &&
        after !== undefined &&
        land(before) &&
        land(after) &&
        span <= MAX_RAIL_SPAN &&
        clear
      ) {
        const type = bridgeFor(RAIL_BRIDGES, span);
        for (let j = k; j <= end; j++) {
          this.setNetwork('rail', tiles[j]!, type);
        }
      }
      k = end;
    }
  }

  /** 4-connected pieces of a network: a label per tile (-1 off it) and the number of pieces. */
  private pieces(network: 'road' | 'rail'): { label: Int32Array; count: number } {
    const { n, w } = this;
    const layer = this.world[network];
    const label = new Int32Array(n).fill(-1);
    const queue = new Int32Array(n);
    let count = 0;
    for (let start = 0; start < n; start++) {
      if (layer[start] !== 1 || label[start] !== -1) continue;
      let head = 0;
      let tail = 0;
      label[start] = count;
      queue[tail++] = start;
      while (head < tail) {
        const i = queue[head++]!;
        const x = i % w;
        const y = (i - x) / w;
        for (const d of NEIGHBOURS) {
          const nx = x + d.x;
          const ny = y + d.y;
          if (nx < 0 || ny < 0 || nx >= w || ny >= this.h) continue;
          const j = ny * w + nx;
          if (layer[j] === 1 && label[j] === -1) {
            label[j] = count;
            queue[tail++] = j;
          }
        }
      }
      count++;
    }
    return { label, count };
  }

  /** Takes a network off tile `i` (and its Bridge), and lets any trees that stood there return. */
  private clearNetwork(network: 'road' | 'rail', i: number): void {
    const { world } = this;
    world[network][i] = 0;
    if (world.bridge[i] !== 0) world.bridge[i] = 0;
    if (this.trees[i] && world.road[i] === 0 && world.rail[i] === 0)
      world.terrain[i] = Terrain.Trees;
  }

  /**
   * Joins the pieces of road with Bridges, shortest first, wherever a straight run of water or
   * motorway no longer than a road Bridge spans separates two of them; then keeps only the piece
   * nearest the core.
   */
  private joinRoads(): void {
    const { world, n, w } = this;
    const { label, count } = this.pieces('road');
    if (count === 0) return;
    const candidates: [span: number, from: number, dir: number][] = [];
    for (let i = 0; i < n; i++) {
      if (world.road[i] !== 1) continue;
      const x = i % w;
      const y = (i - x) / w;
      NEIGHBOURS.forEach((d, dir) => {
        let k = 1;
        for (;;) {
          const nx = x + d.x * k;
          const ny = y + d.y * k;
          if (!this.inside(nx, ny)) return;
          const j = this.at(nx, ny);
          if (!this.isGap(j)) {
            if (k > 1 && world.road[j] === 1 && label[j] !== label[i])
              candidates.push([k - 1, i, dir]);
            return;
          }
          if (world.road[j] !== 0 || world.rail[j] !== 0 || world.bridge[j] !== 0) return;
          if (k > MAX_ROAD_SPAN) return;
          k++;
        }
      });
    }
    candidates.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    const parent = Array.from({ length: count }, (_, c) => c);
    const find = (c: number): number => {
      while (parent[c] !== c) c = parent[c] = parent[parent[c]!]!;
      return c;
    };
    const bridges: { tiles: number[]; from: number }[] = [];
    for (const [span, from, dir] of candidates) {
      const d = NEIGHBOURS[dir]!;
      const x = from % w;
      const y = (from - x) / w;
      const to = this.at(x + d.x * (span + 1), y + d.y * (span + 1));
      const a = find(label[from]!);
      const b = find(label[to]!);
      if (a === b) continue;
      const tiles: number[] = [];
      for (let k = 1; k <= span; k++) tiles.push(this.at(x + d.x * k, y + d.y * k));
      if (tiles.some((j) => world.road[j] !== 0 || world.rail[j] !== 0 || world.bridge[j] !== 0))
        continue;
      const type = bridgeFor(ROAD_BRIDGES, span);
      for (const j of tiles) this.setNetwork('road', j, type);
      parent[Math.max(a, b)] = Math.min(a, b);
      bridges.push({ tiles, from });
    }
    // The piece nearest the core is the city; the rest is taken away.
    let nearest = -1;
    let nearestD = Infinity;
    for (let i = 0; i < n; i++) {
      if (label[i]! < 0) continue;
      const x = i % w;
      const dx = x - this.core.x;
      const dy = (i - x) / w - this.core.y;
      const dd = dx * dx + dy * dy;
      if (dd < nearestD) {
        nearestD = dd;
        nearest = i;
      }
    }
    const main = find(label[nearest]!);
    for (let i = 0; i < n; i++)
      if (label[i]! >= 0 && find(label[i]!) !== main) this.clearNetwork('road', i);
    for (const bridge of bridges)
      if (find(label[bridge.from]!) !== main)
        for (const j of bridge.tiles) this.clearNetwork('road', j);
  }

  /**
   * Junctions: slip roads from the roads beside the motorway onto it, nearest the core first and
   * `PLANNED.junctionSpacing` apart, on plain road away from the flyovers.
   */
  private placeJunctions(): void {
    if (this.motorway < 0) return;
    const { world, w } = this;
    const m = this.motorway;
    const along = this.industryAlongX;
    const len = along ? this.w : this.h;
    const tileAt = (k: number, b: number): number => (along ? this.at(k, b) : this.at(b, k));
    const candidates: { i: number; d: number }[] = [];
    for (const [b, toward] of [
      [m - 1, m],
      [m + 2, m + 1],
    ] as const)
      for (let k = this.lo; k < len - this.lo; k++) {
        const i = tileAt(k, b);
        if (world.bridge[tileAt(k, toward)] !== 0) continue;
        const x = i % w;
        const y = (i - x) / w;
        if (junctionProblem(world, x, y) !== null) continue;
        const dx = x - this.core.x;
        const dy = y - this.core.y;
        candidates.push({ i, d: dx * dx + dy * dy });
      }
    candidates.sort((a, b) => a.d - b.d || a.i - b.i);
    const wanted = PLANNED.junctions[this.sizeIndex()]!;
    const chosen: number[] = [];
    for (const { i } of candidates) {
      if (chosen.length >= wanted) break;
      const x = i % w;
      const y = (i - x) / w;
      const near = chosen.some((c) => {
        const cx = c % w;
        return Math.abs(cx - x) + Math.abs((c - cx) / w - y) < PLANNED.junctionSpacing;
      });
      if (near) continue;
      world.junction[i] = 1;
      chosen.push(i);
    }
  }

  // ---------------------------------------------------------------------------------------------
  // 6. Tunnels

  /**
   * Tunnels on the outskirts: a hill of rock raised over a stretch of rail lane and the road beside
   * it, or of road alone, the furthest from the core first and `PLANNED.tunnelSpacing` apart.
   */
  private cutTunnels(): void {
    const sites = this.tunnelSites();
    // A seeded order, then the furthest first: the order breaks ties.
    shuffle(sites, this.rng);
    sites.sort((a, b) => b.distance - a.distance);
    // A small city (a poor map) has room for fewer: one for every `blocksPerTunnel` blocks.
    const room = Math.floor(this.blocks.length / PLANNED.blocksPerTunnel);
    const rail = Math.min(PLANNED.railTunnels[this.sizeIndex()]!, room);
    const wanted: Record<'rail' | 'road', number> = {
      rail,
      road: Math.min(PLANNED.roadTunnels[this.sizeIndex()]!, room - rail),
    };
    const cut: TunnelSite[] = [];
    const middle = (site: TunnelSite): [number, number] => {
      const across = (site.from + site.to) >> 1;
      const along = site.start + (site.length >> 1);
      return site.columns ? [across, along] : [along, across];
    };
    for (const site of sites) {
      const kind = site.rail ? 'rail' : 'road';
      if (wanted[kind] === 0) continue;
      const [x, y] = middle(site);
      const near = cut.some((other) => {
        const [ox, oy] = middle(other);
        return Math.abs(ox - x) + Math.abs(oy - y) < PLANNED.tunnelSpacing;
      });
      if (near || !this.siteClear(site)) continue;
      if (this.cutTunnel(site)) {
        cut.push(site);
        wanted[kind]--;
      }
    }
  }

  /** Every stretch of rail lane (with its road) and of road a tunnel could run under. */
  private tunnelSites(): TunnelSite[] {
    const sites: TunnelSite[] = [];
    for (const columns of [true, false]) {
      const grid = columns ? this.gridX : this.gridY;
      const hiAlong = columns ? this.hiY : this.hiX;
      const groups: { lines: number[]; rail: boolean }[] = grid.lanes.map((lane) => ({
        lines: [lane.rail, lane.road],
        rail: true,
      }));
      const laneRoads = new Set(grid.lanes.map((lane) => lane.road));
      for (let v = this.lo; v < grid.kind.length; v++) {
        if (grid.kind[v] !== ROAD_LINE || laneRoads.has(v)) continue;
        // Not the roads beside the motorway.
        if (grid.kind[v - 1] === MOTORWAY_LINE || grid.kind[v + 1] === MOTORWAY_LINE) continue;
        groups.push({ lines: [v], rail: false });
      }
      for (const { lines, rail } of groups) {
        const from = Math.min(...lines) - 1;
        const to = Math.max(...lines) + 1;
        for (let start = this.lo + 1; start <= hiAlong - 1; start++)
          for (let length = PLANNED.tunnelMax; length >= PLANNED.tunnelMin; length--) {
            if (start + length > hiAlong) continue;
            const site = {
              columns,
              lines,
              from,
              to,
              start,
              length,
              rail,
              distance: 0,
            };
            if (!this.siteClear(site)) continue;
            const across = (from + to) >> 1;
            const along = start + (length >> 1);
            const dx = (columns ? across : along) - this.core.x;
            const dy = (columns ? along : across) - this.core.y;
            sites.push({ ...site, distance: dx * dx + dy * dy });
            break;
          }
      }
    }
    return sites;
  }

  /** Tile `along` on line `line` of a site's axis. */
  private siteTile(site: TunnelSite, line: number, along: number): number {
    const x = site.columns ? line : along;
    const y = site.columns ? along : line;
    return this.inside(x, y) ? this.at(x, y) : -1;
  }

  /**
   * True when a tunnel fits the site: its lines run plain (no crossing, Bridge, Junction or other
   * entrance) from one entrance tile to the other, and the hill's other tiles are bare land.
   */
  private siteClear(site: TunnelSite): boolean {
    const { world } = this;
    const railLine = site.rail ? site.lines[0]! : -1;
    for (let line = site.from; line <= site.to; line++) {
      const tunnelled = site.lines.includes(line);
      const first = tunnelled ? site.start - 1 : site.start;
      const last = tunnelled ? site.start + site.length : site.start + site.length - 1;
      for (let along = first; along <= last; along++) {
        const i = this.siteTile(site, line, along);
        if (i < 0 || world.terrain[i] === Terrain.Water) return false;
        if (
          world.bridge[i] !== 0 ||
          world.motorway[i] !== 0 ||
          world.junction[i] !== 0 ||
          world.tunnelPortal[i] !== 0 ||
          world.building[i] !== BuildingKind.None ||
          world.roadTunnel[i] !== 0 ||
          world.railTunnel[i] !== 0
        )
          return false;
        if (!tunnelled) {
          if (!this.usable[i] || world.road[i] !== 0 || world.rail[i] !== 0) return false;
        } else if (line === railLine) {
          if (world.rail[i] !== 1 || world.road[i] !== 0) return false;
        } else if (world.road[i] !== 1 || world.rail[i] !== 0) return false;
      }
    }
    return true;
  }

  /**
   * Raises the site's hill (`PLANNED.tunnelHillSteps` above the highest ground under and beside
   * it, wooded on top), takes its lines underground through it, and cuts a Tunnel entrance into
   * either end. False, changing nothing, when the hill could not stand high enough.
   */
  private cutTunnel(site: TunnelSite): boolean {
    const { world } = this;
    let highest = 0;
    for (let line = site.from - 1; line <= site.to + 1; line++)
      for (let along = site.start - 1; along <= site.start + site.length; along++) {
        const i = this.siteTile(site, line, along);
        if (i >= 0) highest = Math.max(highest, world.elevation[i]!);
      }
    const height = Math.min(ELEVATION.maxRockSteps, highest + PLANNED.tunnelHillSteps);
    const ends = site.lines.flatMap((line) => [
      this.siteTile(site, line, site.start - 1),
      this.siteTile(site, line, site.start + site.length),
    ]);
    if (ends.some((i) => height - world.elevation[i]! < ELEVATION.tunnelFaceSteps)) return false;
    const railLine = site.rail ? site.lines[0]! : -1;
    for (let line = site.from; line <= site.to; line++)
      for (let along = site.start; along < site.start + site.length; along++) {
        const i = this.siteTile(site, line, along);
        world.elevation[i] = height;
        this.reshaped[i] = 1;
        world.terrain[i] = Terrain.Trees;
        world.zone[i] = Zone.None;
        world.density[i] = Density.Low;
        this.usable[i] = 0;
        this.grass[i] = 0;
        this.reachable[i] = 0;
        if (line === railLine) {
          world.rail[i] = 0;
          world.railTunnel[i] = 1;
        } else if (site.lines.includes(line)) {
          world.road[i] = 0;
          world.roadTunnel[i] = 1;
          // The road's water carries on through the hill.
          world.waterPipe[i] = 1;
        }
      }
    for (const i of ends) {
      const x = i % this.w;
      world.tunnelPortal[i] = rockFaceDirection(world, x, (i - x) / this.w) + 1;
    }
    return true;
  }

  // ---------------------------------------------------------------------------------------------
  // 7. Stations, districts and zones

  /** Writes a Building into the Layers, as `placeBuilding` does. */
  private put(name: PlaceableName, x: number, y: number): void {
    const { world } = this;
    const { w, h } = footprintOf(name);
    const origin = this.at(x, y);
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) {
        const i = this.at(x + dx, y + dy);
        world.building[i] = PLACEABLE_KINDS[name];
        world.lot[i] = origin + 1;
        world.lotSize[i] = w;
        world.lotDepth[i] = h;
        world.zone[i] = Zone.None;
        world.density[i] = Density.Low;
        world.decay[i] = 0;
        this.people[i] = 0;
        if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
      }
  }

  /** Stations on plain, straight track beside a road: at least two, more on longer lines. */
  private placeStations(): void {
    const { world, n, w } = this;
    const candidates: number[] = [];
    let track = 0;
    for (let i = 0; i < n; i++) {
      if (world.rail[i] !== 1) continue;
      track++;
      const x = i % w;
      const y = (i - x) / w;
      if (placementProblem(world, 'station', { x, y }, UNLOCKED) === null) candidates.push(i);
    }
    if (candidates.length === 0) return;
    const wanted = Math.max(2, Math.floor(track / PLANNED.railPerStation));
    const chosen: number[] = [];
    const gap = (i: number): number => {
      let best = Infinity;
      const x = i % w;
      const y = (i - x) / w;
      for (const c of chosen) {
        const cx = c % w;
        best = Math.min(best, Math.abs(cx - x) + Math.abs((c - cx) / w - y));
      }
      return best;
    };
    // The first nearest the core, then each as far as possible from those already chosen.
    let first = candidates[0]!;
    let firstD = Infinity;
    for (const i of candidates) {
      const x = i % w;
      const dx = x - this.core.x;
      const dy = (i - x) / w - this.core.y;
      if (dx * dx + dy * dy < firstD) {
        firstD = dx * dx + dy * dy;
        first = i;
      }
    }
    chosen.push(first);
    while (chosen.length < wanted) {
      let best = -1;
      let bestGap = -1;
      for (const i of candidates) {
        const g = gap(i);
        if (g > bestGap) {
          bestGap = g;
          best = i;
        }
      }
      const minimum = chosen.length < 2 ? 2 : PLANNED.stationSpacing;
      if (best < 0 || bestGap < minimum) break;
      chosen.push(best);
    }
    for (const i of chosen) this.put('station', i % w, (i - (i % w)) / w);
  }

  /**
   * Districts by plot: industry beyond the main rail line; on the core's side, the plots nearest
   * the core are commercial (high density nearest), then high-density homes, then low-density
   * homes.
   */
  private assignDistricts(): void {
    const plots = this.blocks.flatMap((b) => b.plots);
    if (plots.length === 0) return;
    const s = this.industrySign;
    const p = (this.industryAlongX ? this.gridX : this.gridY).rail;
    const along = (plot: Plot): number =>
      this.industryAlongX ? plot.x0 + plot.x1 : plot.y0 + plot.y1;
    const dist = (plot: Plot): number => {
      const dx = plot.x0 + plot.x1 - 2 * this.core.x;
      const dy = plot.y0 + plot.y1 - 2 * this.core.y;
      return dx * dx + dy * dy;
    };
    const index = new Map(plots.map((plot, k) => [plot, k]));
    let industry = plots.filter((plot) => s * (along(plot) - 2 * p) > 0);
    let others = plots.filter((plot) => s * (along(plot) - 2 * p) <= 0);
    // Too little land beyond the rail: the plots furthest towards the industry side instead.
    const minimumIndustry = plots.length >= 6 ? 2 : plots.length >= 5 ? 1 : 0;
    if (industry.length < minimumIndustry) {
      const sorted = [...plots].sort(
        (a, b) => s * (along(b) - along(a)) || index.get(a)! - index.get(b)!,
      );
      industry = sorted.slice(0, minimumIndustry);
      others = sorted.slice(minimumIndustry);
    }
    // Industry: high density nearer the rail, low density beyond.
    industry.sort((a, b) => s * (along(a) - along(b)) || index.get(a)! - index.get(b)!);
    const highIndustry = industry.length >= 2 ? Math.max(1, industry.length >> 1) : 0;
    industry.forEach((plot, k) => {
      plot.district = k < highIndustry ? District.IndustrialHigh : District.IndustrialLow;
    });
    others.sort((a, b) => dist(a) - dist(b) || index.get(a)! - index.get(b)!);
    const count = others.length;
    const share = (percent: number, minimum: number): number =>
      Math.max(minimum, Math.floor((count * percent + 50) / 100));
    const commercial = Math.min(count, share(PLANNED.commercialPercent, Math.min(2, count)));
    const highCommercial = Math.min(
      commercial,
      Math.max(1, Math.floor((commercial * PLANNED.commercialHighPercent + 50) / 100)),
    );
    const homesLeft = count - commercial;
    const highHomes = Math.min(
      Math.max(0, homesLeft - 1),
      share(PLANNED.residentialHighPercent, homesLeft >= 2 ? 1 : 0),
    );
    others.forEach((plot, k) => {
      if (k < highCommercial) plot.district = District.CommercialHigh;
      else if (k < commercial) plot.district = District.CommercialLow;
      else if (k < commercial + highHomes) plot.district = District.ResidentialHigh;
      else plot.district = District.ResidentialLow;
    });
    for (const plot of plots)
      for (let y = plot.y0; y <= plot.y1; y++)
        for (let x = plot.x0; x <= plot.x1; x++) this.district[this.at(x, y)] = plot.district;
  }

  /** Zones every plot tile of grass with road access (trees, water and networks stay as they are). */
  private paintZones(): void {
    const { world, n } = this;
    const distances = roadDistances(world);
    for (let i = 0; i < n; i++) {
      const d = this.district[i]!;
      if (d < 0) continue;
      if (
        !this.grass[i] ||
        world.terrain[i] !== Terrain.Grass ||
        world.road[i] !== 0 ||
        world.rail[i] !== 0 ||
        world.building[i] !== BuildingKind.None ||
        distances[i]! > ROAD_ACCESS_RANGE
      )
        continue;
      const [zone, density] = DISTRICT_ZONES[d]!;
      world.zone[i] = zone;
      world.density[i] = density;
      this.people[i] = fullResidents(zone, density);
    }
  }

  // ---------------------------------------------------------------------------------------------
  // 8. Buildings

  /**
   * True when `name` can go with its back tile at (x, y): on grass the city may use (never trees,
   * water or a network), on level ground, inside a block when `inBlock`, in one of `districts` when
   * given, and passing every rule a Command would check (unlocks aside).
   */
  private fits(
    name: PlaceableName,
    x: number,
    y: number,
    options: { inBlock?: boolean; districts?: readonly number[] } = {},
  ): boolean {
    const { world } = this;
    const { w, h } = footprintOf(name);
    if (!this.inside(x, y) || !this.inside(x + w - 1, y + h - 1)) return false;
    const level = world.elevation[this.at(x, y)]!;
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) {
        const i = this.at(x + dx, y + dy);
        if (
          !this.usable[i] ||
          world.terrain[i] !== Terrain.Grass ||
          world.building[i] !== BuildingKind.None ||
          world.road[i] !== 0 ||
          world.rail[i] !== 0 ||
          world.elevation[i] !== level
        )
          return false;
        if (options.inBlock && this.blockOf[i]! < 0) return false;
        if (options.districts && !options.districts.includes(this.district[i]!)) return false;
      }
    return placementProblem(world, name, { x, y }, UNLOCKED) === null;
  }

  /**
   * The nearest spot to (tx, ty), within `radius`, where `name` fits with its footprint centred
   * there; null when there is none.
   */
  private findSpot(
    name: PlaceableName,
    tx: number,
    ty: number,
    radius: number,
    options: { inBlock?: boolean; districts?: readonly number[] } = {},
  ): TilePos | null {
    const { w, h } = footprintOf(name);
    const r2 = Math.min(radius, MAX_SEARCH) * Math.min(radius, MAX_SEARCH);
    for (const [dx, dy, d2] of OFFSETS) {
      if (d2 > r2) break;
      const x = tx + dx - (w >> 1);
      const y = ty + dy - (h >> 1);
      if (this.fits(name, x, y, options)) return { x, y };
    }
    return null;
  }

  /** Plots of the given districts, in a seeded order. */
  private plotsOf(districts: readonly number[]): Plot[] {
    const plots = this.blocks.flatMap((b) => b.plots).filter((p) => districts.includes(p.district));
    return shuffle(plots, this.rng);
  }

  /** The map size's place in `MAP_SIZES` (the nearest smaller one for any other size). */
  private sizeIndex(): number {
    let index = 0;
    MAP_SIZES.forEach((size, k) => {
      if (this.w >= size) index = k;
    });
    return index;
  }

  /**
   * How many of an extra the city gets: the size's count plus a seeded extra of up to half, but no
   * more than one for every `PLANNED.plotsPerExtra` plots, so a small city keeps room for homes.
   */
  private extraCount(counts: readonly number[]): number {
    const base = counts[this.sizeIndex()]!;
    const count = base + this.rng.nextInt((base >> 1) + 1);
    const plots = this.blocks.reduce((sum, b) => sum + b.plots.length, 0);
    return Math.min(count, Math.max(1, Math.floor(plots / PLANNED.plotsPerExtra)));
  }

  /**
   * A seeded selection of the other placeables: parks scattered through the homes, landmarks and
   * Leisure venues in and around the core, and other Service buildings anywhere in the city.
   */
  private placeExtras(): void {
    const core = [District.CommercialHigh, District.CommercialLow];
    const homes = [District.ResidentialHigh, District.ResidentialLow];
    const anywhere = [0, 1, 2, 3, 4, 5];
    // Extras small enough for the map: a 64 map has no room for a golf course.
    const most = PLANNED.extraArea[this.sizeIndex()]!;
    const small = (id: PlaceableName): boolean => {
      const { w, h } = footprintOf(id);
      return w * h <= most;
    };
    const parks = PARK_IDS.filter((id) => !PARK_TYPES[id].landmark && small(id));
    const landmarks = PARK_IDS.filter((id) => PARK_TYPES[id].landmark && small(id));
    const coreIds = new Set<ServiceId>(
      SERVICE_CATEGORIES.flatMap((c) => [CORE_SERVICES[c].std, CORE_SERVICES[c].big]),
    );
    const services = SERVICE_IDS.filter((id) => !coreIds.has(id) && small(id));
    this.placeSome<ParkId>(parks, this.extraCount(PLANNED.parks), homes, false);
    this.placeSome<ParkId>(landmarks, this.extraCount(PLANNED.landmarks), core, true);
    this.placeSome<LeisureId>(
      LEISURE_IDS.filter((id) => !ATTRACTION_IDS.has(id) && small(id)),
      this.extraCount(PLANNED.leisure),
      core,
      true,
    );
    this.placeSome<ServiceId>(services, this.extraCount(PLANNED.otherServices), anywhere, false);
  }

  /**
   * Places up to `count` of a seeded shuffle of `ids`, each in a different plot of `districts`
   * (`nearCore`: plots nearest the core first, spreading outwards when the core is full).
   */
  private placeSome<T extends PlaceableName>(
    ids: readonly T[],
    count: number,
    districts: readonly number[],
    nearCore: boolean,
  ): void {
    const picks = shuffle([...ids], this.rng);
    let plots = this.plotsOf(districts);
    if (nearCore) {
      const rest = this.plotsOf([0, 1, 2, 3, 4, 5].filter((d) => !districts.includes(d)));
      const dist = (p: Plot): number => {
        const dx = p.x0 + p.x1 - 2 * this.core.x;
        const dy = p.y0 + p.y1 - 2 * this.core.y;
        return dx * dx + dy * dy;
      };
      rest.sort((a, b) => dist(a) - dist(b));
      plots = [...plots, ...rest];
    }
    let placed = 0;
    const used = new Set<Plot>();
    for (const id of picks) {
      if (placed >= count) break;
      for (const plot of plots) {
        if (used.has(plot)) continue;
        const spot = this.spotInPlot(id, plot);
        if (!spot) continue;
        this.put(id, spot.x, spot.y);
        used.add(plot);
        placed++;
        break;
      }
    }
  }

  /** The first spot in a plot (row by row) where `name` fits, or null. */
  private spotInPlot(name: PlaceableName, plot: Plot): TilePos | null {
    const { w, h } = footprintOf(name);
    if (w > plot.x1 - plot.x0 + 1 || h > plot.y1 - plot.y0 + 1) return null;
    for (let y = plot.y0; y + h - 1 <= plot.y1; y++)
      for (let x = plot.x0; x + w - 1 <= plot.x1; x++)
        if (this.fits(name, x, y, { inBlock: true })) return { x, y };
    return null;
  }

  /** Bus stops beside the road in every other residential plot (at least one). */
  private placeBusStops(): void {
    const homes = this.plotsOf([District.ResidentialHigh, District.ResidentialLow]);
    const wanted = Math.max(1, Math.floor(homes.length / PLANNED.plotsPerBusStop));
    let placed = 0;
    for (const plot of homes) {
      if (placed >= wanted) break;
      const cx = (plot.x0 + plot.x1) >> 1;
      const cy = (plot.y0 + plot.y1) >> 1;
      const spot = this.findSpot('busStop', cx, cy, 8, {
        inBlock: true,
        districts: [plot.district],
      });
      if (!spot) continue;
      this.put('busStop', spot.x, spot.y);
      placed++;
    }
  }

  /** Zoned tiles, nearest the core first. */
  private zonedTiles(): number[] {
    const { world, n, w } = this;
    const tiles: number[] = [];
    const dist = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      if (world.zone[i] === Zone.None) continue;
      const x = i % w;
      const dx = x - this.core.x;
      const dy = (i - x) / w - this.core.y;
      dist[i] = dx * dx + dy * dy;
      tiles.push(i);
    }
    return tiles.sort((a, b) => dist[a]! - dist[b]! || a - b);
  }

  /**
   * Fire, police, health and education buildings, category by category. First every zoned tile
   * gets a building in range (a bigger one in the high-density districts). Then any building that
   * would be over capacity once the city is fully grown gets another building at the middle of the
   * residents it serves, to share them, until none is. Residents in range of several buildings
   * count a share against each (as `updateServices` counts them), so sharing always helps.
   */
  private placeServices(): void {
    for (const category of SERVICE_CATEGORIES) {
      const plan = CORE_SERVICES[category];
      const placed: PlacedService[] = [];
      const covered = new Uint8Array(this.n);
      // Extras of this category already placed share the residents too (and must keep within
      // their own capacity).
      for (let o = 0; o < this.n; o++) {
        if (this.world.lot[o] !== o + 1) continue;
        const type = serviceTypeOf(this.world.building[o]!);
        if (!type || type.category !== category) continue;
        const x0 = o % this.w;
        const y0 = (o - x0) / this.w;
        const b = {
          x0,
          y0,
          x1: x0 + type.footprint.w - 1,
          y1: y0 + type.footprint.h - 1,
          id: type.id,
        };
        placed.push(b);
        forEachInRange(this.world, b.x0, b.y0, b.x1, b.y1, type.range, (j) => {
          covered[j] = 1;
        });
      }
      const typesAt = (i: number): ServiceId[] => {
        const dense =
          this.world.density[i] === Density.High ||
          this.district[i]! === District.CommercialHigh ||
          this.district[i]! === District.ResidentialHigh;
        return [...(dense ? [plan.big, plan.std] : [plan.std, plan.big]), ...plan.small];
      };
      /**
       * A building for tile `i`: `outward` moves the search a third of its range further from the
       * core, so it still reaches the tile but covers as much new ground as it can.
       */
      const placeNear = (i: number, spread: number, outward: boolean, inBlock = true): boolean => {
        const ix = i % this.w;
        const iy = (i - ix) / this.w;
        for (const id of typesAt(i)) {
          const type = SERVICE_TYPES[id];
          const { w, h } = type.footprint;
          let x = ix;
          let y = iy;
          if (outward) {
            const dx = ix - this.core.x;
            const dy = iy - this.core.y;
            const m = Math.max(Math.abs(dx), Math.abs(dy));
            const shift = Math.floor(type.range / 3);
            if (m > 0) {
              x = Math.min(this.hiX, Math.max(this.lo, ix + Math.trunc((dx * shift) / m)));
              y = Math.min(this.hiY, Math.max(this.lo, iy + Math.trunc((dy * shift) / m)));
            }
          }
          let spot: TilePos | null = null;
          // Wider and wider, up to the building's whole range, before trying another type.
          for (let s = spread; s <= 4 && !spot; s *= 2)
            spot = this.findSpot(id, x, y, Math.max(w + h, (type.range * s) >> 2), { inBlock });
          if (!spot) continue;
          this.put(id, spot.x, spot.y);
          const b = { x0: spot.x, y0: spot.y, x1: spot.x + w - 1, y1: spot.y + h - 1, id };
          placed.push(b);
          forEachInRange(this.world, b.x0, b.y0, b.x1, b.y1, type.range, (j) => {
            covered[j] = 1;
          });
          return true;
        }
        return false;
      };
      // Coverage: nearest the core first, each building a little further out but still in range.
      for (const i of this.zonedTiles())
        if (!covered[i] && this.world.zone[i] !== Zone.None) placeNear(i, 1, true);
      // Capacity: share out the residents of any building over capacity.
      const balance = (): void => {
        for (let round = 0; round < 200; round++) {
          const over = this.overloaded(placed);
          if (over.length === 0) return;
          // One new building per neighbourhood a round: it changes its neighbours' loads too.
          const fresh: number[] = [];
          for (const { b, centre } of over) {
            const reach = SERVICE_TYPES[b.id].range;
            const cx = centre % this.w;
            const cy = (centre - cx) / this.w;
            const near = fresh.some((f) => {
              const fx = f % this.w;
              const dx = fx - cx;
              const dy = (f - fx) / this.w - cy;
              return dx * dx + dy * dy < reach * reach;
            });
            if (near) continue;
            const home = this.at((b.x0 + b.x1) >> 1, (b.y0 + b.y1) >> 1);
            if (placeNear(centre, 1, false) || placeNear(home, 1, false, false)) fresh.push(centre);
          }
          if (fresh.length === 0) return;
        }
      };
      balance();
      // Anything still out of range (a cramped corner) gets whatever fits nearest it.
      for (const i of this.zonedTiles())
        if (!covered[i] && this.world.zone[i] !== Zone.None) placeNear(i, 4, false, false);
      balance();
      // Build what fits: a zoned tile no building can reach, or that a building over capacity
      // still serves, is left as open grass.
      for (const i of this.zonedTiles()) if (!covered[i]) this.unzone(i);
      for (const { b } of this.overloaded(placed)) {
        const type = SERVICE_TYPES[b.id];
        forEachInRange(this.world, b.x0, b.y0, b.x1, b.y1, type.range, (j) => {
          if (this.people[j]! > 0) this.unzone(j);
        });
      }
    }
  }

  /** Takes the Zone off tile `i`, leaving open grass. */
  private unzone(i: number): void {
    this.world.zone[i] = Zone.None;
    this.world.density[i] = Density.Low;
    this.people[i] = 0;
  }

  /**
   * The buildings whose load, fully grown, is over their capacity (counted as `updateServices`
   * does), most overloaded first, each with the tile at the middle of the residents it serves.
   */
  private overloaded(placed: readonly PlacedService[]): { b: PlacedService; centre: number }[] {
    const count = new Uint8Array(this.n);
    for (const b of placed)
      forEachInRange(this.world, b.x0, b.y0, b.x1, b.y1, SERVICE_TYPES[b.id].range, (i) => {
        if (count[i]! < 255) count[i]++;
      });
    const out: { b: PlacedService; centre: number; excess: number }[] = [];
    for (const b of placed) {
      let load = 0;
      let sx = 0;
      let sy = 0;
      forEachInRange(this.world, b.x0, b.y0, b.x1, b.y1, SERVICE_TYPES[b.id].range, (i) => {
        const people = this.people[i]!;
        if (people === 0) return;
        const share = Math.floor((people * LOAD_SCALE) / count[i]!);
        load += share;
        const x = i % this.w;
        sx += x * share;
        sy += ((i - x) / this.w) * share;
      });
      const excess =
        load - (SERVICE_TYPES[b.id].capacity * LOAD_SCALE * PLANNED.serviceLoadPercent) / 100;
      if (excess > 0)
        out.push({ b, centre: this.at(Math.floor(sx / load), Math.floor(sy / load)), excess });
    }
    return out.sort((a, b) => b.excess - a.excess);
  }

  // ---------------------------------------------------------------------------------------------
  // 9. Utilities

  /** Power and water the layout will use fully grown. */
  private fullNeed(): { power: number; water: number } {
    const { world } = this;
    let power = 0;
    let water = 0;
    for (let i = 0; i < this.n; i++) {
      if (world.zone[i] === Zone.None) continue;
      const use = fullUse(world.zone[i]!, world.density[i]!);
      power += use.power;
      water += use.water;
    }
    return { power: Math.ceil(power / 100), water: Math.ceil(water / 100) };
  }

  /**
   * Power plants with the industry, enough for the layout fully grown: the biggest tier while the
   * need is large, then smaller ones. Plants that pollute only go in industrial plots; when they
   * are full, clean plants go in any plot.
   */
  private placePower(): void {
    const middle = MIDDLE_PLANTS[this.rng.nextInt(MIDDLE_PLANTS.length)]!;
    const order: PowerPlantId[] = [...BIG_PLANTS, middle, ...SMALL_PLANTS];
    const s = this.industrySign;
    const along = (b: Block): number => (this.industryAlongX ? b.x0 + b.x1 : b.y0 + b.y1);
    // Industrial blocks furthest from the homes first, then every block for clean plants.
    const industry = this.blocks
      .filter((b) => b.plots.some((p) => p.district >= District.IndustrialHigh))
      .sort((a, b) => s * (along(b) - along(a)));
    const industrial = [District.IndustrialHigh, District.IndustrialLow];
    const anywhere = [0, 1, 2, 3, 4, 5];
    let remaining = this.fullNeed().power;
    while (remaining > 0) {
      const start =
        remaining > POWER_PLANT_TYPES[middle].capacity * 2
          ? 0
          : remaining > POWER_PLANT_TYPES[SMALL_PLANTS[0]!].capacity
            ? BIG_PLANTS.length
            : BIG_PLANTS.length + 1;
      let spot: TilePos | null = null;
      let id: PowerPlantId = order[start]!;
      for (let t = start; t < order.length && !spot; t++) {
        id = order[t]!;
        const clean = POWER_PLANT_TYPES[id].pollution === 0;
        for (const block of industry) if (!spot) spot = this.spotInBlock(id, block, industrial);
        if (clean)
          for (const block of this.blocks) if (!spot) spot = this.spotInBlock(id, block, anywhere);
        // A clean plant may stand in open country, cabled to the city.
        if (clean && !spot) spot = this.spotAnywhere(id);
      }
      if (!spot) break;
      this.put(id, spot.x, spot.y);
      remaining -= POWER_PLANT_TYPES[id].capacity;
    }
  }

  /** Where `name` fits on usable land outside the blocks, scanning on from the last spot found. */
  private spotAnywhere(name: PlaceableName): TilePos | null {
    const { w, h } = footprintOf(name);
    for (let i = this.cursor.get(name) ?? 0; i < this.n; i++) {
      const x = i % this.w;
      const y = (i - x) / this.w;
      if (this.blockOf[i]! >= 0 || !this.usable[i]) continue;
      if (!this.fits(name, x, y)) continue;
      // The whole footprint stays out of the blocks.
      let outside = true;
      for (let dy = 0; dy < h && outside; dy++)
        for (let dx = 0; dx < w && outside; dx++)
          if (this.blockOf[this.at(x + dx, y + dy)]! >= 0) outside = false;
      if (!outside) continue;
      this.cursor.set(name, i + 1);
      return { x, y };
    }
    this.cursor.set(name, this.n);
    return null;
  }

  /** The first spot in a block (row by row) where `name` fits on plots of `districts`, or null. */
  private spotInBlock(
    name: PlaceableName,
    block: Block,
    districts: readonly number[],
  ): TilePos | null {
    const { w, h } = footprintOf(name);
    for (let y = block.y0; y + h - 1 <= block.y1; y++)
      for (let x = block.x0; x + w - 1 <= block.x1; x++)
        if (this.fits(name, x, y, { inBlock: true, districts })) return { x, y };
    return null;
  }

  /**
   * Water pumps for the layout fully grown: surface pumps beside the water first (joined to the
   * road by a short water pipe where they do not touch it), then ground pumps beside the roads.
   */
  private placeWater(): void {
    const { world, n, w } = this;
    let remaining = this.fullNeed().water;
    const shore: number[] = [];
    for (let i = 0; i < n; i++) {
      if (!this.grass[i] || world.terrain[i] !== Terrain.Grass) continue;
      const x = i % w;
      const y = (i - x) / w;
      if (
        NEIGHBOURS.some((d) => {
          const nx = x + d.x;
          const ny = y + d.y;
          return (
            nx >= 0 &&
            ny >= 0 &&
            nx < w &&
            ny < this.h &&
            world.terrain[this.at(nx, ny)] === Terrain.Water
          );
        })
      )
        shore.push(i);
    }
    // Two passes: first only where no Zone is lost, then anywhere.
    for (const keepZones of [true, false]) {
      for (const id of SURFACE_PUMPS) {
        const { w: fw, h: fh } = WATER_PUMP_TYPES[id].footprint;
        for (const s of shore) {
          if (remaining <= 0) return;
          const sx = s % w;
          const sy = (s - sx) / w;
          let done = false;
          for (let oy = 0; oy < fh && !done; oy++)
            for (let ox = 0; ox < fw && !done; ox++) {
              const x = sx - ox;
              const y = sy - oy;
              if (keepZones && this.zoneIn(x, y, fw, fh)) continue;
              if (!this.pipedFits(id, x, y)) continue;
              this.put(id, x, y);
              remaining -= WATER_PUMP_TYPES[id].capacity;
              done = true;
            }
        }
      }
    }
    // Ground pumps beside the road, outskirts first.
    const plots = this.plotsOf([0, 1, 2, 3, 4, 5]);
    const dist = (p: Plot): number => {
      const dx = p.x0 + p.x1 - 2 * this.core.x;
      const dy = p.y0 + p.y1 - 2 * this.core.y;
      return dx * dx + dy * dy;
    };
    plots.sort((a, b) => dist(b) - dist(a));
    while (remaining > 0) {
      let placed = false;
      for (const plot of plots) {
        if (remaining <= 0) break;
        const spot = this.spotInPlot(GROUND_PUMP, plot);
        if (!spot) continue;
        this.put(GROUND_PUMP, spot.x, spot.y);
        remaining -= WATER_PUMP_TYPES[GROUND_PUMP].capacity;
        placed = true;
      }
      if (!placed) {
        // The plots are full: ground pumps beside a road in open country.
        const spot = this.spotAnywhere(GROUND_PUMP);
        if (!spot) break;
        this.put(GROUND_PUMP, spot.x, spot.y);
        remaining -= WATER_PUMP_TYPES[GROUND_PUMP].capacity;
      }
    }
  }

  /** True when any tile of the rectangle is zoned (off the map counts as not). */
  private zoneIn(x: number, y: number, fw: number, fh: number): boolean {
    for (let dy = 0; dy < fh; dy++)
      for (let dx = 0; dx < fw; dx++)
        if (this.inside(x + dx, y + dy) && this.world.zone[this.at(x + dx, y + dy)] !== Zone.None)
          return true;
    return false;
  }

  /**
   * True when surface pump `id` fits at (x, y), laying a water pipe from it to the nearest road when
   * it does not touch one (no longer than `PLANNED.maxPipe`). The pipe is only laid when it fits.
   */
  private pipedFits(id: WaterPumpId, x: number, y: number): boolean {
    if (this.fits(id, x, y)) return true;
    const { world, w } = this;
    const { w: fw, h: fh } = WATER_PUMP_TYPES[id].footprint;
    if (!this.inside(x, y) || !this.inside(x + fw - 1, y + fh - 1)) return false;
    // Check the footprint alone first, with a pipe imagined under it.
    const origin = this.at(x, y);
    const had = world.waterPipe[origin]!;
    world.waterPipe[origin] = 1;
    const ok = this.fits(id, x, y);
    world.waterPipe[origin] = had;
    if (!ok) return false;
    // Shortest pipe from the footprint to a road, through anything inside the margin.
    const prev = new Map<number, number>();
    const queue: number[] = [];
    for (let dy = 0; dy < fh; dy++)
      for (let dx = 0; dx < fw; dx++) {
        const i = this.at(x + dx, y + dy);
        prev.set(i, -1);
        queue.push(i);
      }
    let found = -1;
    for (let head = 0; head < queue.length && found < 0; head++) {
      const i = queue[head]!;
      const ix = i % w;
      const iy = (i - ix) / w;
      let steps = 0;
      for (let k = i; prev.get(k)! >= 0; k = prev.get(k)!) steps++;
      if (steps >= PLANNED.maxPipe) continue;
      for (const d of NEIGHBOURS) {
        const nx = ix + d.x;
        const ny = iy + d.y;
        if (!this.inside(nx, ny)) continue;
        const j = this.at(nx, ny);
        if (prev.has(j)) continue;
        prev.set(j, i);
        if (world.road[j] === 1) {
          found = j;
          break;
        }
        queue.push(j);
      }
    }
    if (found < 0) return false;
    for (let k = prev.get(found)!; k >= 0; k = prev.get(k)!) world.waterPipe[k] = 1;
    return true;
  }

  /**
   * Underground power cables (ADR-0011): a spine down every third column of each block, so every
   * zoned tile has one beside or under it, then the shortest cables joining every spine and
   * Building to the power plants, so it is all one Power network.
   */
  private layCables(): void {
    const { world, n, w } = this;
    for (const b of this.blocks)
      for (let x = b.x0 + 1; x <= b.x1 + 1; x += 3) {
        const cx = Math.min(x, b.x1);
        for (let y = b.y0; y <= b.y1; y++) {
          let needed = false;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            if (nx >= b.x0 && nx <= b.x1 && world.zone[this.at(nx, y)] !== Zone.None) needed = true;
          }
          if (needed) world.powerCable[this.at(cx, y)] = 1;
        }
        if (x >= b.x1) break;
      }
    // 0-1 breadth-first search from the plants: conductors cost nothing to pass, other tiles one.
    const conductor = (i: number): boolean =>
      world.powerCable[i] === 1 ||
      world.powerLine[i] === 1 ||
      (world.building[i] !== BuildingKind.None && world.building[i] !== BuildingKind.Rubble);
    const dist = new Int32Array(n).fill(-1);
    const prev = new Int32Array(n).fill(-1);
    // Each tile is pushed at most once per neighbour, at either end.
    const deque = new Int32Array(10 * n);
    let head = 5 * n;
    let tail = 5 * n;
    // From one plant only: the others are conductors too, so every plant is joined to it.
    const first = world.building.findIndex((kind) => POWER_PLANT_IDS_SET.has(kind));
    if (first >= 0)
      for (const i of lotTiles(world, first)) {
        dist[i] = 0;
        deque[tail++] = i;
      }
    if (tail === head) return;
    const settled = new Uint8Array(n);
    while (head < tail) {
      const i = deque[head++]!;
      if (settled[i]) continue;
      settled[i] = 1;
      const x = i % w;
      const y = (i - x) / w;
      for (const d of NEIGHBOURS) {
        const nx = x + d.x;
        const ny = y + d.y;
        if (!this.inside(nx, ny)) continue;
        const j = ny * w + nx;
        if (settled[j]) continue;
        const cost = conductor(j) ? 0 : 1;
        const next = dist[i]! + cost;
        if (dist[j] === -1 || next < dist[j]!) {
          dist[j] = next;
          prev[j] = i;
          if (cost === 0) deque[--head] = j;
          else deque[tail++] = j;
        }
      }
    }
    // Trace each conductor back to the plants, laying a cable on every gap the path crosses.
    const done = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (!conductor(i) || dist[i]! <= 0) continue;
      for (let k = i; k >= 0 && !done[k] && dist[k]! > 0; k = prev[k]!) {
        done[k] = 1;
        if (!conductor(k)) world.powerCable[k] = 1;
      }
    }
  }
}

/** Building kinds of every power plant. */
const POWER_PLANT_IDS_SET = new Set<number>(
  (Object.keys(POWER_PLANT_TYPES) as PowerPlantId[]).map((id) => PLACEABLE_KINDS[id]),
);
