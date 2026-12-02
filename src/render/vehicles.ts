/**
 * Trains, buses, planes and the chaos monster (#47, #54, M5): decoration only (PRD §6.6,
 * decisions 30 and 33). They are drawn
 * from the main-thread mirror and never simulated individually, so they cannot affect the
 * simulation: nothing here writes to the mirror, and the worker never hears about them.
 *
 * Trains: each rail line between two Stations gets a number of trains that follows the line's
 * ridership from the sim, shuttling between its end Stations. They are moving depth-sorted objects,
 * re-keyed as they cross tiles, so they pass correctly under Bridges and Station canopies and in
 * front of or behind Buildings. A train on a Bridge deck is lifted onto it.
 *
 * Buses work the same way on the road network: each bus route (road tiles carrying bus riders,
 * between the road tiles beside two bus stops) runs buses in proportion to its riders.
 *
 * Road traffic: cars, vans, buses and motorbikes from the UK fleet (`fleet.ts`) drive back and
 * forth along routes wandering out from the roads that carry traffic, as many as the traffic calls
 * for. Motorways are always busy: about one vehicle per two motorway tiles, driving faster. Every road vehicle keeps to the left-hand lane, eases round corners and swings across the
 * road to turn round at a route's end. Fleet trains and every road vehicle face the way they go
 * (they were rendered heading four ways); the original two-car train is the same from both ends.
 *
 * Planes: an Airport has one plane that takes off down the runway, climbs away, and later comes in
 * to land. On the ground it is drawn just in front of the airport; in the air, above everything.
 *
 * The chaos monster is drawn where the simulation says it is, walking smoothly between tiles.
 */
import { Container, Graphics, Sprite, type Spritesheet } from 'pixi.js';
import { deckNetworkAt } from '../sim/networks';
import { controlAt, roadArms, TrafficControl } from '../sim/trafficControl';
import { BuildingKind, NEIGHBOURS, type World } from '../sim/world';
import type { DisasterInfo } from '../worker/protocol';
import type { TileMirror } from '../worker/mirror';
import { DECK_HEIGHT, liftAt, type ApproachTiles } from './bridges';
import { islandCentre, ringRadius } from './signals';
import { footprintKey, ObjectLayer, type DepthKey } from './depth';
import {
  fleetFrame,
  headingOf,
  leftOf,
  reverse,
  ROUTE_BUSES,
  TRAFFIC_ORDER,
  UK_TRAINS,
  type Heading,
  type RoadKind,
  type RoadVehicle,
} from './fleet';
import { MONSTER_FRAMES, PLANE_FRAME, trainFrame } from './frames';
import { rampDirection } from './ramps';
import type { MovingDrawable, ObjectLayerView } from './objects';
import { ViewTransform } from './orientation';
import { project, type ScreenRect } from './projection';

/** Monthly passengers one train carries: a line runs one train per this many riders. */
export const RIDERS_PER_TRAIN = 150;
/** At most one train per this many tiles of line, so trains never bunch up. */
export const TILES_PER_TRAIN = 6;
/** At most this many trains on the whole map, to hold the frame budget. */
export const MAX_TRAINS = 64;
/** Train speed in tiles per second, and how long it waits at each end Station. */
export const TRAIN_SPEED = 2.5;
export const TRAIN_DWELL_S = 1.5;

/** Monthly bus riders one bus carries on a route, and the spacing and cap as for trains. */
export const RIDERS_PER_BUS = 60;
export const TILES_PER_BUS = 5;
export const MAX_BUSES = 64;
export const BUS_SPEED = 1.8;
export const BUS_DWELL_S = 1;

/**
 * Road traffic: cars, vans, buses and motorbikes, in proportion to the traffic on the roads. Each
 * drives back and forth along its own route, in the left-hand lane, turning round at the ends.
 */
export const TRAFFIC_PER_VEHICLE = 40;
/** At most one vehicle per this many road tiles, and this many on the whole map. */
export const TILES_PER_VEHICLE = 4;
export const MAX_TRAFFIC = 96;
/** Motorway traffic: one vehicle per this many motorway tiles, and this many on the whole map. */
export const MOTORWAY_TILES_PER_VEHICLE = 2;
export const MAX_MOTORWAY_TRAFFIC = 96;
/** How much faster than on a road a vehicle drives on the motorway. */
export const MOTORWAY_SPEED_FACTOR = 1.6;
/** Longest route a vehicle drives, in tiles. */
export const TRAFFIC_ROUTE_TILES = 16;
/** How far left of the road's centre line a vehicle drives, in tiles (half a lane). */
export const LANE_OFFSET = 0.12;
/** Tiles per second by kind, and how long a vehicle takes to turn round at a route's end. */
export const TRAFFIC_SPEED: Readonly<Record<RoadKind, number>> = {
  car: 2.2,
  van: 2,
  bus: 1.7,
  motorbike: 2.6,
  /** About 20 km/h against a car's 50. */
  cycle: 0.9,
  /** A tractor on the road keeps to about 40 km/h. */
  tractor: 1.4,
};
export const TRAFFIC_DWELL_S = 0.8;

/**
 * Models trains take, in the order lines are planned: the five British trains first, so a city
 * with five trains running sees every one, then the original two-car unit.
 */
export const TRAIN_MODELS: readonly string[] = [...UK_TRAINS, 'train'];

type RailTiles = Pick<World, 'width' | 'height' | 'rail' | 'building' | 'ridership' | 'bridge'>;
type RouteTiles = Pick<
  World,
  'width' | 'height' | 'rail' | 'road' | 'building' | 'ridership' | 'busRiders' | 'bridge'
>;

/** A network the vehicles run on: which tiles are track, which are stops, and their riders. */
interface LineNetwork {
  isTrack(i: number): boolean;
  isStop(i: number): boolean;
  riders(i: number): number;
}

export interface RailLine {
  /** Tile indices from one end Station to the other, along the track. */
  readonly path: readonly number[];
  /** The line's ridership: the busiest track tile on it, in passengers a Month. */
  readonly riders: number;
}

/**
 * Every line that can run trains: in each connected piece of track with at least two Stations,
 * the path from its first Station (in index order) to the Station furthest from it.
 */
export function railLines(tiles: RailTiles): RailLine[] {
  const isStation = (i: number): boolean => tiles.building[i] === BuildingKind.Station;
  return networkLines(tiles, {
    isTrack: (i) => tiles.rail[i] === 1,
    isStop: isStation,
    riders: (i) => (isStation(i) ? 0 : tiles.ridership[i]!),
  });
}

/** True when road tile `i` is beside a bus stop (where buses stop). */
function besideBusStop(tiles: Pick<World, 'width' | 'height' | 'building'>, i: number): boolean {
  const { width, height } = tiles;
  const x = i % width;
  const y = (i - x) / width;
  return NEIGHBOURS.some((n) => {
    const nx = x + n.x;
    const ny = y + n.y;
    return (
      nx >= 0 &&
      ny >= 0 &&
      nx < width &&
      ny < height &&
      tiles.building[ny * width + nx] === BuildingKind.BusStop
    );
  });
}

/**
 * Every bus route: in each connected piece of road carrying bus riders, the path between the road
 * tiles beside its two furthest-apart bus stops.
 */
export function busLines(tiles: RouteTiles): RailLine[] {
  return networkLines(tiles, {
    isTrack: (i) => tiles.road[i] === 1 && (tiles.busRiders[i]! > 0 || besideBusStop(tiles, i)),
    isStop: (i) => tiles.road[i] === 1 && besideBusStop(tiles, i),
    riders: (i) => tiles.busRiders[i]!,
  });
}

function networkLines(tiles: Pick<World, 'width' | 'height'>, network: LineNetwork): RailLine[] {
  const { width, height } = tiles;
  const n = width * height;
  const component = new Int32Array(n).fill(-1);
  const distance = new Int32Array(n).fill(-1);
  const parent = new Int32Array(n).fill(-1);
  const lines: RailLine[] = [];
  const queue: number[] = [];
  const isStation = (i: number): boolean => network.isStop(i);
  const forNeighbours = (i: number, visit: (j: number) => void): void => {
    const x = i % width;
    const y = (i - x) / width;
    for (const nb of NEIGHBOURS) {
      const nx = x + nb.x;
      const ny = y + nb.y;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height) {
        const j = ny * width + nx;
        if (network.isTrack(j)) visit(j);
      }
    }
  };
  for (let start = 0; start < n; start++) {
    if (!network.isTrack(start) || component[start] !== -1) continue;
    // The connected piece of track, and its Stations.
    const id = lines.length + start;
    const stations: number[] = [];
    queue.length = 0;
    queue.push(start);
    component[start] = id;
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!;
      if (isStation(i)) stations.push(i);
      forNeighbours(i, (j) => {
        if (component[j] === -1) {
          component[j] = id;
          queue.push(j);
        }
      });
    }
    if (stations.length < 2) continue;
    stations.sort((a, b) => a - b);
    // Breadth-first from the first Station to find the furthest one.
    const from = stations[0]!;
    queue.length = 0;
    queue.push(from);
    distance[from] = 0;
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!;
      forNeighbours(i, (j) => {
        if (distance[j] === -1) {
          distance[j] = distance[i]! + 1;
          parent[j] = i;
          queue.push(j);
        }
      });
    }
    let to = stations[1]!;
    for (const s of stations) if (distance[s]! > distance[to]!) to = s;
    const path: number[] = [];
    for (let i = to; i !== -1; i = parent[i]!) path.push(i);
    path.reverse();
    let riders = 0;
    for (const i of path) if (network.riders(i) > riders) riders = network.riders(i);
    lines.push({ path, riders });
  }
  return lines;
}

/** How many trains a line runs: more with more riders, none without, never bunched up. */
export function trainCount(riders: number, pathLength: number): number {
  if (riders <= 0 || pathLength < 2) return 0;
  const wanted = Math.ceil(riders / RIDERS_PER_TRAIN);
  return Math.min(wanted, Math.max(1, Math.floor(pathLength / TILES_PER_TRAIN)));
}

export interface TrainPlan {
  readonly line: RailLine;
  /** Which of the line's trains this is (they are spaced evenly round the shuttle cycle). */
  readonly slot: number;
  readonly of: number;
}

/** Trains for every line, capped at `MAX_TRAINS` across the map (busiest lines first). */
export function planTrains(tiles: RailTiles): TrainPlan[] {
  const lines = railLines(tiles).sort((a, b) => b.riders - a.riders || a.path[0]! - b.path[0]!);
  const plans: TrainPlan[] = [];
  for (const line of lines) {
    const count = Math.min(trainCount(line.riders, line.path.length), MAX_TRAINS - plans.length);
    for (let slot = 0; slot < count; slot++) plans.push({ line, slot, of: count });
  }
  return plans;
}

/**
 * Where along its line (in tiles from the first Station, 0 to `length - 1`) a train is at time
 * `seconds`. Trains shuttle: wait, run to the far end, wait, run back.
 */
export function trainProgress(
  length: number,
  seconds: number,
  slot: number,
  of: number,
  speed: number = TRAIN_SPEED,
  dwell: number = TRAIN_DWELL_S,
): number {
  return shuttle(length, seconds, slot, of, speed, dwell).progress;
}

export interface Shuttle {
  /** Tiles along the path from its first tile. */
  readonly progress: number;
  /** +1 heading towards the path's end, -1 back towards its start. */
  readonly dir: 1 | -1;
  /**
   * How far through turning round it is: 0 just arrived (still facing the way it came), 1 settled
   * the new way. Always 1 while it is running.
   */
  readonly turn: number;
}

/** A vehicle shuttling along a path: wait (turning round), run to the far end, wait, run back. */
export function shuttle(
  length: number,
  seconds: number,
  slot: number,
  of: number,
  speed: number,
  dwell: number,
): Shuttle {
  const run = (length - 1) / speed;
  const cycle = 2 * (run + dwell);
  const t = (((seconds + (slot * cycle) / of) % cycle) + cycle) % cycle;
  if (t < dwell) return { progress: 0, dir: 1, turn: t / dwell };
  if (t < dwell + run) return { progress: (t - dwell) * speed, dir: 1, turn: 1 };
  if (t < 2 * dwell + run)
    return { progress: length - 1, dir: -1, turn: (t - dwell - run) / dwell };
  return { progress: length - 1 - (t - 2 * dwell - run) * speed, dir: -1, turn: 1 };
}

/** The way a shuttling vehicle faces: `forward` is its heading along the path. */
export function shuttleHeading(forward: Heading, state: Shuttle): Heading {
  const facing = state.dir > 0 ? forward : reverse(forward);
  return state.turn < 0.5 ? reverse(facing) : facing;
}

/** Buses for every route, capped at `MAX_BUSES` across the map (busiest routes first). */
export function planBuses(tiles: RouteTiles): TrainPlan[] {
  const lines = busLines(tiles).sort((a, b) => b.riders - a.riders || a.path[0]! - b.path[0]!);
  const plans: TrainPlan[] = [];
  for (const line of lines) {
    if (line.riders <= 0 || line.path.length < 2) continue;
    const wanted = Math.ceil(line.riders / RIDERS_PER_BUS);
    const cap = Math.max(1, Math.floor(line.path.length / TILES_PER_BUS));
    const count = Math.min(wanted, cap, MAX_BUSES - plans.length);
    for (let slot = 0; slot < count; slot++) plans.push({ line, slot, of: count });
  }
  return plans;
}

type TrafficTiles = Pick<World, 'width' | 'height' | 'road' | 'traffic'>;
type MotorwayTiles = Pick<World, 'width' | 'height' | 'road' | 'motorway'>;

export interface TrafficPlan {
  /** Road (or motorway) tiles the vehicle drives along, back and forth. */
  readonly path: readonly number[];
  /** The network it drives on (a road when not given). */
  readonly network?: 'road' | 'motorway';
  readonly model: RoadVehicle;
  /** Spreads vehicles round their shuttle cycles (as a train's slot of `of`). */
  readonly slot: number;
  readonly of: number;
}

/** How many vehicles the roads carry: more with more traffic, never crowded, capped. */
export function trafficCount(roadTiles: number, totalTraffic: number): number {
  if (roadTiles < 2 || totalTraffic <= 0) return 0;
  return Math.min(
    MAX_TRAFFIC,
    Math.floor(roadTiles / TILES_PER_VEHICLE),
    Math.ceil(totalTraffic / TRAFFIC_PER_VEHICLE),
  );
}

/** A small deterministic generator (mulberry32), so routes stay put while the roads do. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Routes for road traffic. Each vehicle starts on a road tile carrying traffic and wanders up to
 * `TRAFFIC_ROUTE_TILES` along the road without doubling back. Models are taken in
 * `TRAFFIC_ORDER`, so the first 40 vehicles are 40 different ones. Seeded by the vehicle's number
 * only, so a route changes only when the roads under it do.
 */
export function planTraffic(tiles: TrafficTiles): TrafficPlan[] {
  const { width, height, road, traffic } = tiles;
  const starts: number[] = [];
  let roadTiles = 0;
  let total = 0;
  for (let i = 0; i < road.length; i++) {
    if (road[i] !== 1) continue;
    roadTiles++;
    total += traffic[i]!;
    if (traffic[i]! > 0) starts.push(i);
  }
  const count = trafficCount(roadTiles, total);
  const plans: TrafficPlan[] = [];
  const onPath = new Set<number>();
  for (let n = 0; plans.length < count && n < count * 3; n++) {
    const rnd = random(0x9e3779b9 ^ Math.imul(n + 1, 0x85ebca6b));
    const path = [starts[Math.floor(rnd() * starts.length)]!];
    onPath.clear();
    onPath.add(path[0]!);
    while (path.length < TRAFFIC_ROUTE_TILES) {
      const at = path[path.length - 1]!;
      const x = at % width;
      const y = (at - x) / width;
      const next: number[] = [];
      for (const d of NEIGHBOURS) {
        const nx = x + d.x;
        const ny = y + d.y;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (road[j] === 1 && !onPath.has(j)) next.push(j);
      }
      if (next.length === 0) break;
      const j = next[Math.floor(rnd() * next.length)]!;
      path.push(j);
      onPath.add(j);
    }
    if (path.length < 3) continue;
    const model = TRAFFIC_ORDER[plans.length % TRAFFIC_ORDER.length]!;
    plans.push({ path, model, slot: Math.floor(rnd() * 997), of: 997 });
  }
  return plans;
}

/** Whether tile `i` is plain motorway (not a Junction or other road on it). */
function plainMotorway(tiles: MotorwayTiles, i: number): boolean {
  return tiles.motorway[i] === 1 && tiles.road[i] !== 1;
}

/** How many vehicles the motorways carry: always busy, capped. */
export function motorwayTrafficCount(motorwayTiles: number): number {
  if (motorwayTiles < 2) return 0;
  return Math.min(MAX_MOTORWAY_TRAFFIC, Math.floor(motorwayTiles / MOTORWAY_TILES_PER_VEHICLE));
}

/**
 * Routes for motorway traffic: each vehicle starts on a motorway tile and drives up to
 * `TRAFFIC_ROUTE_TILES` along its carriageway, keeping straight on where it can (so it does not
 * wander across onto the other carriageway). Models continue `TRAFFIC_ORDER` from `firstModel`.
 * Seeded by the vehicle's number only, as road traffic is.
 */
export function planMotorwayTraffic(tiles: MotorwayTiles, firstModel = 0): TrafficPlan[] {
  const { width, height } = tiles;
  const starts: number[] = [];
  for (let i = 0; i < tiles.motorway.length; i++) if (plainMotorway(tiles, i)) starts.push(i);
  const count = motorwayTrafficCount(starts.length);
  const plans: TrafficPlan[] = [];
  const onPath = new Set<number>();
  let modelIndex = firstModel;
  for (let n = 0; plans.length < count && n < count * 3; n++) {
    const rnd = random(0x51ed270b ^ Math.imul(n + 1, 0xc2b2ae35));
    const path = [starts[Math.floor(rnd() * starts.length)]!];
    onPath.clear();
    onPath.add(path[0]!);
    type Step = { readonly j: number; readonly d: { readonly x: number; readonly y: number } };
    let dir = null as Step['d'] | null;
    while (path.length < TRAFFIC_ROUTE_TILES) {
      const at = path[path.length - 1]!;
      const x = at % width;
      const y = (at - x) / width;
      const next: Step[] = [];
      for (const d of NEIGHBOURS) {
        const nx = x + d.x;
        const ny = y + d.y;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (plainMotorway(tiles, j) && !onPath.has(j)) next.push({ j, d });
      }
      if (next.length === 0) break;
      const going: Step['d'] | null = dir;
      // Straight on where the carriageway goes on; otherwise (and to set off) a way with more
      // motorway beyond it, so never across onto the other carriageway alongside.
      let pick = going ? next.find((c) => c.d.x === going.x && c.d.y === going.y) : undefined;
      if (!pick) {
        const along = next.filter((c) => {
          const bx = x + c.d.x * 2;
          const by = y + c.d.y * 2;
          return (
            bx >= 0 && by >= 0 && bx < width && by < height && plainMotorway(tiles, by * width + bx)
          );
        });
        pick = along[Math.floor(rnd() * along.length)];
      }
      if (!pick) break;
      path.push(pick.j);
      onPath.add(pick.j);
      dir = pick.d;
    }
    if (path.length < 3) continue;
    // No tractors or bicycles on the motorway: the next model in the order that may drive it.
    let model = TRAFFIC_ORDER[modelIndex++ % TRAFFIC_ORDER.length]!;
    while (model.kind === 'tractor' || model.kind === 'cycle')
      model = TRAFFIC_ORDER[modelIndex++ % TRAFFIC_ORDER.length]!;
    plans.push({ path, model, slot: Math.floor(rnd() * 997), of: 997, network: 'motorway' });
  }
  return plans;
}

/** The heading of step `k` to `k + 1` of a path, in view tiles (clamped to the path). */
function stepHeading(
  path: readonly number[],
  k: number,
  width: number,
  view: ViewTransform,
): Heading {
  const i = Math.min(Math.max(k, 0), path.length - 2);
  const a = path[i]!;
  const b = path[i + 1]!;
  const va = view.cell(a % width, Math.floor(a / width));
  const vb = view.cell(b % width, Math.floor(b / width));
  return headingOf(vb.x - va.x, vb.y - va.y);
}

/**
 * Where a road vehicle sits across the road, in view tiles from the centre line: `LANE_OFFSET` to
 * its left, eased round corners (half a tile either side of each bend) and swung across the road as
 * it turns round at a route's end.
 */
export function laneOffset(
  path: readonly number[],
  state: Shuttle,
  width: number,
  view: ViewTransform,
): { x: number; y: number } {
  const offset = (k: number): { x: number; y: number } => {
    const h = stepHeading(path, k, width, view);
    const left = leftOf(state.dir > 0 ? h : reverse(h));
    return { x: left.x * LANE_OFFSET, y: left.y * LANE_OFFSET };
  };
  const k = Math.min(Math.floor(state.progress), path.length - 1);
  const f = state.progress - k;
  const [p, q, w] =
    f < 0.5 ? [offset(k - 1), offset(k), 0.5 + f] : [offset(k), offset(k + 1), f - 0.5];
  const swing = 2 * state.turn - 1;
  return { x: (p.x + (q.x - p.x) * w) * swing, y: (p.y + (q.y - p.y) * w) * swing };
}

/**
 * Where a road vehicle at (x, y) (view tiles, the tile's middle at whole numbers) is drawn on a
 * roundabout whose road arms are `viewMask` (as seen in the view): pushed out from the island to
 * its ring (`ringRadius`), so a vehicle keeping left drives round it clockwise instead of across it.
 */
export function roundaboutRing(x: number, y: number, viewMask: number): { x: number; y: number } {
  const island = islandCentre(viewMask);
  const ix = Math.round(x) + island.x;
  const iy = Math.round(y) + island.y;
  const dx = x - ix;
  const dy = y - iy;
  const r = Math.hypot(dx, dy);
  const ring = ringRadius(viewMask);
  if (r >= ring) return { x, y };
  if (r < 1e-6) return { x: ix + ring, y: iy };
  return { x: ix + (dx / r) * ring, y: iy + (dy / r) * ring };
}

export interface TrainPose {
  /** Position of the train's centre, in view tiles (see `orientation.ts`). */
  readonly x: number;
  readonly y: number;
  /** Elevation of the ground under it (half a step up on a ramp's centre). */
  readonly z: number;
  /** Pixels it is lifted (onto a Bridge deck). */
  readonly lift: number;
  /** The axis it runs along on screen (in view tiles). */
  readonly axis: 'x' | 'y';
  /** The way it faces travelling towards the path's end, on screen. */
  readonly heading: Heading;
  /** Depth key: the front-most view tile it covers, on a deck or at ground level. */
  readonly key: DepthKey;
}

/** Where a train `progress` tiles along `path` is drawn in `view`. */
export function trainPose(
  tiles: RailTiles & Partial<Pick<World, 'elevation' | 'road' | 'motorway'>>,
  path: readonly number[],
  progress: number,
  network: 'rail' | 'road' | 'motorway' = 'rail',
  view: ViewTransform = new ViewTransform(0, tiles.width, tiles.height),
): TrainPose {
  const { width } = tiles;
  const k = Math.min(Math.max(Math.floor(progress), 0), path.length - 1);
  const k2 = Math.min(k + 1, path.length - 1);
  const f = progress - k;
  const a = path[k]!;
  const b = path[k2]!;
  const ax = a % width;
  const ay = (a - ax) / width;
  const bx = b % width;
  const by = (b - bx) / width;
  // Lifted onto a deck of its own network, and part way up the Approaches either side of it.
  const full = tiles.road && tiles.motorway && tiles.elevation ? (tiles as ApproachTiles) : null;
  const onDeck = (i: number): number =>
    full ? liftAt(full, i, network) : deckNetworkAt(tiles, i) === network ? DECK_HEIGHT : 0;
  const liftA = onDeck(a);
  const liftB = onDeck(b);
  const lift = liftA * (1 - f) + liftB * f;
  const prev = path[Math.max(k - 1, 0)]!;
  const axis = bx !== ax || (a === b && prev % width !== ax) ? 'x' : 'y';
  // The front-most of the two tiles on screen, in this view.
  const va = view.cell(ax, ay);
  const vb = view.cell(bx, by);
  const frontIsA = va.x + va.y >= vb.x + vb.y || f === 0;
  const front = frontIsA ? a : b;
  const { x: fx, y: fy } = frontIsA ? va : vb;
  const layer = liftA > 0 || liftB > 0 ? ObjectLayer.DeckVehicle : ObjectLayer.Vehicle;
  const z = surfaceAt(tiles, a, network) * (1 - f) + surfaceAt(tiles, b, network) * f;
  const fz = tiles.elevation?.[front] ?? 0;
  const centre = view.point(ax + (bx - ax) * f + 0.5, ay + (by - ay) * f + 0.5);
  const from = a === b ? prev : a;
  const to = a === b ? a : b;
  const vf = view.cell(from % width, Math.floor(from / width));
  const vt = view.cell(to % width, Math.floor(to / width));
  return {
    x: centre.x,
    y: centre.y,
    z,
    lift,
    axis: view.axis(axis),
    heading: headingOf(vt.x - vf.x, vt.y - vf.y),
    key: footprintKey({ x: fx, y: fy, w: 1, h: 1, z: fz, layer }),
  };
}

/** Height of the ground at the centre of tile `i`: half a step higher on a ramp. */
function surfaceAt(
  tiles: Pick<World, 'width' | 'height' | 'rail'> &
    Partial<Pick<World, 'elevation' | 'road' | 'motorway'>>,
  i: number,
  network: 'rail' | 'road' | 'motorway',
): number {
  const elevation = tiles.elevation;
  if (!elevation) return 0;
  const { width, height } = tiles;
  const layer =
    network === 'rail'
      ? tiles.rail
      : network === 'motorway'
        ? (tiles.motorway ?? tiles.rail)
        : (tiles.road ?? tiles.rail);
  const has = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && layer[y * width + x] === 1;
  const at = (x: number, y: number): number =>
    x >= 0 && y >= 0 && x < width && y < height ? elevation[y * width + x]! : 0;
  const x = i % width;
  const y = (i - x) / width;
  return elevation[i]! + (rampDirection(has, at, x, y) === null ? 0 : 0.5);
}

/** Plane cycle, in seconds: take-off roll and climb, away, approach and landing, gone. */
export const PLANE_CYCLE_S = 26;

export interface PlanePose {
  /** Logical position along the runway (y grows down the runway) and the runway's x. */
  readonly x: number;
  readonly y: number;
  /** Height above the ground in screen pixels; 0 on the runway. */
  readonly altitude: number;
  readonly alpha: number;
  readonly airborne: boolean;
}

/**
 * The plane over an Airport whose footprint is `x0, y0` to `x0 + w, y0 + h`. Its runway runs down
 * the airport's east side, along y.
 */
export function planePose(
  x0: number,
  y0: number,
  w: number,
  h: number,
  seconds: number,
): PlanePose | null {
  const t = ((seconds % PLANE_CYCLE_S) + PLANE_CYCLE_S) % PLANE_CYCLE_S;
  const x = x0 + w - 1.2;
  const start = y0 + 1;
  const liftOff = y0 + h * 0.65;
  if (t < 2) return { x, y: start, altitude: 0, alpha: 1, airborne: false };
  if (t < 10) {
    // Accelerate down the runway, lift off two thirds of the way, climb away and fade.
    const u = (t - 2) / 8;
    const y = start + u * u * (h * 2.2);
    const altitude = y > liftOff ? (y - liftOff) * 18 : 0;
    return { x, y, altitude, alpha: u > 0.8 ? (1 - u) * 5 : 1, airborne: altitude > 0 };
  }
  if (t < 14) return null;
  if (t < 22) {
    // Come in from behind the airport, touch down near the start and roll out.
    const u = (t - 14) / 8;
    const touchdown = y0 + 2;
    const y = y0 - h * 1.4 + u * (h * 1.4 + h * 0.6);
    const altitude = y < touchdown ? (touchdown - y) * 9 : 0;
    return { x, y, altitude, alpha: u < 0.15 ? u / 0.15 : 1, airborne: altitude > 0 };
  }
  // Taxi off the runway to the apron.
  const u = (t - 22) / 4;
  return { x: x - u * 1.5, y: y0 + h * 0.6, altitude: 0, alpha: 1 - u, airborne: false };
}

interface TrainSprite {
  readonly plan: TrainPlan;
  readonly moving: MovingDrawable;
  /** Fleet model (`train-steam`, `bus-double-red`, ...), or `train` for the two-car unit. */
  readonly model: string;
}

interface TrafficSprite {
  readonly plan: TrafficPlan;
  readonly moving: MovingDrawable;
}

/** Where the chaos monster is drawn, easing towards the tile the simulation puts it on. */
interface Monster {
  readonly moving: MovingDrawable;
  x: number;
  y: number;
}

/** How fast the monster's drawn position catches up with its tile, per second. */
const MONSTER_EASE = 4;

interface Plane {
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
  readonly sprite: Sprite;
  readonly shadow: Graphics;
  /** Set while it is on the ground, depth-sorted with the objects. */
  moving: MovingDrawable | null;
}

/** Re-plans at most this often while the map keeps changing. */
const REPLAN_MS = 500;

export class VehicleLayer {
  /** Planes in the air, drawn above every object. */
  readonly sky = new Container({ label: 'sky' });
  private readonly sheet: Spritesheet;
  private readonly mirror: TileMirror;
  private readonly objects: ObjectLayerView;
  private readonly view: ViewTransform;
  private trains: TrainSprite[] = [];
  private buses: TrainSprite[] = [];
  private traffic: TrafficSprite[] = [];
  private planes: Plane[] = [];
  private monster: Monster | null = null;
  private monsterTarget: { x: number; y: number } | null = null;
  private lastFrameMs = 0;
  private plannedVersion = -1;
  private lastPlan = -Infinity;

  constructor(
    sheet: Spritesheet,
    mirror: TileMirror,
    objects: ObjectLayerView,
    view: ViewTransform,
  ) {
    this.sheet = sheet;
    this.mirror = mirror;
    this.objects = objects;
    this.view = view;
    this.sky.eventMode = 'none';
  }

  get trainCount(): number {
    return this.trains.length;
  }

  get planeCount(): number {
    return this.planes.length;
  }

  get busCount(): number {
    return this.buses.length;
  }

  /** Road traffic: cars, vans, buses and motorbikes. */
  get trafficCount(): number {
    return this.traffic.length;
  }

  /** The fleet models on screen: every train, route bus and road vehicle. */
  get models(): string[] {
    return [
      ...this.trains.map((t) => t.model),
      ...this.buses.map((b) => b.model),
      ...this.traffic.map((t) => t.plan.model.id),
    ];
  }

  /** True while the chaos monster is drawn. */
  get monsterShown(): boolean {
    return this.monster !== null;
  }

  /** The disasters under way (from the simulation's stats): shows or hides the chaos monster. */
  setDisasters(disasters: readonly DisasterInfo[]): void {
    const monster = disasters.find((d) => d.type === 'monster' && d.phase === 'impact');
    this.monsterTarget = monster ? { x: monster.x, y: monster.y } : null;
    if (!monster && this.monster) {
      this.objects.removeMoving(this.monster.moving);
      this.monster.moving.sprite.destroy();
      this.monster = null;
    }
  }

  private replan(): void {
    for (const train of this.trains) {
      this.objects.removeMoving(train.moving);
      train.moving.sprite.destroy();
    }
    this.trains = planTrains(this.mirror.tiles).map((plan, n) => {
      const sprite = new Sprite(this.sheet.textures[trainFrame('x')]);
      const moving = this.objects.addMoving(sprite, footprintKey(ZERO), EMPTY_RECT);
      return { plan, moving, model: TRAIN_MODELS[n % TRAIN_MODELS.length]! };
    });
    for (const bus of this.buses) {
      this.objects.removeMoving(bus.moving);
      bus.moving.sprite.destroy();
    }
    this.buses = planBuses(this.mirror.tiles).map((plan, n) => {
      const sprite = new Sprite(this.sheet.textures[trainFrame('x')]);
      const moving = this.objects.addMoving(sprite, footprintKey(ZERO), EMPTY_RECT);
      return { plan, moving, model: ROUTE_BUSES[n % ROUTE_BUSES.length]! };
    });
    for (const car of this.traffic) {
      this.objects.removeMoving(car.moving);
      car.moving.sprite.destroy();
    }
    const roads = planTraffic(this.mirror.tiles);
    const motorways = planMotorwayTraffic(this.mirror.tiles, roads.length);
    this.traffic = [...roads, ...motorways].map((plan) => {
      const sprite = new Sprite(this.sheet.textures[trainFrame('x')]);
      const moving = this.objects.addMoving(sprite, footprintKey(ZERO), EMPTY_RECT);
      return { plan, moving };
    });
    for (const plane of this.planes) {
      if (plane.moving) this.objects.removeMoving(plane.moving);
      plane.sprite.destroy();
      plane.shadow.destroy();
    }
    this.planes = [];
    const tiles = this.mirror.tiles;
    for (let i = 0; i < tiles.building.length; i++) {
      if (tiles.building[i] !== BuildingKind.Airport || tiles.lot[i] !== i + 1) continue;
      const shadow = new Graphics().ellipse(0, 0, 22, 9).fill({ color: 0x1d2329, alpha: 0.25 });
      this.sky.addChild(shadow);
      this.planes.push({
        x0: i % tiles.width,
        y0: Math.floor(i / tiles.width),
        w: tiles.lotSize[i]!,
        h: tiles.lotDepth[i]!,
        // The plane is rendered from every side, so it points down the runway in every view.
        sprite: new Sprite(this.sheet.textures[this.view.frame(PLANE_FRAME)]),
        shadow,
        moving: null,
      });
    }
  }

  /** Moves every vehicle to where it is at `nowMs`. */
  update(nowMs: number, reducedMotion: boolean): void {
    if (this.mirror.version !== this.plannedVersion && nowMs - this.lastPlan >= REPLAN_MS) {
      this.plannedVersion = this.mirror.version;
      this.lastPlan = nowMs;
      this.replan();
    }
    // With reduced motion, vehicles hold still.
    const seconds = reducedMotion ? 0 : nowMs / 1000;
    const tiles = this.mirror.tiles;
    for (const { plan, moving, model } of this.trains) {
      const { path } = plan.line;
      const state = shuttle(path.length, seconds, plan.slot, plan.of, TRAIN_SPEED, TRAIN_DWELL_S);
      const pose = trainPose(tiles, path, state.progress, 'rail', this.view);
      const frame =
        model === 'train'
          ? trainFrame(pose.axis)
          : fleetFrame(model, shuttleHeading(pose.heading, state));
      this.place(moving, frame, pose);
    }
    for (const { plan, moving, model } of this.buses) {
      this.drive(
        moving,
        model,
        plan.line.path,
        plan.slot,
        plan.of,
        seconds,
        BUS_SPEED,
        BUS_DWELL_S,
      );
    }
    for (const { plan, moving } of this.traffic) {
      const network = plan.network ?? 'road';
      const speed =
        TRAFFIC_SPEED[plan.model.kind] * (network === 'motorway' ? MOTORWAY_SPEED_FACTOR : 1);
      this.drive(
        moving,
        plan.model.id,
        plan.path,
        plan.slot,
        plan.of,
        seconds,
        speed,
        TRAFFIC_DWELL_S,
        network,
      );
    }
    for (const plane of this.planes) this.updatePlane(plane, seconds);
    this.updateMonster(nowMs, reducedMotion);
    this.lastFrameMs = nowMs;
  }

  /** Moves a road vehicle along its path, in the left-hand lane, facing the way it goes. */
  private drive(
    moving: MovingDrawable,
    model: string,
    path: readonly number[],
    slot: number,
    of: number,
    seconds: number,
    speed: number,
    dwell: number,
    network: 'road' | 'motorway' = 'road',
  ): void {
    const tiles = this.mirror.tiles;
    const state = shuttle(path.length, seconds, slot, of, speed, dwell);
    const pose = trainPose(tiles, path, state.progress, network, this.view);
    const lane = laneOffset(path, state, tiles.width, this.view);
    let at = { x: pose.x + lane.x, y: pose.y + lane.y };
    // Round a roundabout's island rather than across it (ADR-0017).
    const vx = Math.round(at.x);
    const vy = Math.round(at.y);
    if (vx >= 0 && vy >= 0 && vx < this.view.width && vy < this.view.height) {
      const tile = this.view.logicalIndex(vx, vy);
      if (controlAt(tiles, tile) === TrafficControl.Roundabout) {
        const mask = this.view.mask(roadArms(tiles, tile));
        at = roundaboutRing(at.x, at.y, mask);
      }
    }
    this.place(moving, fleetFrame(model, shuttleHeading(pose.heading, state)), {
      ...pose,
      ...at,
    });
  }

  /** Draws a train or bus at its pose. */
  private place(moving: MovingDrawable, frame: string, pose: TrainPose): void {
    const texture = this.sheet.textures[frame]!;
    moving.sprite.texture = texture;
    moving.sprite.anchor.copyFrom(texture.defaultAnchor ?? { x: 0.5, y: 1 });
    const corner = project(pose.x + 0.5, pose.y + 0.5, pose.z);
    moving.sprite.position.set(corner.sx, corner.sy - pose.lift);
    this.objects.move(moving, pose.key, {
      x: corner.sx - texture.width / 2,
      y: corner.sy - pose.lift - texture.height,
      width: texture.width,
      height: texture.height,
    });
  }

  /** Walks the chaos monster towards its tile; it stands still under reduced motion. */
  private updateMonster(nowMs: number, reducedMotion: boolean): void {
    const target = this.monsterTarget;
    if (!target) return;
    if (!this.monster) {
      const sprite = new Sprite(this.sheet.textures[MONSTER_FRAMES[0]]);
      const moving = this.objects.addMoving(sprite, footprintKey(ZERO), EMPTY_RECT);
      this.monster = { moving, x: target.x, y: target.y };
    }
    const monster = this.monster;
    const dt = Math.min(0.25, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
    const ease = reducedMotion ? 1 : Math.min(1, dt * MONSTER_EASE);
    monster.x += (target.x - monster.x) * ease;
    monster.y += (target.y - monster.y) * ease;
    const frame = reducedMotion ? 0 : Math.floor(nowMs / 400) % MONSTER_FRAMES.length;
    const texture = this.sheet.textures[MONSTER_FRAMES[frame]!]!;
    const sprite = monster.moving.sprite;
    sprite.texture = texture;
    sprite.anchor.copyFrom(texture.defaultAnchor ?? { x: 0.5, y: 1 });
    const tx = Math.round(monster.x);
    const ty = Math.round(monster.y);
    const z = this.mirror.inBounds(tx, ty) ? this.mirror.elevationAt(tx, ty) : 0;
    // Anchored at the bottom corner of the tile-sized box round its centre, in this view.
    const centre = this.view.point(monster.x + 0.5, monster.y + 0.5);
    const corner = project(centre.x + 0.5, centre.y + 0.5, z);
    sprite.position.set(corner.sx, corner.sy);
    const cell = this.view.cell(tx, ty);
    this.objects.move(
      monster.moving,
      footprintKey({ x: cell.x, y: cell.y, w: 1, h: 1, z, layer: ObjectLayer.DeckVehicle }),
      {
        x: corner.sx - texture.width / 2,
        y: corner.sy - texture.height,
        width: texture.width,
        height: texture.height,
      },
    );
  }

  private updatePlane(plane: Plane, seconds: number): void {
    const pose = planePose(plane.x0, plane.y0, plane.w, plane.h, seconds);
    const { sprite, shadow } = plane;
    const onGround = pose !== null && !pose.airborne;
    if (onGround && !plane.moving) {
      sprite.removeFromParent();
      const front = footprintKey({
        ...this.view.rect(plane.x0, plane.y0, plane.w, plane.h),
        z: 0,
        layer: ObjectLayer.DeckVehicle,
      });
      plane.moving = this.objects.addMoving(sprite, front, EMPTY_RECT);
    } else if (!onGround && plane.moving) {
      this.objects.removeMoving(plane.moving);
      plane.moving = null;
      this.sky.addChild(sprite);
    } else if (!onGround && !sprite.parent) {
      this.sky.addChild(sprite);
    }
    sprite.visible = pose !== null;
    shadow.visible = pose !== null && pose.airborne;
    if (!pose) return;
    const z = this.mirror.elevationAt(plane.x0, plane.y0);
    const at = this.view.point(pose.x, pose.y);
    const ground = project(at.x + 0.5, at.y + 0.5, z);
    sprite.anchor.copyFrom(sprite.texture.defaultAnchor ?? { x: 0.5, y: 1 });
    sprite.position.set(ground.sx, ground.sy - pose.altitude);
    sprite.alpha = Math.max(0, Math.min(1, pose.alpha));
    const centre = project(at.x, at.y, z);
    shadow.position.set(centre.sx, centre.sy);
    shadow.alpha = Math.max(0, 1 - pose.altitude / 200) * sprite.alpha;
    if (plane.moving) {
      const { width, height } = sprite.texture;
      this.objects.move(plane.moving, plane.moving.key, {
        x: ground.sx - width / 2,
        y: ground.sy - height,
        width,
        height,
      });
    }
  }

  destroy(): void {
    for (const train of this.trains) this.objects.removeMoving(train.moving);
    for (const bus of this.buses) this.objects.removeMoving(bus.moving);
    for (const car of this.traffic) this.objects.removeMoving(car.moving);
    if (this.monster) this.objects.removeMoving(this.monster.moving);
    for (const plane of this.planes) if (plane.moving) this.objects.removeMoving(plane.moving);
    this.sky.destroy({ children: true });
  }
}

const ZERO = { x: 0, y: 0, w: 1, h: 1, z: 0, layer: ObjectLayer.Vehicle };
const EMPTY_RECT: ScreenRect = { x: 0, y: 0, width: 0, height: 0 };
