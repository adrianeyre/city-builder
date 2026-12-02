/**
 * How a Bridge deck tile is drawn (#50): its sprite comes from its Bridge type, the axis the deck
 * runs along and which piece of the bridge it is. Pure, so it is unit-tested headless.
 *
 * Decks are object-layer sprites standing on piers, `DECK_HEIGHT` pixels above the ground, so the
 * water or the network that passes under them (drawn in the ground layer) stays visible, and
 * vehicles on a deck are lifted by the same amount.
 *
 * The network on land at each end climbs up to the deck on an Approach: the one or two straight
 * tiles before the Bridge are drawn as a ramp on a retaining wall, so a road never runs into the
 * foot of the abutment.
 */
import { deckNetworkAt, bridgeTypeAt, NETWORK_LAYER, type NetworkId } from '../sim/networks';
import { NEIGHBOURS, type World } from '../sim/world';
import type { BridgeId } from '../data/transport';
import { bridgeFrame, type Axis, type BridgePiece } from './frames';
import { HEIGHT_STEP } from './projection';

/** Screen pixels a Bridge deck stands above the ground (at 1x). */
export const DECK_HEIGHT = 30;

type DeckTiles = Pick<World, 'width' | 'height' | 'bridge' | 'road' | 'rail' | 'motorway'>;
export type ApproachTiles = DeckTiles & Pick<World, 'elevation'>;

export interface DeckView {
  readonly frame: string;
  readonly axis: Axis;
  readonly piece: BridgePiece;
  /** The Bridge type's id, so a rotated view can pick the frame for its own axis and piece. */
  readonly id: BridgeId;
  /** Whether the same Bridge continues behind (x - 1 or y - 1) and in front along its axis. */
  readonly before: boolean;
  readonly after: boolean;
}

/** Which piece a deck tile is from whether its Bridge continues behind and in front of it. */
export function deckPiece(before: boolean, after: boolean): BridgePiece {
  return !before ? 's' : !after ? 'e' : 'm';
}

function at(tiles: DeckTiles, layer: Uint8Array, x: number, y: number): number {
  return x >= 0 && y >= 0 && x < tiles.width && y < tiles.height ? layer[y * tiles.width + x]! : 0;
}

/**
 * The axis a deck runs along: the one with its network on both sides (a two-tile-wide motorway
 * deck has motorway on one side across it, but on both sides along it). Ties go to x.
 */
export function deckAxis(tiles: DeckTiles, x: number, y: number): Axis {
  const i = y * tiles.width + x;
  const network = deckNetworkAt(tiles, i);
  if (!network) return 'x';
  const layer = tiles[NETWORK_LAYER[network]];
  const alongX = at(tiles, layer, x - 1, y) + at(tiles, layer, x + 1, y);
  const alongY = at(tiles, layer, x, y - 1) + at(tiles, layer, x, y + 1);
  if (alongX !== alongY) return alongX > alongY ? 'x' : 'y';
  const code = tiles.bridge[i]!;
  const same = (dx: number, dy: number): number =>
    at(tiles, tiles.bridge, x + dx, y + dy) === code ? 1 : 0;
  return same(0, -1) + same(0, 1) > same(-1, 0) + same(1, 0) ? 'y' : 'x';
}

/** How the deck over tile (x, y) is drawn, or null when no Bridge passes over it. */
export function deckView(tiles: DeckTiles, x: number, y: number): DeckView | null {
  const i = y * tiles.width + x;
  const type = bridgeTypeAt(tiles, i);
  if (!type) return null;
  const code = tiles.bridge[i]!;
  const axis = deckAxis(tiles, x, y);
  const [dx, dy] = axis === 'x' ? [1, 0] : [0, 1];
  const before = at(tiles, tiles.bridge, x - dx, y - dy) === code;
  const after = at(tiles, tiles.bridge, x + dx, y + dy) === code;
  const piece = deckPiece(before, after);
  return { frame: bridgeFrame(type.id, axis, piece), axis, piece, id: type.id, before, after };
}

/** Which way an Approach rises: towards its north (y - 1), east (x + 1), south or west neighbour. */
export type ApproachDirection = 0 | 1 | 2 | 3;

/** How the Approach on a land tile before a Bridge is drawn. */
export interface ApproachView {
  /** The network climbing to the deck. */
  readonly network: NetworkId;
  /** The direction it rises towards (the Bridge's side), in city tiles. */
  readonly dir: ApproachDirection;
  /** Pixels above the tile's own ground at its low (far) and high (Bridge) edges. */
  readonly low: number;
  readonly high: number;
}

function inBounds(tiles: DeckTiles, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < tiles.width && y < tiles.height;
}

/**
 * If ground tile (x, y) carries a network straight onto a Bridge deck of that network in direction
 * `dir`, the network and how far the deck stands above the tile's ground.
 */
function approachTo(
  tiles: ApproachTiles,
  x: number,
  y: number,
  dir: ApproachDirection,
): { network: NetworkId; rise: number } | null {
  if (!inBounds(tiles, x, y)) return null;
  const i = y * tiles.width + x;
  if (tiles.bridge[i] !== 0) return null;
  const n = NEIGHBOURS[dir]!;
  const bx = x + n.x;
  const by = y + n.y;
  if (!inBounds(tiles, bx, by)) return null;
  const b = by * tiles.width + bx;
  const network = deckNetworkAt(tiles, b);
  if (!network || tiles[NETWORK_LAYER[network]][i] !== 1) return null;
  if (deckAxis(tiles, bx, by) !== (n.x !== 0 ? 'x' : 'y')) return null;
  const rise = DECK_HEIGHT + HEIGHT_STEP * (tiles.elevation[b]! - tiles.elevation[i]!);
  return rise > 0 ? { network, rise } : null;
}

/** Whether ground tile (x, y) carries `network` straight along `dir` with no side branches. */
function straight(
  tiles: ApproachTiles,
  x: number,
  y: number,
  dir: ApproachDirection,
  network: NetworkId,
): boolean {
  if (!inBounds(tiles, x, y)) return false;
  const layer = tiles[NETWORK_LAYER[network]];
  const i = y * tiles.width + x;
  if (layer[i] !== 1 || tiles.bridge[i] !== 0) return false;
  // A motorway's other carriageway runs alongside it, so only roads and rail must be single.
  if (network === 'motorway') return true;
  return [(dir + 1) % 4, (dir + 3) % 4].every((side) => {
    const n = NEIGHBOURS[side]!;
    return !inBounds(tiles, x + n.x, y + n.y) || layer[(y + n.y) * tiles.width + x + n.x] !== 1;
  });
}

/**
 * Whether the climb onto a Bridge from near tile (x, y) can be shared with the tile behind it:
 * both are straight, level with each other and not climbing to any other Bridge.
 */
function sharesClimb(
  tiles: ApproachTiles,
  x: number,
  y: number,
  dir: ApproachDirection,
  network: NetworkId,
): boolean {
  const n = NEIGHBOURS[dir]!;
  const fx = x - n.x;
  const fy = y - n.y;
  if (!straight(tiles, x, y, dir, network) || !straight(tiles, fx, fy, dir, network)) return false;
  const back = NEIGHBOURS[(dir + 2) % 4]!;
  const fz = tiles.elevation[fy * tiles.width + fx]!;
  // The far tile's own back neighbour must be level too, or it would be a ramp of its own.
  const bx = fx + back.x;
  const by = fy + back.y;
  const behindLevel = !inBounds(tiles, bx, by) || tiles.elevation[by * tiles.width + bx]! <= fz;
  return (
    tiles.elevation[y * tiles.width + x] === fz &&
    behindLevel &&
    ([0, 1, 2, 3] as const).every((d) => d === dir || !approachTo(tiles, fx, fy, d)) &&
    ([0, 1, 2, 3] as const).every((d) => d === dir || !approachTo(tiles, x, y, d))
  );
}

/**
 * The Approach on ground tile (x, y), or null when it is not one. The tile beside a Bridge's end
 * climbs to the deck; when it and the tile behind it are straight and level, the climb is shared
 * between them so it is gentler.
 */
export function approachView(tiles: ApproachTiles, x: number, y: number): ApproachView | null {
  for (const dir of [0, 1, 2, 3] as const) {
    const near = approachTo(tiles, x, y, dir);
    if (near) {
      const shared = sharesClimb(tiles, x, y, dir, near.network);
      return { network: near.network, dir, low: shared ? near.rise / 2 : 0, high: near.rise };
    }
  }
  for (const dir of [0, 1, 2, 3] as const) {
    const n = NEIGHBOURS[dir]!;
    const near = approachTo(tiles, x + n.x, y + n.y, dir);
    if (near && sharesClimb(tiles, x + n.x, y + n.y, dir, near.network))
      return { network: near.network, dir, low: 0, high: near.rise / 2 };
  }
  return null;
}

/**
 * Pixels a vehicle on `network` is lifted at the centre of tile `i`: the deck height on a Bridge
 * of that network, half way up an Approach, and 0 elsewhere.
 */
export function liftAt(tiles: ApproachTiles, i: number, network: NetworkId): number {
  if (tiles.bridge[i] !== 0) return deckNetworkAt(tiles, i) === network ? DECK_HEIGHT : 0;
  const approach = approachView(tiles, i % tiles.width, Math.floor(i / tiles.width));
  return approach?.network === network ? (approach.low + approach.high) / 2 : 0;
}
