/**
 * The paused city as Explore sees it, in metres (ADR-0014): the height of the ground everywhere,
 * the ramps, Approaches, Bridge decks and Tunnels the Explorer can walk or drive on, and how deep
 * the water is. Built once from a snapshot of the main-thread mirror when Explore opens; pure (no
 * Three.js), so the movement rules are unit-tested on small hand-built maps.
 *
 * Every place has one or more *surfaces* stacked above it: the ground, a Bridge deck over it, a
 * Tunnel under it. Something moving keeps to the surface nearest its feet (see `surfaceAt`).
 */
import { approachView, deckView, type ApproachView, type DeckView } from '../render/bridges';
import { cuttingDirection, rampDirection, type RampDirection } from '../render/ramps';
import { waterDistances } from '../render/waterDepth';
import { deckNetworkAt, NETWORK_LAYER, onGround, type NetworkId } from '../sim/networks';
import { portalTarget } from '../sim/tunnels';
import { BuildingKind, NEIGHBOURS, Terrain, type World } from '../sim/world';
import { DECK_METRES, METRES_PER_TILE, pixelsToMetres, STEP_METRES, WATER_SURFACE } from './units';

/** The Layers Explore reads. */
export type CityTiles = Pick<
  World,
  | 'width'
  | 'height'
  | 'seed'
  | 'terrain'
  | 'elevation'
  | 'road'
  | 'rail'
  | 'motorway'
  | 'junction'
  | 'bridge'
  | 'building'
  | 'lot'
  | 'lotSize'
  | 'lotDepth'
  | 'zone'
  | 'density'
  | 'level'
  | 'powerLine'
  | 'floodWall'
  | 'traffic'
  | 'roadTunnel'
  | 'railTunnel'
  | 'tunnelPortal'
  | 'trafficControl'
  | 'fire'
  | 'flood'
  | 'outage'
  | 'powered'
>;

export type SurfaceKind = 'ground' | 'water' | 'deck' | 'tunnel';

export interface Surface {
  readonly kind: SurfaceKind;
  /** Height of the surface at the point asked about, in metres. */
  readonly y: number;
  /** The network on it, if any (the deck's, the tunnel's, or the road on the ground). */
  readonly network: NetworkId | null;
  /** For a tunnel: the ceiling's height. */
  readonly ceiling?: number;
}

/** Corridor through a Tunnel: half its width, and its clear height above the floor (metres). */
export const TUNNEL = { halfWidth: { road: 3.5, rail: 3.5 }, clearance: 4.6 } as const;

/** The networks that climb a step by ramps, in the order a tile's ramp is looked for. */
const RAMP_NETWORKS = ['road', 'motorway', 'rail'] as const;

/** Half the width of a Bridge deck's walkable surface (inside its parapets), in metres. */
export const DECK_HALF_WIDTH = 4.4;

/**
 * How a tile's network climbs, if it does: one Elevation step towards `dir`, from Elevation `base`
 * at its low edge. A ramp at the foot of a step has its tile's own Elevation as its base; a Cutting
 * (see `cuttingDirection`) is cut down into its higher tile, one step below it.
 */
export interface Ramp {
  readonly dir: RampDirection;
  readonly network: NetworkId;
  /** Elevation (in steps) of the ramp's low edge. */
  readonly base: number;
  /** True for a Cutting: the ramp is on the higher tile, cut down into the hillside. */
  readonly cutting: boolean;
}

/** Where a road, motorway or rail tunnel runs under the map, with its floor height per tile. */
export interface TunnelTile {
  readonly network: 'road' | 'rail';
  /** Bits (`NEIGHBOURS` order) of the sides it opens to: tunnel neighbours and its entrance. */
  readonly mask: number;
  /** Floor height at the tile's centre, in metres. */
  readonly floor: number;
}

const M = METRES_PER_TILE;

/** The tile a point in metres is on (may be off the map). */
export function tileOf(x: number, z: number): { tx: number; ty: number } {
  return { tx: Math.floor(x / M), ty: Math.floor(z / M) };
}

export class City3D {
  readonly width: number;
  readonly height: number;
  readonly tiles: CityTiles;
  private readonly ramps = new Map<number, Ramp>();
  private readonly approaches = new Map<number, ApproachView>();
  private readonly decks = new Map<number, DeckView>();
  /** Water depth below the ground's level at each tile corner, `(width + 1) * (height + 1)`. */
  private readonly cornerDepth: Float32Array;
  readonly tunnels = new Map<number, TunnelTile>();
  /** Tunnel entrances that lead into a tunnel: the entrance's tile to the tunnel tile. */
  private readonly entrances = new Map<number, number>();

  constructor(tiles: CityTiles) {
    this.tiles = tiles;
    this.width = tiles.width;
    this.height = tiles.height;
    const { width, height } = tiles;
    for (let i = 0; i < width * height; i++) {
      const x = i % width;
      const y = (i - x) / width;
      const deck = deckView(tiles, x, y);
      if (deck) this.decks.set(i, deck);
      const approach = approachView(tiles, x, y);
      if (approach) this.approaches.set(i, approach);
      for (const network of RAMP_NETWORKS) {
        if (!onGround(tiles, network, i)) continue;
        const dir = rampDirection(this.hasNetwork(network), this.elevationOf, x, y);
        if (dir !== null) {
          this.ramps.set(i, { dir, network, base: tiles.elevation[i]!, cutting: false });
          break;
        }
      }
    }
    // Where the tile at the foot of a step is a corner or Junction, it cannot slope, so the tile
    // above takes the ramp instead, cut down into the hill (unless the foot is a ramp up to it).
    for (let i = 0; i < width * height; i++) {
      if (this.ramps.has(i)) continue;
      const x = i % width;
      const y = (i - x) / width;
      for (const network of RAMP_NETWORKS) {
        if (!onGround(tiles, network, i)) continue;
        const dir = cuttingDirection(this.hasNetwork(network), this.elevationOf, x, y);
        if (dir === null) continue;
        const low = NEIGHBOURS[(dir + 2) % 4]!;
        if (this.ramps.get(this.index(x + low.x, y + low.y))?.dir === dir) continue;
        this.ramps.set(i, { dir, network, base: tiles.elevation[i]! - 1, cutting: true });
        break;
      }
    }
    this.cornerDepth = this.computeCornerDepths();
    this.computeTunnels();
  }

  private hasNetwork(network: NetworkId): (x: number, y: number) => boolean {
    const layer = this.tiles[NETWORK_LAYER[network]];
    return (x, y) => this.inBounds(x, y) && layer[y * this.width + x] === 1;
  }

  private readonly elevationOf = (x: number, y: number): number =>
    this.tiles.elevation[y * this.width + x]!;

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  index(tx: number, ty: number): number {
    return ty * this.width + tx;
  }

  isWater(i: number): boolean {
    return this.tiles.terrain[i] === Terrain.Water;
  }

  /** The tile's own ground level in metres (its Elevation; water tiles are at level 0). */
  level(i: number): number {
    return this.isWater(i) ? 0 : this.tiles.elevation[i]! * STEP_METRES;
  }

  ramp(i: number): Ramp | null {
    return this.ramps.get(i) ?? null;
  }

  approach(i: number): ApproachView | null {
    return this.approaches.get(i) ?? null;
  }

  deck(i: number): DeckView | null {
    return this.decks.get(i) ?? null;
  }

  /** Height of the deck of the Bridge over tile `i`. */
  deckHeight(i: number): number {
    return this.tiles.elevation[i]! * STEP_METRES + DECK_METRES;
  }

  /** Every ramp, Approach and deck tile (for building the scene). */
  rampTiles(): ReadonlyMap<number, Ramp> {
    return this.ramps;
  }

  approachTiles(): ReadonlyMap<number, ApproachView> {
    return this.approaches;
  }

  deckTiles(): ReadonlyMap<number, DeckView> {
    return this.decks;
  }

  /**
   * Water depth below level 0 at tile corner (cx, cy): nothing where the corner touches land, and
   * deeper the further the water reaches from any shore.
   */
  cornerWaterDepth(cx: number, cy: number): number {
    return this.cornerDepth[cy * (this.width + 1) + cx]!;
  }

  private computeCornerDepths(): Float32Array {
    const { width, height } = this;
    const distance = waterDistances(width, height, (x, y) => this.isWater(this.index(x, y)));
    const out = new Float32Array((width + 1) * (height + 1));
    for (let cy = 0; cy <= height; cy++)
      for (let cx = 0; cx <= width; cx++) {
        let sum = 0;
        let count = 0;
        let land = false;
        for (const [dx, dy] of [
          [-1, -1],
          [0, -1],
          [-1, 0],
          [0, 0],
        ] as const) {
          const tx = cx + dx;
          const ty = cy + dy;
          if (!this.inBounds(tx, ty)) continue;
          const i = this.index(tx, ty);
          if (!this.isWater(i)) land = true;
          sum += distance[i]!;
          count += 1;
        }
        out[cy * (width + 1) + cx] = land || count === 0 ? 0 : waterDepthFor(sum / count);
      }
    return out;
  }

  /**
   * Height of the ground (not a deck or tunnel) at a point in metres: flat on a tile's Elevation,
   * sloping on ramps and Approaches, and shelving away under water. Off the map, the nearest edge.
   */
  groundHeight(x: number, z: number): number {
    const cx = Math.min(Math.max(x, 0), this.width * M - 1e-6);
    const cz = Math.min(Math.max(z, 0), this.height * M - 1e-6);
    const tx = Math.floor(cx / M);
    const ty = Math.floor(cz / M);
    const i = this.index(tx, ty);
    const fx = cx / M - tx;
    const fz = cz / M - ty;
    if (this.isWater(i)) {
      const d00 = this.cornerWaterDepth(tx, ty);
      const d10 = this.cornerWaterDepth(tx + 1, ty);
      const d01 = this.cornerWaterDepth(tx, ty + 1);
      const d11 = this.cornerWaterDepth(tx + 1, ty + 1);
      const d = (d00 * (1 - fx) + d10 * fx) * (1 - fz) + (d01 * (1 - fx) + d11 * fx) * fz;
      return -d;
    }
    const ramp = this.ramps.get(i);
    if (ramp) return (ramp.base + towards(ramp.dir, fx, fz)) * STEP_METRES;
    const base = this.tiles.elevation[i]! * STEP_METRES;
    const approach = this.approaches.get(i);
    if (approach) {
      const t = towards(approach.dir, fx, fz);
      return base + pixelsToMetres(approach.low + (approach.high - approach.low) * t);
    }
    return base;
  }

  /** The network on the ground at tile `i`: road (or a Junction), motorway, rail, or none. */
  groundNetwork(i: number): NetworkId | null {
    const t = this.tiles;
    const deck = deckNetworkAt(t, i);
    if (t.motorway[i] === 1 && deck !== 'motorway') return 'motorway';
    if (t.road[i] === 1 && deck !== 'road') return 'road';
    if (t.rail[i] === 1 && deck !== 'rail') return 'rail';
    return null;
  }

  /**
   * Every surface at a point, lowest first: a tunnel floor, the ground (or the water bed), and a
   * Bridge deck. Off the map there are none.
   */
  surfaces(x: number, z: number): Surface[] {
    const { tx, ty } = tileOf(x, z);
    if (!this.inBounds(tx, ty)) return [];
    const i = this.index(tx, ty);
    const out: Surface[] = [];
    const tunnel = this.tunnelFloorAt(x, z);
    if (tunnel) out.push(tunnel);
    out.push({
      kind: this.isWater(i) ? 'water' : 'ground',
      y: this.groundHeight(x, z),
      network: this.groundNetwork(i),
    });
    const deck = this.decks.get(i);
    if (deck && this.onDeck(i, deck, x, z)) {
      out.push({ kind: 'deck', y: this.deckHeight(i), network: deckNetworkAt(this.tiles, i) });
    }
    return out;
  }

  /** Whether (x, z) is between a deck's parapets: across its axis, within its half width. */
  private onDeck(i: number, deck: DeckView, x: number, z: number): boolean {
    const tx = i % this.width;
    const ty = (i - tx) / this.width;
    const across = deck.axis === 'x' ? z - (ty + 0.5) * M : x - (tx + 0.5) * M;
    // A two-tile-wide motorway deck spans both tiles: only its outer sides have parapets.
    const network = deckNetworkAt(this.tiles, i);
    if (network === 'motorway') return true;
    return Math.abs(across) <= DECK_HALF_WIDTH;
  }

  /**
   * The surface something standing at height `y` is on at (x, z): the highest one no more than
   * `climb` above its feet. Null when every surface is higher (a wall) or there is none.
   */
  surfaceAt(x: number, z: number, y: number, climb: number): Surface | null {
    let best: Surface | null = null;
    for (const s of this.surfaces(x, z)) if (s.y <= y + climb && (!best || s.y > best.y)) best = s;
    return best;
  }

  // Tunnels ------------------------------------------------------------------------------------

  private computeTunnels(): void {
    const { width, height, tiles } = this;
    for (const network of ['road', 'rail'] as const) {
      const layer = network === 'road' ? tiles.roadTunnel : tiles.railTunnel;
      const carries = (i: number): boolean =>
        network === 'road' ? tiles.road[i] === 1 : tiles.rail[i] === 1;
      // Entrances: a portal on a tile carrying this network, leading into a tunnel tile. The
      // entrance's own tile is open road or track in front of the rock face, so a tunnel laid
      // under it as well (dragging the tunnel from one entrance to the other) is not a tunnel
      // there: it would close the road off with a tunnel's end wall.
      const entrances: { tile: number; into: number; floor: number }[] = [];
      for (let i = 0; i < width * height; i++) {
        const into = portalTarget(tiles, i);
        if (into >= 0 && layer[into] === 1 && carries(i))
          entrances.push({ tile: i, into, floor: this.level(i) });
      }
      const open = new Set(entrances.map((e) => e.tile));
      const bored = (i: number): boolean => layer[i] === 1 && !open.has(i);
      // Floor heights: each entrance's level, weighted by the inverse of the distance along the
      // tunnel from its mouth (the tile edge the entrance faces). Between two entrances that is a
      // straight slope from one mouth to the other, and at a mouth it is the entrance's level, so
      // the road runs in flat, with no step.
      const sums = new Map<number, { w: number; h: number }>();
      for (const e of entrances) {
        if (!bored(e.into)) continue;
        const dist = new Map<number, number>([[e.into, 0.5]]);
        const queue = [e.into];
        for (let q = 0; q < queue.length; q++) {
          const at = queue[q]!;
          const ax = at % width;
          const ay = (at - ax) / width;
          for (const n of NEIGHBOURS) {
            const bx = ax + n.x;
            const by = ay + n.y;
            if (!this.inBounds(bx, by)) continue;
            const j = by * width + bx;
            if (!bored(j) || dist.has(j)) continue;
            dist.set(j, dist.get(at)! + 1);
            queue.push(j);
          }
        }
        for (const [j, d] of dist) {
          const s = sums.get(j) ?? { w: 0, h: 0 };
          s.w += 1 / d;
          s.h += e.floor / d;
          sums.set(j, s);
        }
      }
      for (const e of entrances) if (bored(e.into)) this.entrances.set(e.tile, e.into);
      for (let i = 0; i < width * height; i++) {
        if (!bored(i)) continue;
        const x = i % width;
        const y = (i - x) / width;
        let mask = 0;
        NEIGHBOURS.forEach((n, bit) => {
          const nx = x + n.x;
          const ny = y + n.y;
          if (!this.inBounds(nx, ny)) return;
          const j = ny * width + nx;
          if (bored(j) || (open.has(j) && portalTarget(tiles, j) === i)) mask |= 1 << bit;
        });
        const s = sums.get(i);
        // A tunnel no entrance reaches is drawn and walked at the lowest ground above it.
        const floor = s ? s.h / s.w : this.level(i) - TUNNEL.clearance - 1;
        // A tile with both a road and a rail tunnel keeps the road's.
        if (!this.tunnels.has(i)) this.tunnels.set(i, { network, mask, floor });
      }
    }
  }

  /**
   * Height of a tunnel tile's floor where it meets its neighbour across `side`: halfway to the
   * next tunnel tile's floor, the entrance's own level at a mouth, else its own floor.
   */
  tunnelEdgeFloor(i: number, side: number): number {
    const t = this.tunnels.get(i);
    if (!t) return this.level(i);
    const tx = i % this.width;
    const ty = (i - tx) / this.width;
    const n = NEIGHBOURS[side]!;
    if (!this.inBounds(tx + n.x, ty + n.y)) return t.floor;
    const j = this.index(tx + n.x, ty + n.y);
    const next = this.tunnels.get(j);
    if (next) return (t.floor + next.floor) / 2;
    if (this.portalInto(j) === i) return this.level(j);
    return t.floor;
  }

  /** The Tunnel entrance on tile `i`, as the tunnel tile it leads into, or -1. */
  portalInto(i: number): number {
    return this.entrances.get(i) ?? -1;
  }

  /**
   * The tunnel floor at (x, z), or null when the point is not inside a tunnel's corridor. A
   * corridor runs from the tile's centre out to each side it opens to, so a tunnel is entered only
   * through its entrance and its walls hold everything in.
   */
  tunnelFloorAt(x: number, z: number): Surface | null {
    const { tx, ty } = tileOf(x, z);
    if (!this.inBounds(tx, ty)) return null;
    const i = this.index(tx, ty);
    const t = this.tunnels.get(i);
    if (!t) return null;
    const ox = x - (tx + 0.5) * M;
    const oz = z - (ty + 0.5) * M;
    const half = TUNNEL.halfWidth[t.network];
    const inCentre = Math.abs(ox) <= half && Math.abs(oz) <= half;
    const arm = (bit: number): boolean => (t.mask & (1 << bit)) !== 0;
    const inArm =
      (Math.abs(ox) <= half && ((oz < 0 && arm(0)) || (oz > 0 && arm(2)))) ||
      (Math.abs(oz) <= half && ((ox > 0 && arm(1)) || (ox < 0 && arm(3))));
    if (!inCentre && !inArm) return null;
    // The floor slopes from the tile's centre to each edge it opens through (see
    // `tunnelEdgeFloor`): between tunnel tiles, and down or up to the entrance's level at a mouth.
    let floor = t.floor;
    const along = Math.abs(ox) > Math.abs(oz) ? (ox > 0 ? 1 : 3) : oz > 0 ? 2 : 0;
    const frac = Math.max(Math.abs(ox), Math.abs(oz)) / (M / 2);
    if (arm(along)) floor = t.floor + (this.tunnelEdgeFloor(i, along) - t.floor) * frac;
    return { kind: 'tunnel', y: floor, network: t.network, ceiling: floor + TUNNEL.clearance };
  }
}

/** Fraction of the way across a tile (0 to 1) towards side `dir` (`NEIGHBOURS` order). */
export function towards(dir: number, fx: number, fz: number): number {
  switch (dir) {
    case 0:
      return 1 - fz;
    case 1:
      return fx;
    case 2:
      return fz;
    default:
      return 1 - fx;
  }
}

/**
 * Water depth (metres below level 0) where the water reaches `tiles` (tiles, averaged over a
 * corner's neighbours) from the nearest land: wadeable near the shore, deep further out.
 */
export function waterDepthFor(tiles: number): number {
  return Math.min(7.5, 0.35 + 0.95 * (tiles - 0.6));
}

/** The depth of water standing over the ground at `groundY` (0 on dry land). */
export function waterDepthOver(groundY: number): number {
  return Math.max(0, WATER_SURFACE - groundY);
}

/** True when tile `i` has a Building standing on it (any kind, Rubble too). */
export function hasBuilding(tiles: Pick<World, 'building'>, i: number): boolean {
  return tiles.building[i] !== BuildingKind.None;
}
