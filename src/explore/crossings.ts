/**
 * Level crossing barriers in Explore. Every level crossing (a road over rail on the ground) has a
 * half barrier on each road approach, on the left of the traffic coming up to it, as UK crossings
 * do. When a moving train comes near the barriers lower, they stay down while it is on the
 * crossing, and they rise again once the back of the train is clear. Traffic stops short of a
 * crossing whose barriers are lowering or down and waits until they are fully up. Pure.
 */
import type { City3D } from './city';
import { deckNetworkAt } from '../sim/networks';
import { across, sideNormal } from './paths';
import type { Train } from './rail';
import { METRES_PER_TILE } from './units';

export const CROSSING = {
  /** How far each barrier's post stands from the crossing's middle along the road (metres). */
  barrier: 4.5,
  /** How far the post stands to the left of the road's middle (metres): on the kerb. */
  kerb: 3.6,
  /** Arm length (metres): across the left-hand half of the road. */
  arm: 3.3,
  /** Height of the arm's pivot (metres). */
  pivot: 1.0,
  /** Seconds to lower and to raise. */
  lowerTime: 4,
  raiseTime: 3,
  /** Seconds of warning a moving train gives, and the least distance it gives it from (metres). */
  warning: 10,
  minApproach: 50,
  /** Metres the back of a train must be past a crossing before its barriers rise. */
  clear: 6,
  /** A train slower than this (metres a second) is stopped: only what it stands on is closed. */
  still: 0.3,
  /** Traffic stops this far short of the barrier (metres). */
  stopGap: 1,
} as const;

/** The barriers lowering (or warning), down, or up with the road clear. */
export type CrossingState = 'clear' | 'lowering' | 'down';

export interface LevelCrossing {
  readonly tile: number;
  /** The crossing's middle in world metres. */
  readonly x: number;
  readonly z: number;
  /** The way the road runs across the tile. */
  readonly roadAxis: 'x' | 'z';
  /** 0 up, 1 down. */
  down: number;
  /** Whether a train wants the barriers down. */
  wanted: boolean;
}

/** One barrier: its post, and the way its arm points when down (a unit vector). */
export interface Barrier {
  readonly tile: number;
  readonly x: number;
  readonly z: number;
  readonly ax: number;
  readonly az: number;
}

/** Every level crossing in the city: road and rail on the same ground tile, neither on a deck. */
export function levelCrossings(city: City3D): LevelCrossing[] {
  const t = city.tiles;
  const M = METRES_PER_TILE;
  const out: LevelCrossing[] = [];
  for (let i = 0; i < city.width * city.height; i++) {
    if (t.road[i] !== 1 || t.rail[i] !== 1 || deckNetworkAt(t, i) !== null) continue;
    if (t.roadTunnel[i] === 1 || t.railTunnel[i] === 1) continue;
    const tx = i % city.width;
    const ty = (i - tx) / city.width;
    const at = (layer: Uint8Array, side: number): boolean => {
      const j = across(city.width, city.height, i, side);
      return j >= 0 && layer[j] === 1;
    };
    // The road runs the way its neighbours are; failing that, across the rail.
    const roadX = at(t.road, 1) || at(t.road, 3);
    const roadZ = at(t.road, 0) || at(t.road, 2);
    const railX = at(t.rail, 1) || at(t.rail, 3);
    const roadAxis = roadX === roadZ ? (railX ? 'z' : 'x') : roadX ? 'x' : 'z';
    out.push({ tile: i, x: (tx + 0.5) * M, z: (ty + 0.5) * M, roadAxis, down: 0, wanted: false });
  }
  return out;
}

/** The two barriers of a crossing, one on the left of each road approach. */
export function barriersOf(c: LevelCrossing): Barrier[] {
  // Sides the road enters by: north and south (0, 2) for a road along z, east and west otherwise.
  const sides = c.roadAxis === 'z' ? [0, 2] : [1, 3];
  return sides.map((side) => {
    const out = sideNormal(side);
    // Traffic coming in from `side` heads away from it; its left is (hz, -hx).
    const hx = -out.x;
    const hz = -out.z;
    const lx = hz;
    const lz = -hx;
    return {
      tile: c.tile,
      x: c.x + out.x * CROSSING.barrier + lx * CROSSING.kerb,
      z: c.z + out.z * CROSSING.barrier + lz * CROSSING.kerb,
      ax: -lx,
      az: -lz,
    };
  });
}

/** Tiles a train closes the crossings on: those it is on, and ahead the way it is going. */
export function closedBy(train: Train): Set<number> {
  const v = train.speed;
  if (Math.abs(v) < CROSSING.still) return train.tilesAround(2, 2);
  const approach = Math.max(CROSSING.minApproach, Math.abs(v) * CROSSING.warning);
  return v > 0
    ? train.tilesAround(approach, CROSSING.clear)
    : train.tilesAround(CROSSING.clear, approach);
}

export class Crossings {
  readonly list: LevelCrossing[];
  private readonly byTile = new Map<number, LevelCrossing>();

  constructor(city: City3D) {
    this.list = levelCrossings(city);
    for (const c of this.list) this.byTile.set(c.tile, c);
  }

  /** Lowers the barriers trains want down and raises the rest, over `dt` seconds. */
  update(dt: number, trains: readonly Train[]): void {
    if (this.list.length === 0) return;
    const closed = new Set<number>();
    for (const t of trains) for (const tile of closedBy(t)) closed.add(tile);
    for (const c of this.list) {
      c.wanted = closed.has(c.tile);
      c.down = c.wanted
        ? Math.min(1, c.down + dt / CROSSING.lowerTime)
        : Math.max(0, c.down - dt / CROSSING.raiseTime);
    }
  }

  /** The state of the crossing at `tile` for traffic (clear when there is none). */
  state(tile: number): CrossingState {
    const c = this.byTile.get(tile);
    if (!c || (!c.wanted && c.down === 0)) return 'clear';
    return c.wanted && c.down < 0.5 ? 'lowering' : 'down';
  }

  get(tile: number): LevelCrossing | undefined {
    return this.byTile.get(tile);
  }
}
