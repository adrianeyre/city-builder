/**
 * People and riders who move round Buildings (the manifest's `actors`): visitors strolling the
 * paths of a park, BMX riders round their course, karts round the track. Each actor in the art is
 * a path with a count; here every one of them becomes a mover with its own place along the path
 * and its own pace, in world metres. Pure, so it is unit-tested; `scene/crowd.ts` draws the movers
 * near the Explorer.
 */
import type { ModelEntry } from './manifest';
import { hash01 } from './parking';
import type { Placement } from './placements';

export type MoverKind = 'walk' | 'jog' | 'ride';

/** One person (or rider) moving along a path. */
export interface Mover {
  readonly id: number;
  readonly kind: MoverKind;
  /** Riders: the fleet model they ride (`bicycle-bmx`, `gokart-red`...). */
  readonly model: string | null;
  /** Path points in world metres, and the distance to each from the first. */
  readonly points: readonly (readonly [number, number, number])[];
  readonly cumulative: readonly number[];
  /** Length of one lap: round the loop, or there and back along an open path. */
  readonly lap: number;
  readonly loop: boolean;
  /** Metres a second, and where along the lap it starts. */
  readonly speed: number;
  readonly offset: number;
  /** Which of the crowd's looks it wears. */
  readonly look: number;
}

/** Where a mover is: position, heading (0 faces +z), nose-up pitch, and its pace. */
export interface MoverPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
}

/** How many different looks the crowd wears. */
export const CROWD_LOOKS = 10;

/** Every mover round the city's Buildings, in id order. */
export function buildingMovers(
  placements: readonly Placement[],
  models: ReadonlyMap<string, ModelEntry>,
  seed: number,
): Mover[] {
  const out: Mover[] = [];
  for (const p of placements) {
    if (p.kind !== 'building') continue;
    const actors = models.get(p.frame)?.actors;
    if (!actors) continue;
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    for (const a of actors) {
      if (a.path.length < 2) continue;
      const points = a.path.map(([x, y, z]): [number, number, number] => {
        const lx = (x - p.pivot[0]) * p.scale;
        const lz = (z - p.pivot[1]) * p.scale;
        return [p.x + lx * c + lz * s, p.y + y * p.scale * p.sy, p.z - lx * s + lz * c];
      });
      const loop = a.loop && points.length > 2;
      const cumulative = [0];
      const ring = loop ? [...points, points[0]!] : points;
      for (let i = 1; i < ring.length; i++) {
        const [x0, , z0] = ring[i - 1]!;
        const [x1, , z1] = ring[i]!;
        cumulative.push(cumulative[i - 1]! + Math.hypot(x1 - x0, z1 - z0));
      }
      const length = cumulative[cumulative.length - 1]!;
      if (length < 0.5) continue;
      const lap = loop ? length : 2 * length;
      for (let k = 0; k < a.n; k++) {
        const id = out.length;
        const r = hash01(seed, p.tile, id);
        out.push({
          id,
          kind: a.kind,
          model: a.kind === 'ride' ? a.model : null,
          points,
          cumulative,
          lap,
          loop,
          // Walkers vary their pace by a fifth either way; riders by a tenth.
          speed: a.speed * (1 + (r - 0.5) * (a.kind === 'ride' ? 0.2 : 0.4)),
          offset: (lap * k) / a.n + r * (lap / a.n) * 0.3,
          look: Math.floor(hash01(seed, id, 7) * CROWD_LOOKS),
        });
      }
    }
  }
  return out;
}

/** Where a mover is after `distance` metres travelled (from its start). */
export function moverAt(m: Mover, distance: number): MoverPose {
  const length = m.cumulative[m.cumulative.length - 1]!;
  let d = (((m.offset + distance) % m.lap) + m.lap) % m.lap;
  let back = false;
  if (!m.loop && d > length) {
    d = m.lap - d;
    back = true;
  }
  const ring = m.loop ? [...m.points, m.points[0]!] : m.points;
  let i = 1;
  while (i < m.cumulative.length - 1 && m.cumulative[i]! < d) i++;
  const a = ring[i - 1]!;
  const b = ring[i]!;
  const seg = m.cumulative[i]! - m.cumulative[i - 1]!;
  const t = seg > 0 ? (d - m.cumulative[i - 1]!) / seg : 0;
  let dx = b[0] - a[0];
  let dz = b[2] - a[2];
  let dy = b[1] - a[1];
  // Round a corner: blend the heading towards the next leg over its last metre or so.
  const next = m.loop || i + 1 < ring.length ? ring[(i + 1) % ring.length] : undefined;
  const toEnd = seg * (1 - t);
  if (next && !back && toEnd < 1.2 && seg > 0) {
    const w = 0.5 * (1 - toEnd / 1.2);
    const nx = next[0] - b[0];
    const nz = next[2] - b[2];
    const nl = Math.hypot(nx, nz) || 1;
    dx = (dx / seg) * (1 - w) + (nx / nl) * w;
    dz = (dz / seg) * (1 - w) + (nz / nl) * w;
  }
  if (back) {
    dx = -dx;
    dz = -dz;
    dy = -dy;
  }
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    z: a[2] + (b[2] - a[2]) * t,
    yaw: Math.atan2(dx, dz),
    pitch: seg > 0 ? Math.atan2(dy, seg) : 0,
  };
}
