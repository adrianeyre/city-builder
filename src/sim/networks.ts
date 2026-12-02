/**
 * The three drawn networks (PRD §4.3; glossary: Road network, Rail network, Motorway network,
 * Level crossing, Junction, Bridge, Bridge type, Span) and how a drag of a network tool is planned.
 *
 * A drag gives a straight line of tiles (two side by side for a motorway). Each tile is one of:
 *
 * - land: open land, or a crossing the network may make at the same level (a road and rail meet at
 *   a Level crossing, if the player allows them);
 * - existing: already part of this network, so nothing changes;
 * - a gap: water, or another network this one may not cross at the same level (motorways never
 *   cross anything at the same level, and nothing crosses a motorway). Each run of gap tiles
 *   becomes a Bridge of the picked Bridge type, if both ends are on land and the run is no longer
 *   than the type's maximum Span. A Bridge over another network is a flyover;
 * - blocked: off the map, a Building, or another Bridge already there.
 *
 * The plan is shared by the sim (which applies it) and the drag preview (which shows it), so they
 * always agree, and the first problem found is the reason the preview shows.
 */
import {
  BRIDGE_IDS,
  BRIDGE_TYPES,
  bridgeIdsFor,
  NETWORK_TYPES,
  type BridgeId,
  type BridgeType,
  type NetworkId,
} from '../data/transport';
import { ELEVATION } from './balance';
import {
  BuildingKind,
  inBounds,
  NEIGHBOURS,
  Terrain,
  tileIndex,
  type TilePos,
  type World,
} from './world';

export { NETWORK_IDS, type BridgeId, type NetworkId } from '../data/transport';

/** The Layer that holds each network. */
export const NETWORK_LAYER = {
  road: 'road',
  rail: 'rail',
  motorway: 'motorway',
} as const satisfies Record<NetworkId, string>;

/** The value stored in the `bridge` Layer for a Bridge type (its index plus one). */
export function bridgeCode(id: BridgeId): number {
  return BRIDGE_IDS.indexOf(id) + 1;
}

/** The Bridge type stored at tile `i`, or null when no Bridge passes over it. */
export function bridgeTypeAt(world: Pick<World, 'bridge'>, i: number): BridgeType | null {
  const code = world.bridge[i]!;
  if (code === 0) return null;
  const id = BRIDGE_IDS[code - 1];
  return id ? BRIDGE_TYPES[id] : null;
}

/** The network carried by the Bridge deck over tile `i`, or null when there is no Bridge. */
export function deckNetworkAt(world: Pick<World, 'bridge'>, i: number): NetworkId | null {
  return bridgeTypeAt(world, i)?.network ?? null;
}

export function hasNetwork(
  world: Pick<World, 'road' | 'rail' | 'motorway'>,
  network: NetworkId,
  i: number,
): boolean {
  return world[NETWORK_LAYER[network]][i] === 1;
}

/** True where `network` runs at ground level on tile `i` (not on a Bridge deck). */
export function onGround(
  world: Pick<World, 'road' | 'rail' | 'motorway' | 'bridge'>,
  network: NetworkId,
  i: number,
): boolean {
  return hasNetwork(world, network, i) && deckNetworkAt(world, i) !== network;
}

/** A Level crossing: rail and road meeting at the same level, with no Bridge. */
export function isLevelCrossing(
  world: Pick<World, 'road' | 'rail' | 'bridge'>,
  i: number,
): boolean {
  return world.road[i] === 1 && world.rail[i] === 1 && world.bridge[i] === 0;
}

/** The default Bridge type for each network: its shortest-span (cheapest) type. */
export const DEFAULT_BRIDGE: Readonly<Record<NetworkId, BridgeId>> = {
  road: bridgeIdsFor('road')[0]!,
  rail: bridgeIdsFor('rail')[0]!,
  motorway: bridgeIdsFor('motorway')[0]!,
};

export interface NetworkOptions {
  /** Bridge type for any gap in the line; defaults to the network's shortest-span type. */
  readonly bridge?: BridgeId;
  /** Whether road and rail may meet at Level crossings (true) or must bridge (false). */
  readonly levelCrossings?: boolean;
}

/**
 * The rows of tiles a drag lays: a straight line along the dominant axis of the drag (so a
 * diagonal drag still gives a straight line), plus a parallel second row for a motorway (to the
 * south of an east-west line, to the east of a north-south one), making it two tiles wide.
 */
export function networkRows(network: NetworkId, from: TilePos, to: TilePos): TilePos[][] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const alongX = Math.abs(dx) >= Math.abs(dy);
  const length = alongX ? Math.abs(dx) : Math.abs(dy);
  const step = (alongX ? dx : dy) < 0 ? -1 : 1;
  const row = (ox: number, oy: number): TilePos[] => {
    const tiles: TilePos[] = [];
    for (let k = 0; k <= length; k++) {
      tiles.push(
        alongX
          ? { x: from.x + k * step + ox, y: from.y + oy }
          : { x: from.x + ox, y: from.y + k * step + oy },
      );
    }
    return tiles;
  };
  if (network !== 'motorway') return [row(0, 0)];
  return [row(0, 0), alongX ? row(0, 1) : row(1, 0)];
}

export interface PlannedTile extends TilePos {
  /** False when nothing can be built here (off the map, a Building, a gap that cannot bridge). */
  readonly valid: boolean;
  /** True when this tile is part of a new Bridge. */
  readonly bridge: boolean;
  /** True when the tile already holds this network, so placing it changes nothing. */
  readonly existing: boolean;
}

export interface NetworkPlan {
  readonly network: NetworkId;
  readonly bridgeType: BridgeType;
  /** Every in-bounds tile of the drag, in row order. */
  readonly tiles: readonly PlannedTile[];
  /** The first reason a tile is invalid, or null when every tile can be built. */
  readonly problem: string | null;
  /** Price of every new valid tile: what the Command charges, and what the preview shows. */
  readonly cost: number;
  /** Span of each new Bridge in the plan. */
  readonly spans: readonly number[];
}

type Kind = 'land' | 'existing' | 'gap' | 'blocked';

const NETWORK_NOUN: Readonly<Record<NetworkId, string>> = {
  road: 'a road',
  rail: 'a railway',
  motorway: 'a motorway',
};

interface Classified {
  readonly kind: Kind;
  readonly reason: string | null;
  /** What the gap crosses (water or a network), for the preview's reason. */
  readonly crosses: string | null;
}

function classify(
  world: World,
  network: NetworkId,
  x: number,
  y: number,
  level: boolean,
): Classified {
  if (!inBounds(world, x, y)) return { kind: 'blocked', reason: 'Off the map', crosses: null };
  const i = tileIndex(world, x, y);
  if (hasNetwork(world, network, i)) return { kind: 'existing', reason: null, crosses: null };
  if (world.building[i] !== BuildingKind.None)
    return { kind: 'blocked', reason: 'Something is already built here', crosses: null };
  if (world.floodWall[i] === 1)
    return { kind: 'blocked', reason: 'A flood wall is in the way', crosses: null };
  const others = (['road', 'rail', 'motorway'] as const).filter(
    (other) => other !== network && hasNetwork(world, other, i),
  );
  if (others.length > 0 && world.bridge[i] !== 0)
    return { kind: 'blocked', reason: 'Another bridge is already here', crosses: null };
  if (world.terrain[i] === Terrain.Water) return { kind: 'gap', reason: null, crosses: 'water' };
  if (others.length === 0) return { kind: 'land', reason: null, crosses: null };
  // Road and rail may meet at a Level crossing, except on a Junction's slip road.
  const crossing =
    level &&
    others.length === 1 &&
    ((network === 'road' && others[0] === 'rail') ||
      (network === 'rail' && others[0] === 'road' && world.junction[i] === 0));
  if (crossing) return { kind: 'land', reason: null, crosses: null };
  const crossed = others.includes('motorway') ? 'motorway' : others[0]!;
  return { kind: 'gap', reason: null, crosses: NETWORK_NOUN[crossed] };
}

/** Why a gap over `crosses` cannot be bridged because one end is not on land. */
export function noLandReason(network: NetworkId, crosses: string): string {
  if (crosses === 'water') return 'A bridge needs land at both ends';
  const name = NETWORK_TYPES[network].name;
  const plural = network === 'rail' ? 'Rail' : `${name}s`;
  return `${plural} cannot cross ${crosses} at the same level: a flyover needs land at both ends`;
}

/** Why a gap is too long for a Bridge type. */
export function spanReason(type: BridgeType, span: number): string {
  return `${type.name}: span ${span} is longer than its ${type.maxSpan}-tile limit`;
}

/** Why a network cannot climb from one ground tile to the next, or null when the slope is fine. */
export function slopeReason(network: NetworkId, from: number, to: number): string | null {
  const climb = Math.abs(to - from);
  if (network === 'motorway')
    return climb === 0 ? null : 'Motorways need level ground: build a bridge over the slope';
  if (climb <= ELEVATION.maxNetworkStep) return null;
  return `Too steep: ${NETWORK_TYPES[network].name.toLowerCase()} can climb only one step at a time`;
}

/** Plans a drag of a network tool. Pure: it reads the world and changes nothing. */
export function planNetwork(
  world: World,
  network: NetworkId,
  from: TilePos,
  to: TilePos,
  options: NetworkOptions = {},
): NetworkPlan {
  const requested = options.bridge ? BRIDGE_TYPES[options.bridge] : null;
  const bridgeType =
    requested && requested.network === network ? requested : BRIDGE_TYPES[DEFAULT_BRIDGE[network]];
  const level = options.levelCrossings ?? true;
  const tiles: PlannedTile[] = [];
  const spans: number[] = [];
  let problem: string | null = null;
  let cost = 0;
  const note = (reason: string | null): void => {
    if (reason && !problem) problem = reason;
  };
  const tileCost = NETWORK_TYPES[network].costPerTile;

  const rows = networkRows(network, from, to);
  const firstRow = rows[0];
  for (const [rowIndex, row] of rows.entries()) {
    const classes = row.map(({ x, y }) => classify(world, network, x, y, level));
    const valid = classes.map((c) => c.kind === 'land' || c.kind === 'existing');
    const bridged = classes.map(() => false);
    classes.forEach((c) => note(c.reason));
    // Each run of gap tiles is one Bridge: it needs land at both ends and a short enough Span.
    for (let start = 0; start < classes.length; start++) {
      if (classes[start]!.kind !== 'gap') continue;
      let end = start;
      while (end + 1 < classes.length && classes[end + 1]!.kind === 'gap') end++;
      const before = classes[start - 1];
      const after = classes[end + 1];
      const landed =
        (before?.kind === 'land' || before?.kind === 'existing') &&
        (after?.kind === 'land' || after?.kind === 'existing');
      const span = end - start + 1;
      const crosses = classes.slice(start, end + 1).find((c) => c.crosses !== 'water')?.crosses;
      if (!landed) note(noLandReason(network, crosses ?? 'water'));
      else if (span > bridgeType.maxSpan) note(spanReason(bridgeType, span));
      else {
        spans.push(span);
        for (let k = start; k <= end; k++) {
          valid[k] = true;
          bridged[k] = true;
        }
      }
      start = end;
    }
    // Slopes: ground tiles next to each other along the line may differ by at most one step (a
    // motorway by none). A Bridge deck rides over the ground, so it never climbs.
    for (let k = 1; k < row.length; k++) {
      const a = row[k - 1]!;
      const b = row[k]!;
      if (!valid[k] || !valid[k - 1] || bridged[k] || bridged[k - 1]) continue;
      if (!inBounds(world, a.x, a.y) || !inBounds(world, b.x, b.y)) continue;
      const reason = slopeReason(
        network,
        world.elevation[tileIndex(world, a.x, a.y)]!,
        world.elevation[tileIndex(world, b.x, b.y)]!,
      );
      if (reason && classes[k]!.kind !== 'existing') {
        valid[k] = false;
        note(reason);
      }
    }
    if (network === 'motorway' && rowIndex === 1) {
      // The two carriageways must stand at the same level side by side.
      const first = firstRow!;
      row.forEach((b, k) => {
        const a = first[k]!;
        if (!valid[k] || bridged[k] || !inBounds(world, a.x, a.y) || !inBounds(world, b.x, b.y))
          return;
        const reason = slopeReason(
          network,
          world.elevation[tileIndex(world, a.x, a.y)]!,
          world.elevation[tileIndex(world, b.x, b.y)]!,
        );
        if (reason && classes[k]!.kind !== 'existing') {
          valid[k] = false;
          note(reason);
        }
      });
    }
    row.forEach(({ x, y }, k) => {
      if (!inBounds(world, x, y)) return;
      const existing = classes[k]!.kind === 'existing';
      tiles.push({ x, y, valid: valid[k]!, bridge: bridged[k]!, existing });
      if (valid[k] && !existing) cost += tileCost + (bridged[k] ? bridgeType.costPerTile : 0);
    });
  }
  return { network, bridgeType, tiles, problem, cost, spans };
}

/**
 * Every tile of the Bridge over tile `start`: the 4-connected tiles carrying the same Bridge type
 * (a motorway Bridge is two tiles wide). Sorted, so removal order is deterministic.
 */
export function bridgeTiles(world: World, start: number): number[] {
  const code = world.bridge[start]!;
  if (code === 0) return [];
  const seen = new Set<number>([start]);
  const queue = [start];
  const { width, height } = world;
  while (queue.length > 0) {
    const i = queue.pop()!;
    const x = i % width;
    const y = (i - x) / width;
    for (const n of NEIGHBOURS) {
      const nx = x + n.x;
      const ny = y + n.y;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (!seen.has(j) && world.bridge[j] === code) {
        seen.add(j);
        queue.push(j);
      }
    }
  }
  return [...seen].sort((a, b) => a - b);
}

/** True when tile `i` has a ground-level motorway on a 4-neighbour (a Junction may go there). */
export function touchesMotorway(world: World, i: number): boolean {
  const x = i % world.width;
  const y = (i - x) / world.width;
  return NEIGHBOURS.some((n) => {
    const nx = x + n.x;
    const ny = y + n.y;
    return inBounds(world, nx, ny) && onGround(world, 'motorway', tileIndex(world, nx, ny));
  });
}

/** Why a Junction cannot go on tile (x, y), or null when it can. */
export function junctionProblem(world: World, x: number, y: number): string | null {
  if (!inBounds(world, x, y)) return 'Off the map';
  const i = tileIndex(world, x, y);
  if (world.junction[i] === 1) return 'There is already a junction here';
  if (!onGround(world, 'road', i)) return 'Junctions go on a road beside a motorway';
  if (world.bridge[i] !== 0 || world.rail[i] === 1 || world.motorway[i] === 1)
    return 'Junctions need a plain road tile, not a crossing or bridge';
  if (!touchesMotorway(world, i)) return 'Junctions go on a road beside a motorway';
  return null;
}
