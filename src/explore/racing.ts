/**
 * Horse racing at the racecourse: the course is the ring of turf in the racecourse's model,
 * followed round its middle; the horses the art modelled there (with their jockeys) line up at
 * the start, race two laps, ease down to a trot for a lap and line up again. Pure, so the race is
 * unit-tested; `scene/racing.ts` draws the horses and jockeys.
 */
import type { Placement } from './placements';

/** A closed course round a track's middle, at the track's height. */
export interface Course {
  /** Points round the middle (x, z), in order, the last joining the first. */
  readonly points: readonly { x: number; z: number }[];
  /** Arc length at each point; `length` is the whole lap. */
  readonly at: readonly number[];
  readonly length: number;
  /** How wide the track is (metres), and its height. */
  readonly width: number;
  readonly y: number;
}

/**
 * The course round a ring of track (its triangles' corners as x, z pairs): from the middle of the
 * ring, outwards along `bins` directions, the track's nearest and furthest points; the course
 * runs halfway between them. Null when the triangles make no ring.
 */
export function courseFromRing(tris: ArrayLike<number>, y: number, bins = 96): Course | null {
  const n = Math.floor(tris.length / 2);
  if (n < 9) return null;
  // Points along each triangle's edges too, so long thin triangles cover their directions.
  const xs: number[] = [];
  const zs: number[] = [];
  for (let k = 0; k + 5 < tris.length; k += 6)
    for (let e = 0; e < 3; e++) {
      const ax = tris[k + e * 2]!;
      const az = tris[k + e * 2 + 1]!;
      const bx = tris[k + ((e + 1) % 3) * 2]!;
      const bz = tris[k + ((e + 1) % 3) * 2 + 1]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.75));
      for (let s = 0; s < steps; s++) {
        xs.push(ax + ((bx - ax) * s) / steps);
        zs.push(az + ((bz - az) * s) / steps);
      }
    }
  let cx = 0;
  let cz = 0;
  for (let k = 0; k < xs.length; k++) {
    cx += xs[k]!;
    cz += zs[k]!;
  }
  cx /= xs.length;
  cz /= xs.length;
  const near = new Float64Array(bins).fill(Infinity);
  const far = new Float64Array(bins).fill(-Infinity);
  for (let k = 0; k < xs.length; k++) {
    const dx = xs[k]! - cx;
    const dz = zs[k]! - cz;
    const a = Math.atan2(dx, dz);
    const b = Math.floor(((a + Math.PI) / (Math.PI * 2)) * bins) % bins;
    const r = Math.hypot(dx, dz);
    near[b] = Math.min(near[b]!, r);
    far[b] = Math.max(far[b]!, r);
  }
  const mid: number[] = [];
  const widths: number[] = [];
  for (let b = 0; b < bins; b++) {
    if (!Number.isFinite(near[b]!)) return null;
    mid.push((near[b]! + far[b]!) / 2);
    widths.push(far[b]! - near[b]!);
  }
  // A ring, not a disc: the middle stays clear of track all round.
  if (Math.min(...near) < 2) return null;
  // Smoothed round, so the course turns evenly.
  const smooth = mid.map((_, b) => {
    let sum = 0;
    for (let d = -2; d <= 2; d++) sum += mid[(b + d + bins) % bins]!;
    return sum / 5;
  });
  const points = smooth.map((r, b) => {
    const a = ((b + 0.5) / bins) * Math.PI * 2 - Math.PI;
    return { x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r };
  });
  widths.sort((a, b) => a - b);
  return withLengths(points, widths[Math.floor(bins / 2)]!, y);
}

function withLengths(points: { x: number; z: number }[], width: number, y: number): Course {
  const at = [0];
  for (let k = 1; k < points.length; k++)
    at.push(
      at[k - 1]! + Math.hypot(points[k]!.x - points[k - 1]!.x, points[k]!.z - points[k - 1]!.z),
    );
  const last = points.at(-1)!;
  const length = at.at(-1)! + Math.hypot(points[0]!.x - last.x, points[0]!.z - last.z);
  return { points, at, length, width, y };
}

/** A course in model space placed with its Building (world metres). */
export function placeCourse(course: Course, p: Placement): Course {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const points = course.points.map((q) => {
    const lx = (q.x - p.pivot[0]) * p.scale;
    const lz = (q.z - p.pivot[1]) * p.scale;
    return { x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c };
  });
  return withLengths(points, course.width * p.scale, p.y + course.y * p.scale * p.sy);
}

/**
 * Where `s` round the course is, `lane` metres out from its middle (positive outwards, away from
 * the inside rail), and the way along it (yaw, 0 facing +z).
 */
export function courseAt(
  course: Course,
  s: number,
  lane = 0,
): { x: number; z: number; yaw: number } {
  const L = course.length;
  s = ((s % L) + L) % L;
  const { points, at } = course;
  let i = 0;
  let hi = at.length - 1;
  if (s >= at[hi]!) i = hi;
  else {
    while (hi - i > 1) {
      const m = (i + hi) >> 1;
      if (at[m]! <= s) i = m;
      else hi = m;
    }
  }
  const j = (i + 1) % points.length;
  const seg = (j === 0 ? L : at[j]!) - at[i]!;
  const f = seg > 0 ? (s - at[i]!) / seg : 0;
  const a = points[i]!;
  const b = points[j]!;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  // Out from the middle of the course, whichever way round it runs.
  let ox = dz / len;
  let oz = -dx / len;
  const m = middleOf(course);
  if (ox * (a.x - m.x) + oz * (a.z - m.z) < 0) {
    ox = -ox;
    oz = -oz;
  }
  return {
    x: a.x + dx * f + ox * lane,
    z: a.z + dz * f + oz * lane,
    yaw: Math.atan2(dx, dz),
  };
}

const middles = new WeakMap<Course, { x: number; z: number }>();
/** The middle of a course (the average of its points). */
function middleOf(course: Course): { x: number; z: number } {
  let m = middles.get(course);
  if (!m) {
    let x = 0;
    let z = 0;
    for (const p of course.points) {
      x += p.x;
      z += p.z;
    }
    m = { x: x / course.points.length, z: z / course.points.length };
    middles.set(course, m);
  }
  return m;
}

/** One horse (and its jockey) in the race. */
export interface Runner {
  readonly id: number;
  /** How far out from the course's middle it runs (metres). */
  readonly lane: number;
  /** Distance round from the start line, and speed (m/s). */
  s: number;
  speed: number;
  /** Its own pace: how fast it gallops (m/s) and when it kicks for home. */
  readonly pace: number;
  readonly kick: number;
  /** Where it finished (1 the winner), once over the line. */
  place: number;
  readonly seed: number;
  readonly coat: string;
}

/** Race timings and speeds. */
export const RACE = {
  /** Seconds lined up at the start, and laps raced. */
  gate: 7,
  laps: 2,
  /** Galloping speeds (m/s): the slowest horse's and the fastest's. */
  slow: 13.5,
  fast: 16.5,
  /** Easing down after the line, and the lap back to the start at a trot. */
  trot: 4.2,
  /** Room each horse takes across the track and along it (metres). */
  lane: 1.5,
  row: 3.2,
} as const;

export type RacePhase = 'gate' | 'race' | 'back';

/** A race meeting: lining up, racing, and trotting back round to line up again. */
export class Race {
  readonly course: Course;
  readonly runners: Runner[];
  phase: RacePhase = 'gate';
  /** Seconds in this phase. */
  t: number;
  private finished = 0;
  private rand: () => number;
  /** How many races have been run. */
  races = 0;
  /** The gap in the outer rail to ride off the course through, if one was cut (world metres). */
  gap: RailGap | null = null;

  constructor(course: Course, horses: readonly { seed: number; coat: string }[], seed = 0) {
    this.course = course;
    let a = seed >>> 0 || 1;
    this.rand = () => {
      a = (a * 1664525 + 1013904223) >>> 0;
      return a / 4294967296;
    };
    // Across the track in lanes, a second row behind the first if the field is big.
    const across = Math.max(1, Math.floor((course.width - 1) / RACE.lane));
    this.runners = horses.map((h, k) => {
      const col = k % across;
      const row = Math.floor(k / across);
      return {
        id: k,
        lane: (col - (across - 1) / 2) * RACE.lane,
        s: -row * RACE.row,
        speed: 0,
        pace: 0,
        kick: 0,
        place: 0,
        seed: h.seed,
        coat: h.coat,
      };
    });
    this.t = this.rand() * RACE.gate;
    this.shuffle();
  }

  /** New paces for the next race. */
  private shuffle(): void {
    for (const r of this.runners) {
      (r as { pace: number }).pace = RACE.slow + this.rand() * (RACE.fast - RACE.slow);
      (r as { kick: number }).kick = 0.55 + this.rand() * 0.3;
      r.place = 0;
    }
    this.finished = 0;
  }

  /** The distance of the race (metres). */
  get distance(): number {
    return this.course.length * RACE.laps;
  }

  update(dt: number): void {
    this.t += dt;
    const L = this.course.length;
    if (this.phase === 'gate') {
      for (const r of this.runners) r.speed = 0;
      if (this.t >= RACE.gate) {
        this.phase = 'race';
        this.t = 0;
      }
      return;
    }
    if (this.phase === 'race') {
      for (const r of this.runners) {
        const done = r.s / this.distance;
        let target = r.place > 0 ? RACE.trot : r.pace * (done > r.kick ? 1.08 : 0.94);
        // A little surge and fade as they go.
        target *= 1 + 0.03 * Math.sin(this.t * 0.7 + r.seed);
        const accel = r.speed < target ? 3.2 : 2.2;
        r.speed += Math.sign(target - r.speed) * Math.min(Math.abs(target - r.speed), accel * dt);
        r.s += r.speed * dt;
        if (r.place === 0 && r.s >= this.distance) r.place = ++this.finished;
      }
      if (
        this.finished === this.runners.length &&
        this.runners.every((r) => r.speed <= RACE.trot + 0.1)
      ) {
        this.phase = 'back';
        this.t = 0;
      }
      return;
    }
    // Back round at a trot to the start line, each to its place in the line-up.
    let home = 0;
    this.runners.forEach((r, k) => {
      const across = Math.max(1, Math.floor((this.course.width - 1) / RACE.lane));
      const startAt = (RACE.laps + 1) * L - Math.floor(k / across) * RACE.row;
      const left = startAt - r.s;
      const target = left <= 0 ? 0 : Math.min(RACE.trot, Math.max(0.6, left * 0.6));
      r.speed += Math.sign(target - r.speed) * Math.min(Math.abs(target - r.speed), 2.5 * dt);
      r.s = Math.min(startAt, r.s + r.speed * dt);
      if (startAt - r.s <= 0.05) {
        r.s = startAt;
        r.speed = 0;
        home += 1;
      }
    });
    if (home === this.runners.length) {
      for (const r of this.runners) r.s -= (RACE.laps + 1) * L;
      this.phase = 'gate';
      this.t = 0;
      this.races += 1;
      this.shuffle();
    }
  }

  /** Where a runner is in the world, and the way it faces. */
  where(r: Runner): { x: number; z: number; yaw: number } {
    return courseAt(this.course, r.s, r.lane);
  }
}

/**
 * Where a point is against a course: `s` round it (of the nearest point on its middle) and `out`
 * metres out from the middle (positive outwards, away from the infield).
 */
export function courseFrame(course: Course, x: number, z: number): { s: number; out: number } {
  const { points, at, length } = course;
  const m = middleOf(course);
  let best = Infinity;
  let s = 0;
  let px = 0;
  let pz = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / len2));
    const qx = a.x + dx * t;
    const qz = a.z + dz * t;
    const d = Math.hypot(x - qx, z - qz);
    if (d < best) {
      best = d;
      s = at[i]! + Math.sqrt(len2) * t;
      px = qx;
      pz = qz;
    }
  }
  const outwards = Math.hypot(x - m.x, z - m.z) >= Math.hypot(px - m.x, pz - m.z);
  return { s: s % length, out: outwards ? best : -best };
}

/**
 * A gap cut in a course's outer rail (and the hedge along it), to ride off the course through: its
 * middle `s` round the course, `half` its half-length along it, and `from` to `to` how far out
 * from the course's middle it cuts (metres).
 */
export interface RailGap {
  readonly s: number;
  readonly half: number;
  readonly from: number;
  readonly to: number;
}

/** Whether a point (as `courseFrame` has it) is in a rail gap. */
export function inRailGap(course: Course, gap: RailGap, f: { s: number; out: number }): boolean {
  if (f.out < gap.from || f.out > gap.to) return false;
  const L = course.length;
  let ds = Math.abs(f.s - gap.s) % L;
  if (ds > L / 2) ds = L - ds;
  return ds <= gap.half;
}

/** Rail gaps: wide enough to ride a horse through, and how far clear beyond it must be (metres). */
export const RAIL_GAP = { half: 3.2, inside: 1, outside: 2.6, clear: 9 } as const;

/**
 * Where to cut a gap in a course's outer rail: the place where nothing but the rail and the hedge
 * (`cut` things, which the gap takes out) stands across the way out for `RAIL_GAP.clear` metres
 * beyond it, nearest the edge of the ground (`bounds`), so the rider is soon out into the city.
 * `things` are what stands at body height round the course; null when there is nowhere clear.
 */
export function chooseRailGap(
  course: Course,
  things: readonly { x: number; z: number; cut: boolean }[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): RailGap | null {
  const from = course.width / 2 - RAIL_GAP.inside;
  const to = course.width / 2 + RAIL_GAP.outside;
  // Only what is out beyond the inside of the outer rail matters.
  const frames = things
    .map((t) => ({ ...courseFrame(course, t.x, t.z), cut: t.cut }))
    .filter((f) => f.out >= from);
  let best: RailGap | null = null;
  let bestExit = Infinity;
  for (let i = 0; i < course.points.length; i++) {
    const s = course.at[i]!;
    const gap: RailGap = { s, half: RAIL_GAP.half, from, to };
    // Anything in the way: in the gap and not to be cut, or beyond it in the way out.
    const wide: RailGap = { s, half: RAIL_GAP.half + 0.5, from, to: to + RAIL_GAP.clear };
    let blocked = false;
    for (const f of frames) {
      if (!inRailGap(course, wide, f)) continue;
      if (f.cut && f.out <= to) continue;
      blocked = true;
      break;
    }
    if (blocked) continue;
    // How far it is from the gap straight out to the edge of the ground.
    const a = courseAt(course, s, to);
    const b = courseAt(course, s, to + 1);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const exit = Math.min(
      dx > 1e-6 ? (bounds.maxX - a.x) / dx : dx < -1e-6 ? (bounds.minX - a.x) / dx : Infinity,
      dz > 1e-6 ? (bounds.maxZ - a.z) / dz : dz < -1e-6 ? (bounds.minZ - a.z) / dz : Infinity,
    );
    if (exit < bestExit) {
      bestExit = exit;
      best = gap;
    }
  }
  return best;
}
