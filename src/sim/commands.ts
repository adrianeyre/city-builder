/**
 * Commands: every player action is a serialisable Command applied to the simulation (PRD §6.3).
 * Applying a Command returns a Patch with the exact before/after values of every tile it changed,
 * which is what makes undo exact (ADR-0004) and what the worker turns into a diff.
 */
import { DISASTER_IDS, FLOOD, OUTAGE } from '../data/disasters';
import { POWER_PLANT_TYPES, WATER_PUMP_TYPES } from '../data/utilities';
import { BANKRUPTCY, COSTS, ELEVATION, FLAT_ELEVATION, TAX } from './balance';
import { startDisaster, type StartableDisaster } from './systems/disasters';
import {
  costOf,
  footprintOf,
  isPlaceableName,
  isPowerPlantId,
  isPowerPlantKind,
  isWaterPumpId,
  needsRoadAccess,
  PLACEABLE_KINDS,
  unlockPopulationOf,
  type PlaceableName,
} from './placeables';
import {
  BRIDGE_IDS,
  JUNCTION_TYPE,
  TRAFFIC_CONTROL_IDS,
  TRAFFIC_CONTROL_TYPES,
  type BridgeId,
  type TrafficControlId,
} from '../data/transport';
import {
  bridgeCode,
  bridgeTiles,
  deckNetworkAt,
  junctionProblem,
  NETWORK_LAYER,
  onGround,
  planNetwork,
  touchesMotorway,
  type NetworkId,
  type NetworkOptions,
} from './networks';
import { cityTotals } from './systems/buildings';
import {
  clearStrandedControls,
  CONTROL_CODE,
  TrafficControl,
  trafficControlProblem,
} from './trafficControl';
import { facedByPortal, hasTunnel, rockFaceDirection, tunnelEntranceProblem } from './tunnels';
import {
  BuildingKind,
  Density,
  GameMode,
  inBounds,
  isDensity,
  isZoneType,
  LAYER_NAMES,
  lotOrigin,
  lotTiles,
  NEIGHBOURS,
  Terrain,
  tileIndex,
  Zone,
  type Layer,
  type LayerName,
  type TilePos,
  type World,
  type WorldScalars,
  type ZoneType,
} from './world';

export { PLACEABLE_KINDS, type PlaceableName } from './placeables';

/** Options shared by the network tools: the Bridge type for gaps, and Level crossings. */
interface NetworkCommandOptions {
  /** Bridge type for water or flyover gaps (must belong to the network; default its cheapest). */
  readonly bridge?: BridgeId;
  /** Road and rail meet at Level crossings when true (the default), or bridge when false. */
  readonly levelCrossings?: boolean;
}

export interface PlaceRoadCommand extends NetworkCommandOptions {
  readonly type: 'placeRoad';
  /** Where the drag started. The road runs in a straight line along the dominant axis. */
  readonly from: TilePos;
  readonly to: TilePos;
}

/** Rail track, drawn like a road (Rail network, decision 30). */
export interface PlaceRailCommand extends NetworkCommandOptions {
  readonly type: 'placeRail';
  readonly from: TilePos;
  readonly to: TilePos;
}

/** A two-tile-wide motorway along the drag (Motorway network, decision 31). */
export interface PlaceMotorwayCommand extends NetworkCommandOptions {
  readonly type: 'placeMotorway';
  readonly from: TilePos;
  readonly to: TilePos;
}

/** A Junction: a slip road on a road tile beside a motorway. */
export interface PlaceJunctionCommand {
  readonly type: 'placeJunction';
  readonly at: TilePos;
}

/**
 * Traffic lights or a roundabout on a road junction (ADR-0017). Either replaces the other on a
 * junction that already has one.
 */
export interface PlaceTrafficControlCommand {
  readonly type: 'placeTrafficControl';
  readonly at: TilePos;
  readonly control: TrafficControlId;
}

export interface PlacePowerLineCommand {
  readonly type: 'placePowerLine';
  /** Drawn like a road: a straight line along the dominant axis of the drag. */
  readonly from: TilePos;
  readonly to: TilePos;
}

/**
 * An underground water pipe or power cable (ADR-0011), or a road or rail tunnel (ADR-0013), drawn
 * like a power line. They run under anything, so they never disturb the surface.
 */
export interface PlaceUndergroundCommand {
  readonly type: 'placeWaterPipe' | 'placePowerCable' | 'placeRoadTunnel' | 'placeRailTunnel';
  readonly from: TilePos;
  readonly to: TilePos;
}

export interface PaintZoneCommand {
  readonly type: 'paintZone';
  /** Opposite corners of the rectangle to zone. */
  readonly from: TilePos;
  readonly to: TilePos;
  readonly zone: ZoneType;
  /** Low (the default) or high density. */
  readonly density?: Density;
}

/** Sets the property tax rate (PRD §5.7), in whole percent. */
export interface SetTaxRateCommand {
  readonly type: 'setTaxRate';
  readonly rate: number;
}

export interface PlaceBuildingCommand {
  readonly type: 'placeBuilding';
  readonly kind: PlaceableName;
  /** Back (top) tile of the footprint. */
  readonly at: TilePos;
}

/**
 * A Tunnel entrance (ADR-0013): cut into the rock face beside a road or rail tile, it links the
 * network on that tile to the tunnel under the rock face.
 */
export interface PlaceTunnelPortalCommand {
  readonly type: 'placeTunnelPortal';
  readonly at: TilePos;
}

/** A flood wall, drawn like a power line: floods never pass it (PRD §5.8). */
export interface PlaceFloodWallCommand {
  readonly type: 'placeFloodWall';
  readonly from: TilePos;
  readonly to: TilePos;
}

/** Pays to repair a failed power plant at once (a power outage), instead of waiting. */
export interface RepairPlantCommand {
  readonly type: 'repairPlant';
  /** Any tile of the failed plant. */
  readonly at: TilePos;
}

/** Switches random disasters and the chaos monster on or off (the disasters menu). */
export interface SetOptionsCommand {
  readonly type: 'setOptions';
  readonly disasters: boolean;
  readonly monster: boolean;
}

/** Starts a disaster on purpose, from the disasters menu (PRD §5.8). */
export interface StartDisasterCommand {
  readonly type: 'startDisaster';
  readonly disaster: StartableDisaster;
}

export interface BulldozeCommand {
  readonly type: 'bulldoze';
  /** Opposite corners of the rectangle to clear. */
  readonly from: TilePos;
  readonly to: TilePos;
  /**
   * True in the underground view: clears only water pipes and power cables. Otherwise only the
   * surface is cleared, and what runs underneath stays.
   */
  readonly underground?: boolean;
}

/** Which way the terrain tools move the land: one Elevation step up or down. */
export type TerraformDirection = 'raise' | 'lower';

/**
 * Raises or lowers the land of a rectangle by one Elevation step (the terrain tools). Land lowered
 * below water level becomes Water, and raised Water becomes land at water level. Tiles that cannot
 * move (anything built, a bridge, the height limit, or a slope that would grow too steep) are
 * skipped, so the rest of the rectangle still moves.
 */
export interface TerraformCommand {
  readonly type: 'terraform';
  /** Opposite corners of the rectangle; a click is a one-tile rectangle. */
  readonly from: TilePos;
  readonly to: TilePos;
  readonly direction: TerraformDirection;
  /**
   * The rock face tool (ADR-0013): the land moves even where its slope to a neighbour grows
   * steeper than one step, so a single tile can rise as a sheer rock face, up to
   * `ELEVATION.maxRockSteps`.
   */
  readonly cliff?: boolean;
}

export type Command =
  | PlaceRoadCommand
  | PlaceRailCommand
  | PlaceMotorwayCommand
  | PlaceJunctionCommand
  | PlaceTrafficControlCommand
  | PlacePowerLineCommand
  | PlaceUndergroundCommand
  | PlaceTunnelPortalCommand
  | PaintZoneCommand
  | PlaceBuildingCommand
  | BulldozeCommand
  | SetTaxRateCommand
  | PlaceFloodWallCommand
  | RepairPlantCommand
  | StartDisasterCommand
  | SetOptionsCommand
  | TerraformCommand;
export type CommandType = Command['type'];

/** Values of every Layer for one tile, in `LAYER_NAMES` order. */
export type TileValues = readonly number[];

/**
 * The exact effect of a Command: which tiles changed, and their values before and after, plus the
 * city's funds and tax rate before and after (so undo refunds a Command's cost exactly).
 */
export interface Patch {
  readonly indices: readonly number[];
  readonly before: readonly TileValues[];
  readonly after: readonly TileValues[];
  /** Present when the Command changed the funds or the tax rate. */
  readonly scalars?: { readonly before: WorldScalars; readonly after: WorldScalars };
}

/** True when applying the Patch changed anything. */
export function patchChanges(patch: Patch): boolean {
  return patch.indices.length > 0 || patch.scalars !== undefined;
}

function scalarsOf(world: World): WorldScalars {
  return {
    funds: world.funds,
    taxRate: world.taxRate,
    state: JSON.stringify([world.nextDisasterId, world.disasters, world.options]),
  };
}

function sameScalars(a: WorldScalars, b: WorldScalars): boolean {
  return a.funds === b.funds && a.taxRate === b.taxRate && a.state === b.state;
}

/**
 * True once the city has gone bankrupt: its funds stayed negative for longer than the warning
 * stage allows (PRD §5.7). A bankrupt city accepts no more Commands. Never in Sandbox mode.
 */
export function isBankrupt(world: Pick<World, 'monthsInDebt' | 'mode'>): boolean {
  return world.mode !== GameMode.Sandbox && world.monthsInDebt > BANKRUPTCY.graceMonths;
}

export const EMPTY_PATCH: Patch = { indices: [], before: [], after: [] };

/**
 * Tiles of a straight road dragged from `from` towards `to`. The line keeps the axis along which
 * the drag moved furthest, so a diagonal drag still gives a straight road. Shared by the sim and
 * the drag preview so they always agree.
 */
export function roadLine(from: TilePos, to: TilePos): TilePos[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const alongX = Math.abs(dx) >= Math.abs(dy);
  const length = alongX ? Math.abs(dx) : Math.abs(dy);
  const step = (alongX ? dx : dy) < 0 ? -1 : 1;
  const tiles: TilePos[] = [];
  for (let i = 0; i <= length; i++) {
    tiles.push(alongX ? { x: from.x + i * step, y: from.y } : { x: from.x, y: from.y + i * step });
  }
  return tiles;
}

/** Every tile of the rectangle with corners `from` and `to` (inclusive), row by row. */
export function rectTiles(from: TilePos, to: TilePos): TilePos[] {
  const x0 = Math.min(from.x, to.x);
  const x1 = Math.max(from.x, to.x);
  const y0 = Math.min(from.y, to.y);
  const y1 = Math.max(from.y, to.y);
  const tiles: TilePos[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push({ x, y });
  return tiles;
}

function isOpenLand(world: World, i: number): boolean {
  return (
    world.terrain[i] !== Terrain.Water &&
    world.building[i] === BuildingKind.None &&
    world.floodWall[i] === 0
  );
}

/**
 * Roads may go at ground level on any in-bounds land tile without a Building or motorway (trees
 * are cleared). Water and motorways need a Bridge, which `planNetwork` adds along a drag.
 */
export function canPlaceRoad(world: World, x: number, y: number): boolean {
  if (!inBounds(world, x, y)) return false;
  const i = tileIndex(world, x, y);
  return isOpenLand(world, i) && world.motorway[i] === 0;
}

/** Power lines go where roads may, and may share a tile with a road or rail. */
export function canPlacePowerLine(world: World, x: number, y: number): boolean {
  return canPlaceRoad(world, x, y);
}

/** The underground Layer a pipe, cable or tunnel Command lays. */
export const UNDERGROUND_LAYER = {
  placeWaterPipe: 'waterPipe',
  placePowerCable: 'powerCable',
  placeRoadTunnel: 'roadTunnel',
  placeRailTunnel: 'railTunnel',
} as const satisfies Record<PlaceUndergroundCommand['type'], LayerName>;

/** Price per tile of each underground network. */
const UNDERGROUND_COST = {
  placeWaterPipe: COSTS.waterPipePerTile,
  placePowerCable: COSTS.powerCablePerTile,
  placeRoadTunnel: COSTS.roadTunnelPerTile,
  placeRailTunnel: COSTS.railTunnelPerTile,
} as const satisfies Record<PlaceUndergroundCommand['type'], number>;

/** What is already there, when a drag of an underground tool meets one of its own kind. */
const UNDERGROUND_ALREADY = {
  placeWaterPipe: 'A water pipe is already here',
  placePowerCable: 'A power cable is already here',
  placeRoadTunnel: 'A road tunnel is already here',
  placeRailTunnel: 'A rail tunnel is already here',
} as const satisfies Record<PlaceUndergroundCommand['type'], string>;

/**
 * Why an underground pipe, cable or tunnel cannot go on tile (x, y), or null when it can. They run
 * under anything on the map, so only the map's edge and one already there stop them.
 */
export function undergroundProblem(
  world: World,
  type: PlaceUndergroundCommand['type'],
  x: number,
  y: number,
): string | null {
  if (!inBounds(world, x, y)) return 'Off the map';
  const i = tileIndex(world, x, y);
  if (world[UNDERGROUND_LAYER[type]][i] === 1) return UNDERGROUND_ALREADY[type];
  return null;
}

/** Tiles of a pipe or cable drag that would get a new pipe or cable. */
export function undergroundTiles(
  world: World,
  type: PlaceUndergroundCommand['type'],
  from: TilePos,
  to: TilePos,
): number[] {
  const tiles: number[] = [];
  for (const { x, y } of roadLine(from, to))
    if (undergroundProblem(world, type, x, y) === null) tiles.push(tileIndex(world, x, y));
  return tiles;
}

/** True where a water pipe, power cable or tunnel runs under the tile. */
export function hasUnderground(world: World, i: number): boolean {
  return world.waterPipe[i] === 1 || world.powerCable[i] === 1 || hasTunnel(world, i);
}

/** Flood walls go on open land with no network, power line or Zone under them. */
export function canPlaceFloodWall(world: World, x: number, y: number): boolean {
  if (!inBounds(world, x, y)) return false;
  const i = tileIndex(world, x, y);
  return isOpenLand(world, i) && !hasAnyNetwork(world, i) && world.powerLine[i] === 0;
}

/** Tiles of a flood wall drag that would get a new wall. */
export function floodWallTiles(world: World, from: TilePos, to: TilePos): number[] {
  const tiles: number[] = [];
  for (const { x, y } of roadLine(from, to))
    if (canPlaceFloodWall(world, x, y)) tiles.push(tileIndex(world, x, y));
  return tiles;
}

/** True where any network (road, rail or motorway) or a Bridge is on the tile. */
export function hasAnyNetwork(world: World, i: number): boolean {
  return world.road[i] === 1 || world.rail[i] === 1 || world.motorway[i] === 1;
}

/** Zones may be painted on land that has no network, power line or Building. */
export function canZone(world: World, x: number, y: number): boolean {
  if (!inBounds(world, x, y)) return false;
  const i = tileIndex(world, x, y);
  return isOpenLand(world, i) && !hasAnyNetwork(world, i) && world.powerLine[i] === 0;
}

/** Tiles of a placeable Building's footprint with its back tile at `at`. */
export function buildingFootprint(kind: PlaceableName, at: TilePos): TilePos[] {
  const { w, h } = footprintOf(kind);
  return rectTiles(at, { x: at.x + w - 1, y: at.y + h - 1 });
}

/** True if a road tile touches a side of the `w` x `h` rectangle whose back tile is `at`. */
export function rectTouchesRoad(world: World, at: TilePos, w: number, h: number): boolean {
  const road = (x: number, y: number): boolean =>
    inBounds(world, x, y) && world.road[tileIndex(world, x, y)] === 1;
  for (let dx = 0; dx < w; dx++)
    if (road(at.x + dx, at.y - 1) || road(at.x + dx, at.y + h)) return true;
  for (let dy = 0; dy < h; dy++)
    if (road(at.x - 1, at.y + dy) || road(at.x + w, at.y + dy)) return true;
  return false;
}

/**
 * Why a Leisure venue, landmark or the Airport is still locked at this population, or null once
 * it is unlocked (and for every other placeable). Sandbox mode unlocks everything.
 */
export function lockedReason(
  kind: PlaceableName,
  population: number,
  mode: GameMode = GameMode.Standard,
): string | null {
  const unlockPopulation = unlockPopulationOf(kind);
  if (population >= unlockPopulation || mode === GameMode.Sandbox) return null;
  return `Unlocks at ${unlockPopulation.toLocaleString('en-GB')} residents`;
}

/** True when the city already has an Airport (there is one per city). */
export function hasAirport(world: World): boolean {
  const { building, lot } = world;
  for (let i = 0; i < building.length; i++)
    if (building[i] === BuildingKind.Airport && lot[i] === i + 1) return true;
  return false;
}

/** Why a Station cannot go on tile (x, y) of the track, or null when it can. */
function stationProblem(world: World, x: number, y: number): string | null {
  const i = tileIndex(world, x, y);
  if (!onGround(world, 'rail', i)) return 'Stations go on rail track';
  if (world.road[i] === 1 || world.motorway[i] === 1 || world.bridge[i] !== 0)
    return 'Stations need plain track, not a crossing or bridge';
  if (world.tunnelPortal[i] !== 0) return 'Stations cannot go on a tunnel entrance';
  // A Station sits on straight track: rail on two opposite sides at most.
  const rail = (dx: number, dy: number): boolean =>
    inBounds(world, x + dx, y + dy) && world.rail[tileIndex(world, x + dx, y + dy)] === 1;
  const alongX = rail(1, 0) || rail(-1, 0);
  const alongY = rail(0, 1) || rail(0, -1);
  if (alongX && alongY) return 'Stations need straight track, not a corner or junction';
  return null;
}

/** True where water can flow: a road, or an underground water pipe (ADR-0011). */
export function carriesWater(world: World, i: number): boolean {
  return world.road[i] === 1 || world.waterPipe[i] === 1;
}

/** True when a tile just outside the `w` x `h` rectangle at `at` (not diagonally) passes `test`. */
function rectBeside(
  world: World,
  at: TilePos,
  w: number,
  h: number,
  test: (i: number) => boolean,
): boolean {
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++)
      for (const n of NEIGHBOURS) {
        const x = at.x + dx + n.x;
        const y = at.y + dy + n.y;
        if (x >= at.x && x < at.x + w && y >= at.y && y < at.y + h) continue;
        if (inBounds(world, x, y) && test(tileIndex(world, x, y))) return true;
      }
  return false;
}

/** A Building's name in the middle of a sentence ("Nuclear power station" -> "nuclear power station"). */
function lowerName(name: string): string {
  return name.charAt(0).toLowerCase() + name.slice(1);
}

/**
 * Why a placeable Building cannot go at `at`, or null if it can. Leisure venues also need the
 * city's population; the main thread passes the latest figure, and the simulation counts it.
 */
export function placementProblem(
  world: World,
  kind: PlaceableName,
  at: TilePos,
  population?: number,
): string | null {
  if (unlockPopulationOf(kind) > 0 && world.mode !== GameMode.Sandbox) {
    const locked = lockedReason(kind, population ?? cityTotals(world).population);
    if (locked) return locked;
  }
  if (kind === 'airport' && hasAirport(world)) return 'Only one airport per city';
  const tiles = buildingFootprint(kind, at);
  const flatAt = inBounds(world, at.x, at.y) ? world.elevation[tileIndex(world, at.x, at.y)] : 0;
  for (const { x, y } of tiles) {
    if (!inBounds(world, x, y)) return 'Off the map';
    const i = tileIndex(world, x, y);
    if (world.terrain[i] === Terrain.Water) return 'Cannot build on water';
    if (world.flood[i] === 1) return 'The land is flooded';
    if (world.building[i] === BuildingKind.Rubble) return 'Clear the rubble first';
    if (world.building[i] !== BuildingKind.None) return 'Something is already built here';
    if (world.floodWall[i] === 1) return 'Clear the flood wall first';
    if (kind === 'station') {
      const problem = stationProblem(world, x, y);
      if (problem) return problem;
      continue;
    }
    if (hasAnyNetwork(world, i) || world.powerLine[i] === 1)
      return 'Clear the road, rail or power line first';
    if (world.elevation[i] !== flatAt)
      return kind === 'airport' ? 'The airport needs flat land' : 'Needs flat land';
  }
  if (isWaterPumpId(kind)) {
    const pump = WATER_PUMP_TYPES[kind];
    const { w, h } = pump.footprint;
    if (
      pump.source === 'surface' &&
      !rectBeside(world, at, w, h, (i) => world.terrain[i] === Terrain.Water)
    )
      return 'Water pumps must be next to water';
    if (
      !tiles.some(({ x, y }) => world.waterPipe[tileIndex(world, x, y)] === 1) &&
      !rectBeside(world, at, w, h, (j) => carriesWater(world, j))
    )
      return 'Water pumps must touch a road or a water pipe';
  }
  if (isPowerPlantId(kind)) {
    const plant = POWER_PLANT_TYPES[kind];
    const { w, h } = plant.footprint;
    if (plant.nearWater && !rectBeside(world, at, w, h, (i) => world.terrain[i] === Terrain.Water))
      return `A ${lowerName(plant.name)} must be next to water`;
  }
  if (needsRoadAccess(kind)) {
    const { w, h } = footprintOf(kind);
    if (!rectTouchesRoad(world, at, w, h)) return 'Needs a road along one side';
  }
  return null;
}

export function canPlaceBuilding(
  world: World,
  kind: PlaceableName,
  at: TilePos,
  population?: number,
): boolean {
  return placementProblem(world, kind, at, population) === null;
}

/** True if bulldozing this tile in the underground view would remove a pipe or cable. */
export function canBulldozeUnderground(world: World, x: number, y: number): boolean {
  return inBounds(world, x, y) && hasUnderground(world, tileIndex(world, x, y));
}

/** True if bulldozing this tile would change anything. */
export function canBulldoze(world: World, x: number, y: number): boolean {
  if (!inBounds(world, x, y)) return false;
  const i = tileIndex(world, x, y);
  return (
    hasAnyNetwork(world, i) ||
    world.powerLine[i] === 1 ||
    world.floodWall[i] === 1 ||
    world.building[i] !== BuildingKind.None ||
    world.zone[i] !== Zone.None ||
    world.terrain[i] === Terrain.Trees
  );
}

/**
 * Why the land of tile (x, y) cannot be moved one step `direction`, looking at that tile alone
 * (the slope to its neighbours is checked by `terraformPlan`), or null if it can. Only bare land
 * moves: zones and trees may be on it, but nothing built. Land lowered below water level floods
 * (see `floodsWhenLowered`), and raised Water fills in as land (see `fillsWhenRaised`).
 */
export function terraformTileProblem(
  world: World,
  x: number,
  y: number,
  direction: TerraformDirection,
  cliff = false,
): string | null {
  if (!inBounds(world, x, y)) return 'Off the map';
  const i = tileIndex(world, x, y);
  if (world.terrain[i] === Terrain.Water) {
    if (direction === 'lower') return 'Water cannot go any lower';
    // Pipes and cables run under water and stay; a bridge over it must go first.
    if (world.bridge[i] !== 0 || hasAnyNetwork(world, i)) return 'Clear the bridge first';
    return null;
  }
  if (world.flood[i] === 1) return 'The land is flooded';
  if (world.building[i] === BuildingKind.Rubble) return 'Clear the rubble first';
  if (world.building[i] !== BuildingKind.None) return 'Clear the building first';
  if (hasAnyNetwork(world, i) || world.bridge[i] !== 0)
    return 'Clear the road, rail or motorway first';
  if (world.powerLine[i] === 1) return 'Clear the power line first';
  if (world.floodWall[i] === 1) return 'Clear the flood wall first';
  if (facedByPortal(world, i)) return 'A tunnel entrance is cut into this rock face';
  const z = world.elevation[i]!;
  const highest = cliff ? ELEVATION.maxRockSteps : ELEVATION.maxSteps;
  if (direction === 'raise' && z >= FLAT_ELEVATION + highest)
    return `The land is as high as it goes (${highest} steps)`;
  return null;
}

/**
 * True when lowering tile `i` one step takes it below water level, so it becomes Water (at water
 * level) instead of land a step lower.
 */
export function floodsWhenLowered(world: World, i: number): boolean {
  return world.terrain[i] !== Terrain.Water && world.elevation[i]! <= FLAT_ELEVATION;
}

/**
 * True when raising tile `i` fills in Water: it becomes land (grass) at water level instead of
 * rising a step.
 */
export function fillsWhenRaised(world: World, i: number): boolean {
  return world.terrain[i] === Terrain.Water;
}

/** True when moving tile `i` one step `direction` changes its height (it stays land). */
function changesHeight(world: World, i: number, direction: TerraformDirection): boolean {
  return direction === 'lower' ? !floodsWhenLowered(world, i) : !fillsWhenRaised(world, i);
}

/** Most steps two neighbouring tiles may differ by (what `generateElevation` guarantees). */
const MAX_SLOPE = 1;

/** What a terrain drag would do: the tiles that move one step, and why each other tile cannot. */
export interface TerraformPlan {
  /** Tile indices that move, row by row. */
  readonly tiles: readonly number[];
  /** Why each tile of the rectangle that does not move cannot, by tile index. */
  readonly problems: ReadonlyMap<number, string>;
}

/**
 * The tiles of a terrain drag that move one step `direction`. The raise and lower tools keep
 * neighbouring tiles within one step of each other (as the terrain generator leaves them), so a
 * tile is left out when moving it would make a slope steeper than one step, and steeper than it
 * already was (a rock face may already stand beside it). The tiles of the rectangle move together,
 * so a whole plateau can be raised at once; leaving one out can make its neighbours too steep in
 * turn, so this repeats until nothing changes. The rock face tool (`cliff`) ignores the slope, so
 * every tile that can move does. Shared by the simulation and the preview.
 */
export function terraformPlan(
  world: World,
  from: TilePos,
  to: TilePos,
  direction: TerraformDirection,
  cliff = false,
): TerraformPlan {
  const problems = new Map<number, string>();
  const moving = new Set<number>();
  for (const { x, y } of rectTiles(from, to)) {
    if (!inBounds(world, x, y)) continue;
    const i = tileIndex(world, x, y);
    const problem = terraformTileProblem(world, x, y, direction, cliff);
    if (problem) problems.set(i, problem);
    else moving.add(i);
  }
  if (cliff) return { tiles: [...moving].sort((a, b) => a - b), problems };
  const step = direction === 'raise' ? 1 : -1;
  const steep =
    direction === 'raise'
      ? 'Too steep: raise the land around it first'
      : 'Too steep: lower the land around it first';
  // A tile that floods or fills in stays at water level, so only land that stays land changes
  // height.
  const after = (i: number): number =>
    world.elevation[i]! + (moving.has(i) && changesHeight(world, i, direction) ? step : 0);
  for (let changed = true; changed;) {
    changed = false;
    for (const i of [...moving]) {
      const x = i % world.width;
      const y = (i - x) / world.width;
      const z = after(i);
      const tooSteep = NEIGHBOURS.some((n) => {
        if (!inBounds(world, x + n.x, y + n.y)) return false;
        const j = tileIndex(world, x + n.x, y + n.y);
        const slope = Math.abs(after(j) - z);
        return slope > MAX_SLOPE && slope > Math.abs(world.elevation[j]! - world.elevation[i]!);
      });
      if (tooSteep) {
        moving.delete(i);
        problems.set(i, steep);
        changed = true;
      }
    }
  }
  return { tiles: [...moving].sort((a, b) => a - b), problems };
}

/** The world's Layers in `LAYER_NAMES` order, cached per world for the patch hot loops. */
const layerLists = new WeakMap<World, readonly Layer[]>();

function layersOf(world: World): readonly Layer[] {
  let layers = layerLists.get(world);
  if (!layers) {
    layers = LAYER_NAMES.map((name) => world[name]);
    layerLists.set(world, layers);
  }
  return layers;
}

function readTile(world: World, index: number): number[] {
  const layers = layersOf(world);
  const values = new Array<number>(layers.length);
  for (let l = 0; l < layers.length; l++) values[l] = layers[l]![index]!;
  return values;
}

function writeTile(world: World, index: number, values: TileValues): void {
  const layers = layersOf(world);
  for (let l = 0; l < layers.length; l++) layers[l]![index] = values[l]!;
}

/** Records tile values before a mutation and builds the Patch afterwards. */
class PatchRecorder {
  private readonly indices: number[] = [];
  private readonly before: number[][] = [];
  private readonly seen = new Set<number>();
  private readonly world: World;

  constructor(world: World) {
    this.world = world;
  }

  touch(index: number): void {
    if (this.seen.has(index)) return;
    this.seen.add(index);
    this.indices.push(index);
    this.before.push(readTile(this.world, index));
  }

  finish(): Patch {
    const indices: number[] = [];
    const before: TileValues[] = [];
    const after: TileValues[] = [];
    this.indices.forEach((index, i) => {
      const now = readTile(this.world, index);
      const was = this.before[i]!;
      if (now.some((value, layer) => value !== was[layer])) {
        indices.push(index);
        before.push(was);
        after.push(now);
      }
    });
    return { indices, before, after };
  }
}

function placePowerLine(world: World, from: TilePos, to: TilePos): Patch {
  const recorder = new PatchRecorder(world);
  for (const { x, y } of roadLine(from, to)) {
    if (!canPlacePowerLine(world, x, y)) continue;
    const i = tileIndex(world, x, y);
    recorder.touch(i);
    world.powerLine[i] = 1;
    world.zone[i] = Zone.None;
    world.density[i] = Density.Low;
    if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
  }
  return recorder.finish();
}

function placeUnderground(world: World, command: PlaceUndergroundCommand): Patch {
  const recorder = new PatchRecorder(world);
  const layer = world[UNDERGROUND_LAYER[command.type]];
  for (const i of undergroundTiles(world, command.type, command.from, command.to)) {
    recorder.touch(i);
    layer[i] = 1;
  }
  return recorder.finish();
}

/** Tiles of a rectangle with a water pipe or power cable under them. */
function undergroundSelection(world: World, from: TilePos, to: TilePos): number[] {
  const tiles: number[] = [];
  for (const { x, y } of rectTiles(from, to))
    if (canBulldozeUnderground(world, x, y)) tiles.push(tileIndex(world, x, y));
  return tiles;
}

function bulldozeUnderground(world: World, from: TilePos, to: TilePos): Patch {
  const recorder = new PatchRecorder(world);
  for (const i of undergroundSelection(world, from, to)) {
    recorder.touch(i);
    world.waterPipe[i] = 0;
    world.powerCable[i] = 0;
    world.roadTunnel[i] = 0;
    world.railTunnel[i] = 0;
  }
  return recorder.finish();
}

/** Cuts a Tunnel entrance into the rock face beside a road or rail tile (ADR-0013). */
function placeTunnelPortal(world: World, at: TilePos): Patch {
  if (tunnelEntranceProblem(world, at.x, at.y)) return EMPTY_PATCH;
  const recorder = new PatchRecorder(world);
  const i = tileIndex(world, at.x, at.y);
  recorder.touch(i);
  world.tunnelPortal[i] = rockFaceDirection(world, at.x, at.y) + 1;
  return recorder.finish();
}

/**
 * Lays a road, rail or motorway along a drag, with a Bridge over each gap that can be bridged.
 * Invalid tiles are skipped (as a road skips a Building), so the valid parts are still built.
 */
function placeFloodWall(world: World, from: TilePos, to: TilePos): Patch {
  const recorder = new PatchRecorder(world);
  for (const i of floodWallTiles(world, from, to)) {
    recorder.touch(i);
    world.floodWall[i] = 1;
    if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
  }
  return recorder.finish();
}

/** The origin of the failed power plant at `at`, or -1 when there is none there. */
export function failedPlantAt(world: World, at: TilePos): number {
  if (!inBounds(world, at.x, at.y)) return -1;
  const i = tileIndex(world, at.x, at.y);
  if (!isPowerPlantKind(world.building[i]!) || world.outage[i] !== 1) return -1;
  return lotOrigin(world, i);
}

/** Repairs a failed plant: its outage ends now, and the disaster moves on to recovery. */
function repairPlant(world: World, at: TilePos): Patch {
  const origin = failedPlantAt(world, at);
  if (origin < 0) return EMPTY_PATCH;
  const recorder = new PatchRecorder(world);
  for (const i of lotTiles(world, origin)) {
    recorder.touch(i);
    world.outage[i] = 0;
  }
  const x = origin % world.width;
  const y = (origin - x) / world.width;
  for (const d of world.disasters)
    if (d.type === 'outage' && d.phase === 'impact' && d.x === x && d.y === y) d.ticksLeft = 0;
  return recorder.finish();
}

function placeNetwork(
  world: World,
  network: NetworkId,
  from: TilePos,
  to: TilePos,
  options: NetworkOptions,
): Patch {
  const plan = planNetwork(world, network, from, to, options);
  const layer = NETWORK_LAYER[network];
  const code = bridgeCode(plan.bridgeType.id);
  const recorder = new PatchRecorder(world);
  const laid: number[] = [];
  for (const tile of plan.tiles) {
    if (!tile.valid || tile.existing) continue;
    const i = tileIndex(world, tile.x, tile.y);
    recorder.touch(i);
    laid.push(i);
    world[layer][i] = 1;
    world.zone[i] = Zone.None;
    world.density[i] = Density.Low;
    if (tile.bridge) world.bridge[i] = code;
    if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
  }
  // A speed camera whose straight road becomes a junction, or a control crossed by rail, goes.
  clearStrandedControls(world, laid, (i) => recorder.touch(i));
  return recorder.finish();
}

function placeTrafficControl(world: World, command: PlaceTrafficControlCommand): Patch {
  const { at, control } = command;
  if (trafficControlProblem(world, at.x, at.y, control)) return EMPTY_PATCH;
  const recorder = new PatchRecorder(world);
  const i = tileIndex(world, at.x, at.y);
  recorder.touch(i);
  world.trafficControl[i] = CONTROL_CODE[control];
  return recorder.finish();
}

function placeJunction(world: World, at: TilePos): Patch {
  if (junctionProblem(world, at.x, at.y)) return EMPTY_PATCH;
  const recorder = new PatchRecorder(world);
  const i = tileIndex(world, at.x, at.y);
  recorder.touch(i);
  world.junction[i] = 1;
  return recorder.finish();
}

/** Tiles a zone drag would change: zoneable tiles not already in that Zone at that density. */
export function zoneTilesToPaint(
  world: World,
  from: TilePos,
  to: TilePos,
  zone: ZoneType,
  density: Density = Density.Low,
): number[] {
  const tiles: number[] = [];
  for (const { x, y } of rectTiles(from, to)) {
    if (!canZone(world, x, y)) continue;
    const i = tileIndex(world, x, y);
    if (world.zone[i] !== zone || world.density[i] !== density) tiles.push(i);
  }
  return tiles;
}

function paintZone(world: World, command: PaintZoneCommand): Patch {
  const recorder = new PatchRecorder(world);
  const density = command.density ?? Density.Low;
  for (const i of zoneTilesToPaint(world, command.from, command.to, command.zone, density)) {
    recorder.touch(i);
    world.zone[i] = command.zone;
    world.density[i] = density;
  }
  return recorder.finish();
}

function placeBuilding(world: World, command: PlaceBuildingCommand): Patch {
  if (!canPlaceBuilding(world, command.kind, command.at)) return EMPTY_PATCH;
  const recorder = new PatchRecorder(world);
  const tiles = buildingFootprint(command.kind, command.at);
  const origin = tileIndex(world, command.at.x, command.at.y);
  const { w, h } = footprintOf(command.kind);
  for (const { x, y } of tiles) {
    const i = tileIndex(world, x, y);
    recorder.touch(i);
    world.building[i] = PLACEABLE_KINDS[command.kind];
    world.lot[i] = origin + 1;
    world.lotSize[i] = w;
    world.lotDepth[i] = h;
    world.zone[i] = Zone.None;
    world.density[i] = Density.Low;
    world.decay[i] = 0;
    if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
  }
  return recorder.finish();
}

/** Removes the whole Building on a Lot. Its tiles keep their Zone (PRD §5.2a). */
export function removeBuilding(world: World, origin: number, touch?: (i: number) => void): void {
  for (const i of lotTiles(world, origin)) {
    touch?.(i);
    world.building[i] = BuildingKind.None;
    world.lot[i] = 0;
    world.lotSize[i] = 0;
    world.lotDepth[i] = 0;
    world.decay[i] = 0;
    world.level[i] = 0;
    world.powered[i] = 0;
    world.watered[i] = 0;
    world.serviceLoad[i] = 0;
    world.fire[i] = 0;
    world.outage[i] = 0;
    world.busRiders[i] = 0;
  }
}

/** Removes a whole Bridge: its deck network and the `bridge` mark. What runs under it stays. */
function removeBridge(world: World, start: number, touch: (i: number) => void): void {
  const deck = deckNetworkAt(world, start);
  for (const i of bridgeTiles(world, start)) {
    touch(i);
    if (deck) world[NETWORK_LAYER[deck]][i] = 0;
    world.bridge[i] = 0;
  }
}

/** What a bulldoze rectangle removes: whole Buildings, whole Bridges and everything else. */
interface BulldozeSelection {
  readonly origins: ReadonlySet<number>;
  readonly bridges: ReadonlySet<number>;
  readonly empty: readonly number[];
}

function bulldozeSelection(world: World, from: TilePos, to: TilePos): BulldozeSelection {
  // Decide from the state before anything is removed: tiles that held a Building keep their Zone,
  // even when the rectangle covers the rest of the Lot. A Bridge goes first, as a whole, and the
  // network under it stays until it is bulldozed again.
  const origins = new Set<number>();
  const bridges = new Set<number>();
  const empty: number[] = [];
  for (const { x, y } of rectTiles(from, to)) {
    if (!canBulldoze(world, x, y)) continue;
    const i = tileIndex(world, x, y);
    if (world.building[i] !== BuildingKind.None) origins.add(lotOrigin(world, i));
    else if (world.bridge[i] !== 0) bridges.add(i);
    else empty.push(i);
  }
  return { origins, bridges, empty };
}

/**
 * The demolition cost of a bulldoze rectangle: every tile of each whole Building it removes, and
 * every other tile it clears (a whole Bridge counts each of its tiles once).
 */
export function bulldozeCost(world: World, from: TilePos, to: TilePos): number {
  const { origins, bridges, empty } = bulldozeSelection(world, from, to);
  let cost = empty.length * COSTS.clearPerTile;
  for (const origin of origins)
    cost += lotTiles(world, origin).length * COSTS.demolishBuildingPerTile;
  const counted = new Set<number>();
  for (const start of bridges) {
    if (counted.has(start)) continue;
    for (const i of bridgeTiles(world, start)) counted.add(i);
  }
  return cost + counted.size * COSTS.clearPerTile;
}

function bulldoze(world: World, command: BulldozeCommand): Patch {
  if (command.underground) return bulldozeUnderground(world, command.from, command.to);
  const recorder = new PatchRecorder(world);
  /** Every tile changed, so traffic controls beside them can be checked afterwards. */
  const changed = new Set<number>();
  const touch = (i: number): void => {
    recorder.touch(i);
    changed.add(i);
  };
  const { origins, bridges, empty } = bulldozeSelection(world, command.from, command.to);
  for (const origin of origins) removeBuilding(world, origin, touch);
  for (const i of bridges) if (world.bridge[i] !== 0) removeBridge(world, i, touch);
  const removedMotorway: number[] = [];
  for (const i of empty) {
    touch(i);
    if (world.motorway[i] === 1) removedMotorway.push(i);
    world.road[i] = 0;
    world.rail[i] = 0;
    world.motorway[i] = 0;
    world.junction[i] = 0;
    world.tunnelPortal[i] = 0;
    world.trafficControl[i] = TrafficControl.None;
    world.powerLine[i] = 0;
    world.floodWall[i] = 0;
    world.fire[i] = 0;
    world.zone[i] = Zone.None;
    world.density[i] = Density.Low;
    if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
  }
  // Traffic lights or a roundabout left with fewer than three roads meeting go with the road.
  clearStrandedControls(world, [...changed], (i) => recorder.touch(i));
  // A Junction left with no motorway beside it is removed with the motorway.
  for (const i of removedMotorway) {
    const x = i % world.width;
    const y = (i - x) / world.width;
    for (const n of NEIGHBOURS) {
      if (!inBounds(world, x + n.x, y + n.y)) continue;
      const j = tileIndex(world, x + n.x, y + n.y);
      if (world.junction[j] === 1 && !touchesMotorway(world, j)) {
        recorder.touch(j);
        world.junction[j] = 0;
      }
    }
  }
  return recorder.finish();
}

function terraform(world: World, command: TerraformCommand): Patch {
  const recorder = new PatchRecorder(world);
  const step = command.direction === 'raise' ? 1 : -1;
  const plan = terraformPlan(
    world,
    command.from,
    command.to,
    command.direction,
    command.cliff === true,
  );
  for (const i of plan.tiles) {
    recorder.touch(i);
    if (command.direction === 'lower' && floodsWhenLowered(world, i)) {
      // Dug below water level, the land floods: Water at water level, and no Zone on it.
      world.terrain[i] = Terrain.Water;
      world.zone[i] = Zone.None;
      world.density[i] = Density.Low;
      continue;
    }
    if (command.direction === 'raise' && fillsWhenRaised(world, i)) {
      // Filled in, the water becomes bare grass at water level, ready to build on.
      world.terrain[i] = Terrain.Grass;
      continue;
    }
    world.elevation[i] = world.elevation[i]! + step;
    // Earthworks clear the trees, as building does.
    if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
  }
  return recorder.finish();
}

/** The tax rate a `setTaxRate` Command asks for, kept within `TAX.minRate` to `TAX.maxRate`. */
export function clampTaxRate(rate: number): number {
  return Math.min(TAX.maxRate, Math.max(TAX.minRate, Math.trunc(rate)));
}

/**
 * The price of a Command on this world, before it is applied: what a drag or placement would cost
 * (PRD §4.1, M3). Only the parts that would actually be built count; a Command that changes
 * nothing costs nothing. Shared by the simulation and the HUD preview, so they always agree.
 */
export function commandCost(world: World, command: Command): number {
  switch (command.type) {
    case 'placeRoad':
    case 'placeRail':
    case 'placeMotorway': {
      const network = NETWORK_OF_COMMAND[command.type];
      return planNetwork(world, network, command.from, command.to, command).cost;
    }
    case 'placeJunction':
      return junctionProblem(world, command.at.x, command.at.y) ? 0 : JUNCTION_TYPE.cost;
    case 'placeTrafficControl':
      return trafficControlProblem(world, command.at.x, command.at.y, command.control)
        ? 0
        : TRAFFIC_CONTROL_TYPES[command.control].cost;
    case 'placePowerLine': {
      let tiles = 0;
      for (const { x, y } of roadLine(command.from, command.to))
        if (canPlacePowerLine(world, x, y) && world.powerLine[tileIndex(world, x, y)] === 0)
          tiles += 1;
      return tiles * COSTS.powerLinePerTile;
    }
    case 'placeTunnelPortal':
      return tunnelEntranceProblem(world, command.at.x, command.at.y) ? 0 : COSTS.tunnelPortal;
    case 'placeWaterPipe':
    case 'placePowerCable':
    case 'placeRoadTunnel':
    case 'placeRailTunnel':
      return (
        undergroundTiles(world, command.type, command.from, command.to).length *
        UNDERGROUND_COST[command.type]
      );
    case 'paintZone': {
      const density = command.density ?? Density.Low;
      const perTile = density === Density.High ? COSTS.highDensityZonePerTile : COSTS.zonePerTile;
      return (
        zoneTilesToPaint(world, command.from, command.to, command.zone, density).length * perTile
      );
    }
    case 'placeBuilding':
      return canPlaceBuilding(world, command.kind, command.at) ? costOf(command.kind) : 0;
    case 'bulldoze':
      return command.underground
        ? undergroundSelection(world, command.from, command.to).length * COSTS.clearPerTile
        : bulldozeCost(world, command.from, command.to);
    case 'placeFloodWall':
      return floodWallTiles(world, command.from, command.to).length * FLOOD.wallCostPerTile;
    case 'repairPlant':
      return failedPlantAt(world, command.at) >= 0 ? OUTAGE.repairCost : 0;
    case 'terraform':
      return (
        terraformPlan(world, command.from, command.to, command.direction, command.cliff === true)
          .tiles.length * COSTS.terraformPerTile
      );
    case 'setTaxRate':
    case 'startDisaster':
    case 'setOptions':
      return 0;
  }
}

/**
 * What applying the Command charges. Building is refused when the city cannot afford it, but
 * demolition never is: when the city cannot pay for it, it is free, so a city in trouble can
 * always cut its costs.
 */
export function chargeFor(world: World, command: Command): number | 'unaffordable' {
  // Sandbox: unlimited money, so nothing is charged.
  if (world.mode === GameMode.Sandbox) return 0;
  const cost = commandCost(world, command);
  if (cost === 0 || cost <= world.funds) return cost;
  return command.type === 'bulldoze' ? 0 : 'unaffordable';
}

const NETWORK_OF_COMMAND = {
  placeRoad: 'road',
  placeRail: 'rail',
  placeMotorway: 'motorway',
} as const satisfies Record<string, NetworkId>;

/**
 * Applies a Command to the world (mutating it) and returns its exact Patch. The Command's cost is
 * charged to the funds and recorded in the Patch. A Command the city cannot afford, and every
 * Command once the city is bankrupt, changes nothing.
 */
export function applyCommand(world: World, command: Command): Patch {
  if (isBankrupt(world)) return EMPTY_PATCH;
  const charge = chargeFor(world, command);
  if (charge === 'unaffordable') return EMPTY_PATCH;
  const before = scalarsOf(world);
  if (command.type === 'setTaxRate') world.taxRate = clampTaxRate(command.rate);
  const patch = applyTiles(world, command);
  if (patch.indices.length > 0) world.funds -= charge;
  const after = scalarsOf(world);
  if (sameScalars(before, after)) return patch;
  return { ...patch, scalars: { before, after } };
}

function applyTiles(world: World, command: Command): Patch {
  switch (command.type) {
    case 'setTaxRate':
      return EMPTY_PATCH;
    case 'placeRoad':
      return placeNetwork(world, 'road', command.from, command.to, command);
    case 'placeRail':
      return placeNetwork(world, 'rail', command.from, command.to, command);
    case 'placeMotorway':
      return placeNetwork(world, 'motorway', command.from, command.to, command);
    case 'placeJunction':
      return placeJunction(world, command.at);
    case 'placeTrafficControl':
      return placeTrafficControl(world, command);
    case 'placePowerLine':
      return placePowerLine(world, command.from, command.to);
    case 'placeWaterPipe':
    case 'placePowerCable':
    case 'placeRoadTunnel':
    case 'placeRailTunnel':
      return placeUnderground(world, command);
    case 'placeTunnelPortal':
      return placeTunnelPortal(world, command.at);
    case 'paintZone':
      return paintZone(world, command);
    case 'placeBuilding':
      return placeBuilding(world, command);
    case 'bulldoze':
      return bulldoze(world, command);
    case 'placeFloodWall':
      return placeFloodWall(world, command.from, command.to);
    case 'repairPlant':
      return repairPlant(world, command.at);
    case 'terraform':
      return terraform(world, command);
    case 'startDisaster':
      startDisaster(world, command.disaster);
      return EMPTY_PATCH;
    case 'setOptions':
      world.options = { disasters: command.disasters, monster: command.monster };
      return EMPTY_PATCH;
  }
}

/** Writes a Patch's `before` (undo) or `after` (redo) values back into the world. */
export function applyPatch(world: World, patch: Patch, side: 'before' | 'after'): void {
  const values = patch[side];
  patch.indices.forEach((index, i) => writeTile(world, index, values[i]!));
  if (patch.scalars) {
    const scalars = patch.scalars[side];
    world.funds = scalars.funds;
    world.taxRate = scalars.taxRate;
    const [nextId, disasters, options] = JSON.parse(scalars.state) as [
      number,
      World['disasters'],
      World['options'],
    ];
    world.nextDisasterId = nextId;
    world.disasters = disasters;
    world.options = options;
  }
}

function isTilePos(value: unknown): value is TilePos {
  if (typeof value !== 'object' || value === null) return false;
  const { x, y } = value as Record<string, unknown>;
  return Number.isSafeInteger(x) && Number.isSafeInteger(y);
}

/** Runtime check for Commands arriving over the worker boundary. */
export function isCommand(value: unknown): value is Command {
  if (typeof value !== 'object' || value === null) return false;
  const command = value as Record<string, unknown>;
  switch (command['type']) {
    case 'placeRoad':
    case 'placeRail':
    case 'placeMotorway':
      return (
        isTilePos(command['from']) &&
        isTilePos(command['to']) &&
        (command['bridge'] === undefined ||
          (typeof command['bridge'] === 'string' &&
            (BRIDGE_IDS as readonly string[]).includes(command['bridge']))) &&
        (command['levelCrossings'] === undefined || typeof command['levelCrossings'] === 'boolean')
      );
    case 'placeJunction':
    case 'placeTunnelPortal':
      return isTilePos(command['at']);
    case 'placeTrafficControl':
      return (
        isTilePos(command['at']) &&
        typeof command['control'] === 'string' &&
        (TRAFFIC_CONTROL_IDS as readonly string[]).includes(command['control'])
      );
    case 'placePowerLine':
    case 'placeFloodWall':
    case 'placeWaterPipe':
    case 'placePowerCable':
    case 'placeRoadTunnel':
    case 'placeRailTunnel':
      return isTilePos(command['from']) && isTilePos(command['to']);
    case 'bulldoze':
      return (
        isTilePos(command['from']) &&
        isTilePos(command['to']) &&
        (command['underground'] === undefined || typeof command['underground'] === 'boolean')
      );
    case 'repairPlant':
      return isTilePos(command['at']);
    case 'terraform':
      return (
        isTilePos(command['from']) &&
        isTilePos(command['to']) &&
        (command['direction'] === 'raise' || command['direction'] === 'lower') &&
        (command['cliff'] === undefined || typeof command['cliff'] === 'boolean')
      );
    case 'setOptions':
      return typeof command['disasters'] === 'boolean' && typeof command['monster'] === 'boolean';
    case 'startDisaster':
      return (
        typeof command['disaster'] === 'string' &&
        (DISASTER_IDS as readonly string[]).includes(command['disaster'])
      );
    case 'paintZone':
      return (
        isTilePos(command['from']) &&
        isTilePos(command['to']) &&
        isZoneType(command['zone']) &&
        (command['density'] === undefined || isDensity(command['density']))
      );
    case 'setTaxRate':
      return Number.isSafeInteger(command['rate']);
    case 'placeBuilding':
      return isPlaceableName(command['kind']) && isTilePos(command['at']);
    default:
      return false;
  }
}
