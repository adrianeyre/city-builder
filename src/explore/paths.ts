/**
 * Paths through tiles for things that follow a network (#112 traffic, #113 trains): a *piece* runs
 * across one tile from the side it enters by to the side it leaves by, straight or round a corner,
 * kept `offset` metres to the left of the way it goes (road vehicles keep to the left-hand lane;
 * trains run on the centre line). Pure.
 *
 * Sides use the `NEIGHBOURS` bit order: 0 north (-z), 1 east (+x), 2 south (+z), 3 west (-x).
 */
import { NEIGHBOURS } from '../sim/world';
import { METRES_PER_TILE } from './units';

const M = METRES_PER_TILE;

export interface PathPoint {
  readonly x: number;
  readonly z: number;
  /** Unit direction of travel. */
  readonly dx: number;
  readonly dz: number;
}

export interface Piece {
  readonly tile: number;
  /** Side entered by and side left by (equal for a turn round at a dead end). */
  readonly from: number;
  readonly to: number;
  readonly offset: number;
  readonly length: number;
  /** Sampled points along the piece, with their distances from its start. */
  readonly xs: Float64Array;
  readonly zs: Float64Array;
  readonly ds: Float64Array;
}

/** The opposite side. */
export function opposite(side: number): number {
  return (side + 2) % 4;
}

/** Unit direction pointing out of a tile through `side`. */
export function sideNormal(side: number): { x: number; z: number } {
  const n = NEIGHBOURS[side]!;
  return { x: n.x, z: n.y };
}

/** Left of a direction of travel (x, z): rotated a quarter turn; right is (-z, x). */
function leftOf(dx: number, dz: number): { x: number; z: number } {
  return { x: dz, z: -dx };
}

/** Whether leaving by `to` after entering by `from` turns left (-1), right (+1) or goes on (0). */
export function turnOf(from: number, to: number): -1 | 0 | 1 {
  if (to === opposite(from)) return 0;
  // Heading in = away from `from`; heading out = towards `to`.
  const hin = sideNormal(opposite(from));
  const hout = sideNormal(to);
  // Cross product y component: positive when turning towards the left as defined above.
  const cross = hin.x * hout.z - hin.z * hout.x;
  return cross < 0 ? -1 : 1;
}

function cubic(a: number, b: number, c: number, d: number, t: number): number {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

/** Builds the piece across tile (tx, ty) from side `from` to side `to`. */
export function makePiece(
  width: number,
  tile: number,
  from: number,
  to: number,
  offset: number,
): Piece {
  const tx = tile % width;
  const ty = (tile - tx) / width;
  const cx = (tx + 0.5) * M;
  const cz = (ty + 0.5) * M;
  const nin = sideNormal(from);
  const hin = { x: -nin.x, z: -nin.z };
  const hout = sideNormal(to);
  const lin = leftOf(hin.x, hin.z);
  const lout = leftOf(hout.x, hout.z);
  const p0 = { x: cx + nin.x * (M / 2) + lin.x * offset, z: cz + nin.z * (M / 2) + lin.z * offset };
  const p3 = {
    x: cx + hout.x * (M / 2) + lout.x * offset,
    z: cz + hout.z * (M / 2) + lout.z * offset,
  };
  // Control points: along the headings, a corner's reaching to where the two lanes would meet
  // (0.55 of the way gives a near-circular arc); a turn round loops out to the tile's centre.
  let k: number;
  if (to === opposite(from)) k = M / 3;
  else if (to === from) k = M * 0.45;
  else k = 0.552 * Math.abs(M / 2 - (turnOf(from, to) < 0 ? offset : -offset));
  const p1 = { x: p0.x + hin.x * k, z: p0.z + hin.z * k };
  const p2 = { x: p3.x - hout.x * k, z: p3.z - hout.z * k };
  const n = to === opposite(from) ? 2 : 16;
  const xs = new Float64Array(n + 1);
  const zs = new Float64Array(n + 1);
  const ds = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    xs[i] = cubic(p0.x, p1.x, p2.x, p3.x, t);
    zs[i] = cubic(p0.z, p1.z, p2.z, p3.z, t);
    if (i > 0) ds[i] = ds[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!);
  }
  return { tile, from, to, offset, length: ds[n]!, xs, zs, ds };
}

/** The point `s` metres along a piece (clamped to it). */
export function pointOn(piece: Piece, s: number): PathPoint {
  const { xs, zs, ds } = piece;
  const n = ds.length - 1;
  const d = Math.min(Math.max(s, 0), piece.length);
  let i = 1;
  while (i < n && ds[i]! < d) i++;
  const seg = ds[i]! - ds[i - 1]!;
  const t = seg > 0 ? (d - ds[i - 1]!) / seg : 0;
  const ax = xs[i - 1]!;
  const az = zs[i - 1]!;
  const dx = xs[i]! - ax;
  const dz = zs[i]! - az;
  const len = Math.hypot(dx, dz) || 1;
  return { x: ax + dx * t, z: az + dz * t, dx: dx / len, dz: dz / len };
}

/** The neighbour tile across `side` of tile `i`, or -1 off the map. */
export function across(width: number, height: number, i: number, side: number): number {
  const x = i % width;
  const y = (i - x) / width;
  const n = NEIGHBOURS[side]!;
  const nx = x + n.x;
  const ny = y + n.y;
  return nx >= 0 && ny >= 0 && nx < width && ny < height ? ny * width + nx : -1;
}

/**
 * Builds the piece across a roundabout on tile `tile` (ADR-0017): in by side `from` in its
 * left-hand lane, onto the circle round the island (centre `cx`, `cz` in metres, lane radius
 * `radius`), clockwise seen from above as traffic keeping left goes, and off by side `to` into its
 * left-hand lane. Leaving by the side it came in by goes all the way round.
 */
export function makeRoundaboutPiece(
  width: number,
  tile: number,
  from: number,
  to: number,
  offset: number,
  cx: number,
  cz: number,
  radius: number,
): Piece {
  const tx = tile % width;
  const ty = (tile - tx) / width;
  const mx = (tx + 0.5) * M;
  const mz = (ty + 0.5) * M;
  const nin = sideNormal(from);
  const hin = { x: -nin.x, z: -nin.z };
  const hout = sideNormal(to);
  const lin = leftOf(hin.x, hin.z);
  const lout = leftOf(hout.x, hout.z);
  const p0 = { x: mx + nin.x * (M / 2) + lin.x * offset, z: mz + nin.z * (M / 2) + lin.z * offset };
  const p3 = {
    x: mx + hout.x * (M / 2) + lout.x * offset,
    z: mz + hout.z * (M / 2) + lout.z * offset,
  };
  // Angles round the island, atan2(z, x): clockwise seen from above (north up) is increasing.
  const armAngle = (side: number): number => ((side - 1) * Math.PI) / 2;
  const SPREAD = (40 * Math.PI) / 180;
  const a0 = armAngle(from) + SPREAD;
  let a1 = armAngle(to) - SPREAD;
  while (a1 <= a0 + 1e-6) a1 += 2 * Math.PI;
  const on = (a: number): { x: number; z: number } => ({
    x: cx + Math.cos(a) * radius,
    z: cz + Math.sin(a) * radius,
  });
  const tangent = (a: number): { x: number; z: number } => ({ x: -Math.sin(a), z: Math.cos(a) });
  const xs: number[] = [];
  const zs: number[] = [];
  const curve = (
    a: { x: number; z: number },
    da: { x: number; z: number },
    b: { x: number; z: number },
    db: { x: number; z: number },
    first: boolean,
  ): void => {
    const k = 0.4 * Math.hypot(b.x - a.x, b.z - a.z);
    const c1 = { x: a.x + da.x * k, z: a.z + da.z * k };
    const c2 = { x: b.x - db.x * k, z: b.z - db.z * k };
    for (let i = first ? 0 : 1; i <= 10; i++) {
      const t = i / 10;
      xs.push(cubic(a.x, c1.x, c2.x, b.x, t));
      zs.push(cubic(a.z, c1.z, c2.z, b.z, t));
    }
  };
  const enter = on(a0);
  const leave = on(a1);
  curve(p0, hin, enter, tangent(a0), true);
  const steps = Math.max(2, Math.ceil((a1 - a0) / ((10 * Math.PI) / 180)));
  for (let i = 1; i <= steps; i++) {
    const p = on(a0 + ((a1 - a0) * i) / steps);
    xs.push(p.x);
    zs.push(p.z);
  }
  curve(leave, tangent(a1), p3, hout, false);
  const ds = new Float64Array(xs.length);
  for (let i = 1; i < xs.length; i++)
    ds[i] = ds[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!);
  return {
    tile,
    from,
    to,
    offset,
    length: ds[xs.length - 1]!,
    xs: Float64Array.from(xs),
    zs: Float64Array.from(zs),
    ds,
  };
}
