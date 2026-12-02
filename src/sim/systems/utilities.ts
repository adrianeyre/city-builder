/**
 * Power and water networks (PRD §5.5, ADR-0005), recomputed every Tick from the map.
 *
 * Power: plants (every kind in `src/data/utilities.ts`, each with its own capacity) feed power lines and the Buildings they touch, and a powered Building passes power
 * on to its neighbours. Each connected network shares its plants' supply. Consumers are served
 * nearest-first (breadth-first from the plants) until the supply runs out; the rest are unpowered,
 * which is a brownout, and an unpowered Building does not pass power on.
 *
 * Water: pumps touch a road or an underground water pipe, and feed the network of roads and pipes
 * they touch (ADR-0011). Surface pumps must also sit right beside water; ground pumps (boreholes,
 * wind pumps, water towers, rain tanks) need none. Water reaches every tile within
 * `ROAD_ACCESS_RANGE` of that network's roads and pipes. Capacity works as for power.
 *
 * Underground power cables conduct like power lines, and pass power on even under a Building that
 * has none.
 *
 * The `powered` and `watered` Layers hold the result. On a Building they say whether it is served.
 * On any other tile they are Coverage: whether a new Building growing there would be served, which
 * needs a connected network with spare capacity.
 *
 * Disasters (PRD §5.8): a failed power plant (an outage) supplies nothing, a flooded Building is
 * neither powered nor watered and passes no power on, and rubble carries nothing.
 *
 * Everything is integer maths over flat typed arrays, in a fixed order, so it is deterministic.
 */
import { PLANT_CAPACITY, PUMP_CAPACITY, waterPumpTypeOf } from '../placeables';
import { ROAD_ACCESS_RANGE } from '../balance';
import { BuildingKind, lotTiles, NEIGHBOURS, Terrain, type World } from '../world';
import { lotPowerUse, lotWaterUse } from './buildings';

export interface NetworkStats {
  /** Total capacity of every plant or pump. */
  readonly supply: number;
  /** Total use of every consuming Building, connected or not. */
  readonly demand: number;
  /** Consuming Buildings that are not served. */
  readonly unserved: number;
}

export interface UtilityStats {
  readonly power: NetworkStats;
  readonly water: NetworkStats;
}

/** Scratch buffers reused between Ticks, so a Tick does not allocate per tile. */
interface Scratch {
  readonly component: Int32Array;
  readonly roadComponent: Int32Array;
  readonly queue: Int32Array;
  readonly distance: Uint8Array;
  readonly seen: Uint8Array;
  readonly powered: Uint8Array;
  readonly watered: Uint8Array;
  /** Tiles power reached: powered ones, and cables passing power under an unpowered Building. */
  readonly live: Uint8Array;
}

const scratchByWorld = new WeakMap<World, Scratch>();

function scratchFor(world: World): Scratch {
  let scratch = scratchByWorld.get(world);
  if (!scratch) {
    const n = world.width * world.height;
    scratch = {
      component: new Int32Array(n),
      roadComponent: new Int32Array(n),
      queue: new Int32Array(n),
      distance: new Uint8Array(n),
      seen: new Uint8Array(n),
      powered: new Uint8Array(n),
      watered: new Uint8Array(n),
      live: new Uint8Array(n),
    };
    scratchByWorld.set(world, scratch);
  }
  return scratch;
}

/**
 * Writes the in-bounds 4-neighbours of tile `i` into `out`, in `NEIGHBOURS` order, and returns how
 * many there are. Hot loops use this with a reused buffer rather than a callback per tile.
 */
function neighbours(world: World, i: number, out: Int32Array): number {
  const { width, height } = world;
  const x = i % width;
  const y = (i - x) / width;
  let count = 0;
  for (const n of NEIGHBOURS) {
    const nx = x + n.x;
    const ny = y + n.y;
    if (nx >= 0 && ny >= 0 && nx < width && ny < height) out[count++] = ny * width + nx;
  }
  return count;
}

/** Neighbour buffer for loops that do not nest. */
const NB = new Int32Array(4);

const UNREACHED = 255;

/**
 * Steps from each tile to the nearest road tile, walking over land (255 beyond
 * `ROAD_ACCESS_RANGE`). When `component` is given, it receives the road-component label of the
 * nearest road tile (-1 where none is in range); ties go to the road met first in index order.
 */
export function roadDistances(
  world: World,
  out: Uint8Array = new Uint8Array(world.width * world.height),
  component?: Int32Array,
  roadComponent?: Int32Array,
  queue: Int32Array = new Int32Array(world.width * world.height),
): Uint8Array {
  return carrierDistances(world, false, out, component, roadComponent, queue);
}

/**
 * As `roadDistances`, but from every tile that carries water when `withPipes` is true: roads and
 * underground water pipes (ADR-0011).
 */
function carrierDistances(
  world: World,
  withPipes: boolean,
  out: Uint8Array,
  component: Int32Array | undefined,
  roadComponent: Int32Array | undefined,
  queue: Int32Array,
): Uint8Array {
  out.fill(UNREACHED);
  component?.fill(-1);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < out.length; i++) {
    if (world.road[i] !== 1 && !(withPipes && world.waterPipe[i] === 1)) continue;
    out[i] = 0;
    if (component && roadComponent) component[i] = roadComponent[i]!;
    queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++]!;
    const d = out[i]!;
    if (d >= ROAD_ACCESS_RANGE) continue;
    const count = neighbours(world, i, NB);
    for (let k = 0; k < count; k++) {
      const j = NB[k]!;
      if (out[j] !== UNREACHED || world.terrain[j] === Terrain.Water) continue;
      out[j] = d + 1;
      if (component) component[j] = component[i]!;
      queue[tail++] = j;
    }
  }
  return out;
}

export function hasRoadAccess(distances: Uint8Array, i: number): boolean {
  return distances[i]! <= ROAD_ACCESS_RANGE;
}

/** Union-find over small integer ids, used to join road networks through a shared pump. */
class DisjointSet {
  private readonly parent: number[] = [];

  add(): number {
    this.parent.push(this.parent.length);
    return this.parent.length - 1;
  }

  find(a: number): number {
    let root = a;
    while (this.parent[root] !== root) root = this.parent[root]!;
    while (this.parent[a] !== root) {
      const next = this.parent[a]!;
      this.parent[a] = root;
      a = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    // Keep the smaller id as the root, so the result does not depend on call order.
    if (ra < rb) this.parent[rb] = ra;
    else if (rb < ra) this.parent[ra] = rb;
  }
}

function isConductor(world: World, i: number): boolean {
  if (world.powerLine[i] === 1 || world.powerCable[i] === 1) return true;
  const kind = world.building[i]!;
  return kind !== BuildingKind.None && kind !== BuildingKind.Rubble;
}

/** True when a flood covers any tile of the Lot whose origin is `origin`. */
export function lotFlooded(world: World, origin: number): boolean {
  if (world.flood[origin] === 1) return true;
  const w = world.lotSize[origin]!;
  const h = world.lotDepth[origin]!;
  if (w * h === 1) return false;
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++)
      if (world.flood[origin + dy * world.width + dx] === 1) return true;
  return false;
}

function computePower(world: World, scratch: Scratch): NetworkStats {
  const { component, queue, seen, powered, live } = scratch;
  const n = world.width * world.height;
  component.fill(-1);
  seen.fill(0);
  powered.fill(0);
  live.fill(0);
  let totalSupply = 0;
  let totalDemand = 0;
  let unserved = 0;
  const spare: boolean[] = [];

  for (let start = 0; start < n; start++) {
    if (PLANT_CAPACITY[world.building[start]!] === 0 || component[start] !== -1) continue;
    // 1. Label every conductor connected to this plant: one physical network, whose supply is the
    // capacity of all of its plants.
    const id = spare.length;
    let supply = 0;
    const plantTiles: number[] = [];
    let head = 0;
    let tail = 0;
    component[start] = id;
    queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++]!;
      const capacity = PLANT_CAPACITY[world.building[i]!]!;
      if (capacity > 0) {
        plantTiles.push(i);
        if (world.lot[i] === i + 1 && world.outage[i] === 0 && !lotFlooded(world, i))
          supply += capacity;
      }
      const count = neighbours(world, i, NB);
      for (let k = 0; k < count; k++) {
        const j = NB[k]!;
        if (component[j] === -1 && isConductor(world, j)) {
          component[j] = id;
          queue[tail++] = j;
        }
      }
    }
    totalSupply += supply;

    // 2. Spread power breadth-first from all of the plants at once. Power passes along lines and
    // through powered Buildings only: each Building is served when power first reaches it, if
    // supply remains, and otherwise stays dark and does not pass power on (a brownout).
    let remaining = supply;
    head = 0;
    tail = 0;
    plantTiles.sort((a, b) => a - b);
    for (const i of plantTiles) {
      powered[i] = 1;
      live[i] = 1;
      queue[tail++] = i;
    }
    while (head < tail) {
      const i = queue[head++]!;
      const count = neighbours(world, i, NB);
      for (let k = 0; k < count; k++) {
        const j = NB[k]!;
        if (component[j] !== id || live[j] === 1) continue;
        if (world.building[j] === BuildingKind.None) {
          powered[j] = 1; // a power line or cable
          live[j] = 1;
          queue[tail++] = j;
          continue;
        }
        const origin = world.lot[j]! - 1;
        if (seen[origin] === 0) {
          seen[origin] = 1;
          const use = lotPowerUse(world, origin);
          if (!lotFlooded(world, origin) && use <= remaining) {
            remaining -= use;
            for (const t of lotTileIndices(world, origin)) {
              powered[t] = 1;
              live[t] = 1;
              queue[tail++] = t;
            }
            continue;
          }
        }
        // A cable passes power on under a Building that has none (ADR-0011).
        if (world.powerCable[j] === 1 && powered[j] === 0) {
          live[j] = 1;
          queue[tail++] = j;
        }
      }
    }
    spare.push(remaining > 0);
  }

  for (let i = 0; i < n; i++) {
    const kind = world.building[i]!;
    if (kind !== BuildingKind.None) {
      if (world.lot[i] === i + 1 && PLANT_CAPACITY[kind] === 0) {
        const use = lotPowerUse(world, i);
        totalDemand += use;
        if (use > 0 && powered[i] === 0) unserved += 1;
      }
    } else if (world.powerLine[i] === 0 && world.terrain[i] !== Terrain.Water) {
      // Coverage: a new Building here would join a neighbouring live network with power to spare,
      // or the live cable under it.
      const own = component[i]!;
      let covered = world.powerCable[i] === 1 && own >= 0 && spare[own] && live[i] === 1 ? 1 : 0;
      const count = neighbours(world, i, NB);
      for (let k = 0; k < count; k++) {
        const j = NB[k]!;
        const c = component[j]!;
        if (c >= 0 && spare[c] && live[j] === 1 && isConductor(world, j)) covered = 1;
      }
      powered[i] = covered;
    }
  }
  return { supply: totalSupply, demand: totalDemand, unserved };
}

function markLot(world: World, origin: number, layer: Uint8Array): void {
  for (const t of lotTiles(world, origin)) layer[t] = 1;
}

function computeWater(world: World, scratch: Scratch): NetworkStats {
  const { component, roadComponent, queue, distance, watered } = scratch;
  const n = world.width * world.height;
  watered.fill(0);

  // Label each connected network of water carriers: roads, and underground pipes (ADR-0011),
  // which join any road or pipe beside them.
  roadComponent.fill(-1);
  const sets = new DisjointSet();
  for (let start = 0; start < n; start++) {
    if (!carries(world, start) || roadComponent[start] !== -1) continue;
    const id = sets.add();
    let head = 0;
    let tail = 0;
    roadComponent[start] = id;
    queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++]!;
      const count = neighbours(world, i, NB);
      for (let k = 0; k < count; k++) {
        const j = NB[k]!;
        if (roadComponent[j] === -1 && carries(world, j)) {
          roadComponent[j] = id;
          queue[tail++] = j;
        }
      }
    }
  }

  // Pumps feed (and join) the networks they touch, or the pipes under them. Surface pumps must also
  // be right beside water; ground pumps (wells, wind pumps, rain tanks) go anywhere.
  const supplyOf = new Map<number, number>();
  let totalSupply = 0;
  const pumpNetworks: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (PUMP_CAPACITY[world.building[i]!] === 0 || world.lot[i] !== i + 1) continue;
    const pump = waterPumpTypeOf(world.building[i]!)!;
    if (lotFlooded(world, i)) continue;
    totalSupply += pump.capacity;
    let nextToWater = false;
    const touching: number[] = [];
    for (const t of lotTileIndices(world, i)) {
      if (roadComponent[t]! >= 0) touching.push(roadComponent[t]!);
      const count = neighbours(world, t, NB);
      for (let k = 0; k < count; k++) {
        const j = NB[k]!;
        if (world.lot[j] === i + 1) continue;
        if (world.terrain[j] === Terrain.Water) nextToWater = true;
        if (roadComponent[j]! >= 0) touching.push(roadComponent[j]!);
      }
    }
    if ((pump.source === 'surface' && !nextToWater) || touching.length === 0) continue;
    for (const c of touching) sets.union(touching[0]!, c);
    pumpNetworks.push([pump.capacity, touching[0]!]);
  }
  for (const [capacity, c] of pumpNetworks) {
    const root = sets.find(c);
    supplyOf.set(root, (supplyOf.get(root) ?? 0) + capacity);
  }
  for (let i = 0; i < n; i++)
    if (roadComponent[i]! >= 0) roadComponent[i] = sets.find(roadComponent[i]!);

  // Which network (if any) serves each tile, and how far away its road is.
  carrierDistances(world, true, distance, component, roadComponent, queue);

  // Consumers in a deterministic order: nearest to their road first, then by position.
  const consumers: { origin: number; network: number; distance: number }[] = [];
  let totalDemand = 0;
  for (let i = 0; i < n; i++) {
    if (world.lot[i] !== i + 1) continue;
    const use = lotWaterUse(world, i);
    if (use === 0) continue;
    totalDemand += use;
    if (lotFlooded(world, i)) {
      consumers.push({ origin: i, network: -1, distance: UNREACHED });
      continue;
    }
    let best = UNREACHED;
    let network = -1;
    for (const t of lotTileIndices(world, i)) {
      if (distance[t]! < best) {
        best = distance[t]!;
        network = component[t]!;
      }
    }
    consumers.push({ origin: i, network, distance: best });
  }
  consumers.sort((a, b) => a.distance - b.distance || a.origin - b.origin);

  const remaining = new Map(supplyOf);
  let unserved = 0;
  for (const { origin, network } of consumers) {
    const left = network >= 0 ? (remaining.get(network) ?? 0) : 0;
    const use = lotWaterUse(world, origin);
    if (use <= left) {
      remaining.set(network, left - use);
      markLot(world, origin, watered);
    } else {
      unserved += 1;
    }
  }

  for (let i = 0; i < n; i++) {
    const kind = world.building[i]!;
    if (kind === BuildingKind.None) {
      const network = component[i]!;
      watered[i] = network >= 0 && (remaining.get(network) ?? 0) > 0 ? 1 : 0;
    } else if (PUMP_CAPACITY[kind] !== 0) {
      watered[i] = 1;
    } else if (PLANT_CAPACITY[kind] !== 0) {
      watered[i] = 0;
    }
  }
  return { supply: totalSupply, demand: totalDemand, unserved };
}

/** True where water can flow: a road or an underground water pipe. */
function carries(world: World, i: number): boolean {
  return world.road[i] === 1 || world.waterPipe[i] === 1;
}

function lotTileIndices(world: World, origin: number): number[] {
  return lotTiles(world, origin);
}

/**
 * Recomputes the `powered` and `watered` Layers. Indices of tiles whose values changed are added
 * to `changed`.
 */
export function updateUtilities(world: World, changed?: Set<number>): UtilityStats {
  const scratch = scratchFor(world);
  const power = computePower(world, scratch);
  const water = computeWater(world, scratch);
  const n = world.width * world.height;
  for (let i = 0; i < n; i++) {
    if (world.powered[i] !== scratch.powered[i] || world.watered[i] !== scratch.watered[i]) {
      world.powered[i] = scratch.powered[i]!;
      world.watered[i] = scratch.watered[i]!;
      changed?.add(i);
    }
  }
  return { power, water };
}
