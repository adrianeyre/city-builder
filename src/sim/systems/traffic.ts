/**
 * Aggregate traffic (PRD §5.4, decisions 17, 30, 31 and 37): commuter and shopping trips assigned
 * to the road, bus, motorway and rail networks with flow fields, recomputed with the Layers at
 * every Month boundary. Integer maths over flat typed arrays, in a fixed order, so it is
 * deterministic.
 *
 * 1. Every residential Building sends `TRAFFIC.tripsPercent` of its residents to work and
 *    `TRAFFIC.shoppingTripsPercent` of them to the shops each Month. Each destination type (jobs,
 *    shops) gets its own flow field (decision 17).
 * 2. Trips start and end at the road tile nearest each Lot (within `ROAD_ACCESS_RANGE`, walking
 *    over land). Lots never take access from a motorway or from rail.
 * 3. One multi-source shortest-path search runs over a graph of four node sets: road tiles, rail
 *    tiles, motorway tiles and bus nodes (one per road tile). It starts from the access tile of
 *    every destination, so each node learns its cheapest way to the nearest one. Edges:
 *    - road to road, motorway to motorway, rail to rail and bus to bus between 4-neighbours, each
 *      with its own cost per tile (motorways and rail are faster than roads, buses a little);
 *    - road to motorway only at a Junction (a road tile beside a motorway);
 *    - road to rail only at a Station (a Station tile and a road tile beside it);
 *    - road to bus only at a bus stop (a road tile beside a stop), so a trip boards a bus at one
 *      stop and leaves at another when that is cheaper overall;
 *    - two more node sets for road and rail tunnels (ADR-0013), which run between 4-neighbours
 *      under the map and join the road or rail on the surface only at a Tunnel entrance, at the
 *      same cost per tile as the surface network.
 *    Flooded roads are closed.
 * 4. Each origin's trips follow the shortest-path tree to its destination. Flow is pushed down the
 *    tree in reverse settle order, so each pass costs one sweep of the network, however many trips
 *    there are.
 *
 * Incremental assignment (decision 37, improved in M5): the trips are loaded in
 * `TRAFFIC.assignmentIncrements` equal parts. Before each part, every road tile, Station and bus
 * stop that the parts so far would load past its capacity (scaled up to the whole Month) costs more
 * to use, so later parts spread onto other routes and modes. Every part runs from the same map in
 * the same Month, so the result never oscillates from one Month to the next.
 *
 * Road and motorway tiles get a load; the traffic Layer shows it as a percentage of the tile's
 * capacity (a Level crossing has less). A bus carries `BUS_STOP_TYPE.busOccupancy` riders, so bus
 * riders add one vehicle per bus load to each road tile they ride along. Rail tiles get
 * ridership, each Station counts the passengers boarding or leaving there, and so does each bus
 * stop.
 */
import { BUS_STOP_TYPE, NETWORK_TYPES, STATION_TYPE } from '../../data/transport';
import { ROAD_ACCESS_RANGE, TRAFFIC } from '../balance';
import { deckNetworkAt, isLevelCrossing } from '../networks';
import { controlCapacityBonus } from '../trafficControl';
import { portalTarget } from '../tunnels';
import { BuildingKind, NEIGHBOURS, Terrain, type World } from '../world';
import { lotResidents } from './buildings';

export interface TrafficResult {
  /** Trips a Month on each tile, per network (index = tile). */
  readonly roadLoad: Int32Array;
  readonly motorwayLoad: Int32Array;
  readonly railLoad: Int32Array;
  /** On each Station tile: passengers boarding or leaving there this Month. */
  readonly stationRiders: Int32Array;
  /** Bus passengers a Month riding along each road tile, and on each bus stop those boarding or leaving. */
  readonly busRiders: Int32Array;
  /** Trips that found a way to a job, and those that did not. */
  readonly routed: number;
  readonly unrouted: number;
}

interface Scratch {
  readonly nearestRoad: Int32Array;
  readonly accessDistance: Uint8Array;
  readonly queue: Int32Array;
  readonly dist: Int32Array;
  readonly parent: Int32Array;
  readonly settled: Uint8Array;
  readonly order: Int32Array;
  readonly flow: Int32Array;
  /** For each road tile beside a bus stop, the stop's index (-1 elsewhere). */
  readonly stopAt: Int32Array;
  /** Extra cost of each road tile, Station and bus stop in the current pass. */
  readonly roadPenalty: Int32Array;
  readonly stationPenalty: Int32Array;
  readonly stopPenalty: Int32Array;
  readonly result: TrafficResult;
}

const scratchByWorld = new WeakMap<World, Scratch>();

function scratchFor(world: World): Scratch {
  let scratch = scratchByWorld.get(world);
  if (!scratch) {
    const n = world.width * world.height;
    scratch = {
      nearestRoad: new Int32Array(n),
      accessDistance: new Uint8Array(n),
      queue: new Int32Array(n),
      dist: new Int32Array(NODE_SETS * n),
      parent: new Int32Array(NODE_SETS * n),
      settled: new Uint8Array(NODE_SETS * n),
      order: new Int32Array(NODE_SETS * n),
      flow: new Int32Array(NODE_SETS * n),
      stopAt: new Int32Array(n),
      roadPenalty: new Int32Array(n),
      stationPenalty: new Int32Array(n),
      stopPenalty: new Int32Array(n),
      result: {
        roadLoad: new Int32Array(n),
        motorwayLoad: new Int32Array(n),
        railLoad: new Int32Array(n),
        stationRiders: new Int32Array(n),
        busRiders: new Int32Array(n),
        routed: 0,
        unrouted: 0,
      },
    };
    scratchByWorld.set(world, scratch);
  }
  return scratch;
}

const UNREACHED = 255;
const INFINITE = 0x7fffffff;
/** Road, rail, motorway, bus, road tunnel and rail tunnel nodes. */
const NODE_SETS = 6;

/**
 * For every tile within `ROAD_ACCESS_RANGE` of a road (walking over land), the index of its
 * nearest road tile (-1 elsewhere). Ties go to the road met first in index order. Motorways and
 * rail are separate Layers, so they never give access.
 */
export function nearestRoads(
  world: World,
  out: Int32Array = new Int32Array(world.width * world.height),
  distance: Uint8Array = new Uint8Array(world.width * world.height),
  queue: Int32Array = new Int32Array(world.width * world.height),
): Int32Array {
  out.fill(-1);
  distance.fill(UNREACHED);
  const { width, height } = world;
  let head = 0;
  let tail = 0;
  for (let i = 0; i < out.length; i++) {
    if (world.road[i] !== 1 || world.flood[i] === 1) continue;
    out[i] = i;
    distance[i] = 0;
    queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++]!;
    const d = distance[i]!;
    if (d >= ROAD_ACCESS_RANGE) continue;
    const x = i % width;
    const y = (i - x) / width;
    for (const n of NEIGHBOURS) {
      const nx = x + n.x;
      const ny = y + n.y;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (distance[j] !== UNREACHED || world.terrain[j] === Terrain.Water) continue;
      distance[j] = d + 1;
      out[j] = out[i]!;
      queue[tail++] = j;
    }
  }
  return out;
}

/** The access road tile of the Lot whose origin is `origin`: the nearest road to any of its tiles. */
function lotAccess(world: World, scratch: Scratch, origin: number): number {
  const { nearestRoad, accessDistance } = scratch;
  const w = world.lotSize[origin]!;
  const h = world.lotDepth[origin]!;
  let best = -1;
  let bestDistance = UNREACHED;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const t = origin + dy * world.width + dx;
      if (nearestRoad[t]! >= 0 && accessDistance[t]! < bestDistance) {
        bestDistance = accessDistance[t]!;
        best = nearestRoad[t]!;
      }
    }
  }
  return best;
}

/**
 * Road capacity of tile `i`: lower on a Level crossing (decision 32), higher on a junction run by
 * traffic lights or a roundabout (ADR-0017).
 */
export function roadCapacity(world: World, i: number): number {
  const capacity = NETWORK_TYPES.road.capacity;
  if (isLevelCrossing(world, i))
    return Math.floor((capacity * TRAFFIC.levelCrossingCapacityPercent) / 100);
  const bonus = controlCapacityBonus(world, i);
  return bonus === 0 ? capacity : Math.floor((capacity * (100 + bonus)) / 100);
}

/** Load as a percentage of capacity, clamped to the traffic Layer's 0 to 255. */
export function congestion(load: number, capacity: number): number {
  const percent = Math.floor((load * 100) / capacity);
  return percent > 255 ? 255 : percent;
}

/** A binary min-heap of (distance, node) pairs, ordered by distance then node: deterministic. */
class NodeHeap {
  private readonly keys: number[] = [];
  private readonly span: number;

  constructor(span: number) {
    this.span = span;
  }

  get size(): number {
    return this.keys.length;
  }

  push(distance: number, node: number): void {
    const keys = this.keys;
    keys.push(distance * this.span + node);
    let k = keys.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (keys[p]! <= keys[k]!) break;
      const t = keys[p]!;
      keys[p] = keys[k]!;
      keys[k] = t;
      k = p;
    }
  }

  /** Pops the smallest pair, returned as its node; its distance is `Math.floor(key / span)`. */
  pop(): number {
    const keys = this.keys;
    const top = keys[0]!;
    const last = keys.pop()!;
    if (keys.length > 0) {
      keys[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < keys.length && keys[l]! < keys[m]!) m = l;
        if (r < keys.length && keys[r]! < keys[m]!) m = r;
        if (m === k) break;
        const t = keys[m]!;
        keys[m] = keys[k]!;
        keys[k] = t;
        k = m;
      }
    }
    return top % this.span;
  }
}

/**
 * Extra cost of using a crowded Station (or bus stop): nothing within capacity, then the transfer
 * cost again for every full capacity of overload, up to `TRAFFIC.maxCrowdingPenalty`.
 */
export function crowdingPenalty(
  riders: number,
  capacity: number,
  transferCost: number = TRAFFIC.stationTransferCost,
): number {
  if (riders <= capacity) return 0;
  const extra = Math.floor((transferCost * (riders - capacity)) / capacity);
  return Math.min(Math.max(extra, 1), TRAFFIC.maxCrowdingPenalty);
}

/**
 * Assigns every trip to the networks (see the module comment) in `TRAFFIC.assignmentIncrements`
 * parts. Before each part after the first, road tiles, Stations and bus stops that the parts so
 * far would load past capacity (scaled up to the whole Month) cost more, so later parts spread to
 * other routes and modes. `stationCapacity` can be lowered by tests.
 */
export function computeTraffic(
  world: World,
  stationCapacity: number = STATION_TYPE.capacity,
): TrafficResult {
  const scratch = scratchFor(world);
  const { result, roadPenalty, stationPenalty, stopPenalty } = scratch;
  result.roadLoad.fill(0);
  result.railLoad.fill(0);
  result.motorwayLoad.fill(0);
  result.stationRiders.fill(0);
  result.busRiders.fill(0);
  roadPenalty.fill(0);
  stationPenalty.fill(0);
  stopPenalty.fill(0);
  nearestRoads(world, scratch.nearestRoad, scratch.accessDistance, scratch.queue);
  findStops(world, scratch.stopAt);
  const parts = TRAFFIC.assignmentIncrements;
  let routed = 0;
  let unrouted = 0;
  for (let part = 0; part < parts; part++) {
    if (part > 0) setPenalties(world, scratch, part, parts, stationCapacity);
    for (const destination of DESTINATIONS) {
      const r = assignTrips(world, scratch, destination, part, parts);
      routed += r.routed;
      unrouted += r.unrouted;
    }
  }
  return { ...result, routed, unrouted };
}

const DESTINATIONS = ['jobs', 'shops'] as const;

/**
 * For each road tile beside a bus stop, the stop's index (the first stop in index order when it
 * touches more than one), else -1.
 */
function findStops(world: World, stopAt: Int32Array): void {
  stopAt.fill(-1);
  const { width, height } = world;
  for (let i = 0; i < stopAt.length; i++) {
    if (world.building[i] !== BuildingKind.BusStop) continue;
    const x = i % width;
    const y = (i - x) / width;
    for (const n of NEIGHBOURS) {
      const nx = x + n.x;
      const ny = y + n.y;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (world.road[j] === 1 && stopAt[j] === -1) stopAt[j] = i;
    }
  }
}

/** Loads after `done` of `parts` parts, scaled up to the whole Month. */
function projected(load: number, done: number, parts: number): number {
  return Math.floor((load * parts) / done);
}

/** Sets the extra costs for the next part from the loads of the parts so far. */
function setPenalties(
  world: World,
  scratch: Scratch,
  done: number,
  parts: number,
  stationCapacity: number,
): void {
  const { result, roadPenalty, stationPenalty, stopPenalty } = scratch;
  for (let i = 0; i < roadPenalty.length; i++) {
    const load = result.roadLoad[i]!;
    roadPenalty[i] =
      load === 0 ? 0 : congestionPenalty(projected(load, done, parts), roadCapacity(world, i));
    const kind = world.building[i];
    if (kind === BuildingKind.Station)
      stationPenalty[i] = crowdingPenalty(
        projected(result.stationRiders[i]!, done, parts),
        stationCapacity,
      );
    else if (kind === BuildingKind.BusStop)
      stopPenalty[i] = crowdingPenalty(
        projected(result.busRiders[i]!, done, parts),
        BUS_STOP_TYPE.capacity,
        TRAFFIC.busBoardCost,
      );
  }
}

/**
 * Extra cost of driving through a road tile loaded past its capacity: nothing within capacity,
 * then the road's step cost again for every full capacity of overload, up to
 * `TRAFFIC.maxCongestionPenalty`.
 */
export function congestionPenalty(load: number, capacity: number): number {
  if (load <= capacity) return 0;
  const extra = Math.floor((TRAFFIC.roadStepCost * (load - capacity)) / capacity);
  return Math.min(Math.max(extra, 1), TRAFFIC.maxCongestionPenalty);
}

/** Where a flow field's trips go: work (any job) or the shops (commercial Lots only). */
export type Destination = 'jobs' | 'shops';

/** Trips a Month from a home with this many residents to a destination type. */
export function tripsFrom(people: number, destination: Destination): number {
  const percent = destination === 'jobs' ? TRAFFIC.tripsPercent : TRAFFIC.shoppingTripsPercent;
  return Math.floor((people * percent) / 100);
}

/** This part's share of `trips`: the parts add up to exactly `trips`. */
export function partOf(trips: number, part: number, parts: number): number {
  return Math.floor((trips * (part + 1)) / parts) - Math.floor((trips * part) / parts);
}

/** True for road tiles a trip can drive through (flooded roads are closed). */
function openRoad(world: World, i: number): boolean {
  return world.road[i] === 1 && world.flood[i] === 0;
}

/**
 * Routes one part of one destination type's trips and adds their load to the scratch result.
 * Returns how many trips found a way and how many did not.
 */
function assignTrips(
  world: World,
  scratch: Scratch,
  destination: Destination,
  part: number,
  parts: number,
): { routed: number; unrouted: number } {
  const { dist, parent, settled, order, flow, stopAt, roadPenalty, stationPenalty, stopPenalty } =
    scratch;
  const { width, height } = world;
  const n = width * height;
  const RAIL = n;
  const MOTORWAY = 2 * n;
  const BUS = 3 * n;
  const ROAD_TUNNEL = 4 * n;
  const RAIL_TUNNEL = 5 * n;

  dist.fill(INFINITE);
  parent.fill(-1);
  settled.fill(0);
  flow.fill(0);
  const heap = new NodeHeap(NODE_SETS * n);

  // Sources: the access road tile of every destination (every job, or every shop).
  for (let origin = 0; origin < n; origin++) {
    if (world.lot[origin] !== origin + 1) continue;
    const kind = world.building[origin]!;
    const isDestination =
      kind === BuildingKind.Commercial ||
      (destination === 'jobs' && kind === BuildingKind.Industrial);
    if (!isDestination) continue;
    const access = lotAccess(world, scratch, origin);
    if (access < 0 || dist[access] === 0) continue;
    dist[access] = 0;
    heap.push(0, access);
  }

  const relax = (from: number, to: number, cost: number): void => {
    if (settled[to] === 1) return;
    const d = dist[from]! + cost;
    if (d < dist[to]! || (d === dist[to]! && from < parent[to]!)) {
      dist[to] = d;
      parent[to] = from;
      heap.push(d, to);
    }
  };

  let settledCount = 0;
  while (heap.size > 0) {
    const node = heap.pop();
    if (settled[node] === 1) continue;
    settled[node] = 1;
    order[settledCount++] = node;
    const tile = node % n;
    const x = tile % width;
    const y = (tile - x) / width;
    const set = Math.floor(node / n);
    // A Tunnel entrance on this tile joins its road and rail to the tunnels under the rock face.
    const portal = set <= 1 ? portalTarget(world, tile) : -1;
    if (portal >= 0) {
      if (set === 0 && world.roadTunnel[portal] === 1)
        relax(node, ROAD_TUNNEL + portal, TRAFFIC.roadStepCost);
      if (set === 1 && world.railTunnel[portal] === 1)
        relax(node, RAIL_TUNNEL + portal, TRAFFIC.railStepCost);
    }
    if (set === 0) {
      // A bus stop beside this road: board (or, searching backwards, leave) a bus here.
      const stop = stopAt[tile]!;
      if (stop >= 0) relax(node, BUS + tile, TRAFFIC.busBoardCost + stopPenalty[stop]!);
    } else if (set === 3) {
      const stop = stopAt[tile]!;
      if (stop >= 0) relax(node, tile, TRAFFIC.busBoardCost + stopPenalty[stop]!);
    }
    for (const nb of NEIGHBOURS) {
      const nx = x + nb.x;
      const ny = y + nb.y;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (set === 0) {
        if (openRoad(world, j)) relax(node, j, TRAFFIC.roadStepCost + roadPenalty[j]!);
        // A Junction links its road tile to the ground-level motorway beside it.
        if (
          world.junction[tile] === 1 &&
          world.motorway[j] === 1 &&
          deckNetworkAt(world, j) !== 'motorway'
        )
          relax(node, MOTORWAY + j, TRAFFIC.junctionCost);
        // A Station beside this road: board the train there.
        if (world.building[j] === BuildingKind.Station && world.rail[j] === 1)
          relax(node, RAIL + j, TRAFFIC.stationTransferCost + stationPenalty[j]!);
      } else if (set === 1) {
        if (world.rail[j] === 1) relax(node, RAIL + j, TRAFFIC.railStepCost);
        if (world.building[tile] === BuildingKind.Station && openRoad(world, j))
          relax(node, j, TRAFFIC.stationTransferCost + stationPenalty[tile]!);
      } else if (set === 2) {
        if (world.motorway[j] === 1) relax(node, MOTORWAY + j, TRAFFIC.motorwayStepCost);
        if (world.junction[j] === 1 && deckNetworkAt(world, tile) !== 'motorway')
          relax(node, j, TRAFFIC.junctionCost);
      } else if (set === 3) {
        // Buses share the road, so they slow down in the same jams.
        if (openRoad(world, j)) relax(node, BUS + j, TRAFFIC.busStepCost + roadPenalty[j]!);
      } else if (set === 4) {
        if (world.roadTunnel[j] === 1) relax(node, ROAD_TUNNEL + j, TRAFFIC.roadStepCost);
        // Out of the tunnel at an entrance cut into the rock face above this tile.
        if (portalTarget(world, j) === tile && openRoad(world, j))
          relax(node, j, TRAFFIC.roadStepCost + roadPenalty[j]!);
      } else {
        if (world.railTunnel[j] === 1) relax(node, RAIL_TUNNEL + j, TRAFFIC.railStepCost);
        if (portalTarget(world, j) === tile && world.rail[j] === 1)
          relax(node, RAIL + j, TRAFFIC.railStepCost);
      }
    }
  }

  // Origins: this part of each residential Lot's trips start at its access road tile.
  let routed = 0;
  let unrouted = 0;
  for (let origin = 0; origin < n; origin++) {
    if (world.lot[origin] !== origin + 1) continue;
    const kind = world.building[origin]!;
    if (kind !== BuildingKind.Residential) continue;
    const trips = partOf(tripsFrom(lotResidents(world, origin), destination), part, parts);
    if (trips === 0) continue;
    const access = lotAccess(world, scratch, origin);
    if (access < 0 || settled[access] === 0) {
      unrouted += trips;
      continue;
    }
    flow[access] = flow[access]! + trips;
    routed += trips;
  }

  // Push flow from the leaves of the shortest-path tree towards the destinations.
  const result = scratch.result;
  for (let k = settledCount - 1; k >= 0; k--) {
    const node = order[k]!;
    const p = parent[node]!;
    const f = flow[node]!;
    if (p < 0 || f === 0) continue;
    flow[p] = flow[p]! + f;
    const fromSet = Math.floor(node / n);
    const toSet = Math.floor(p / n);
    // Crossing between road and rail is a boarding or an alighting at the Station tile.
    if ((fromSet === 0 && toSet === 1) || (fromSet === 1 && toSet === 0)) {
      const station = fromSet === 1 ? node - RAIL : p - RAIL;
      result.stationRiders[station] = result.stationRiders[station]! + f;
    }
    // Crossing between road and bus is a boarding or an alighting at the bus stop.
    if ((fromSet === 0 && toSet === 3) || (fromSet === 3 && toSet === 0)) {
      const stop = stopAt[node % n]!;
      if (stop >= 0) result.busRiders[stop] = result.busRiders[stop]! + f;
    }
  }
  const occupancy = BUS_STOP_TYPE.busOccupancy;
  for (let i = 0; i < n; i++) {
    const bus = flow[BUS + i]!;
    // Riders on a bus add one vehicle per busload to the road.
    const buses = bus === 0 ? 0 : Math.floor((bus + occupancy - 1) / occupancy);
    result.roadLoad[i] = result.roadLoad[i]! + flow[i]! + buses;
    result.railLoad[i] = result.railLoad[i]! + flow[RAIL + i]!;
    result.motorwayLoad[i] = result.motorwayLoad[i]! + flow[MOTORWAY + i]!;
    if (world.road[i] === 1 && world.building[i] !== BuildingKind.BusStop)
      result.busRiders[i] = result.busRiders[i]! + bus;
  }
  return { routed, unrouted };
}
