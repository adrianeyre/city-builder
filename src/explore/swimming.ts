/**
 * Swimming (`waters.ts`): the front crawl, treading water and floating in a rubber ring, done as
 * poses of the walk cycle's joints (`gait.ts`) with the whole body pitched forward to lie on the
 * water. The Explorer swims in the lido's and the water park's pools; the people the art modelled
 * in them swim lengths, tread water and float about on rings. Pure, so it is unit-tested;
 * `scene/swimmers.ts` draws them.
 */
import type { Pose } from './gait';
import type { Placement } from './placements';
import { pointOn, waterAt, WATER, type PlacedWater } from './waters';

/** How someone is in the water. */
export type SwimStyle = 'crawl' | 'tread' | 'ring';

/** How a body lies in the water: its pose, its pitch forward and how deep its root is. */
export interface SwimBody {
  readonly pose: Pose;
  /** Turned forward about its hips (radians): about a right angle swimming, upright otherwise. */
  readonly pitch: number;
  /** Where its root (the feet's level when standing) is, under the surface (metres). */
  readonly depth: number;
  /** How far forward of where it is the root goes, so the body's middle is there (metres). */
  readonly back: number;
}

/** Metres of water covered by one stroke cycle (both arms) of the crawl. */
export const STROKE = 2.2;

/** Advances a stroke cycle (0 to 1) by `distance` metres swum, or by time when treading. */
export function advanceStroke(
  phase: number,
  distance: number,
  dt: number,
  style: SwimStyle,
): number {
  const next = phase + (style === 'crawl' ? Math.max(distance / STROKE, dt * 0.25) : dt * 0.45);
  return next - Math.floor(next);
}

/**
 * The front crawl at stroke phase `phase`: each arm turns right round, pulling down through the
 * water under the body (from ahead to the thigh) and recovering over it, half a stroke apart; the
 * legs flutter, three kicks to an arm.
 */
export function crawlPose(phase: number): Pose {
  const tau = Math.PI * 2;
  const arm = (p: number): { shoulder: number; elbow: number } => {
    const q = p - Math.floor(p);
    // Lying face down, a shoulder at a half turn reaches ahead; down through the water to the
    // thigh (0), then on round above the water back to ahead, the elbow bent high.
    const shoulder = Math.PI - tau * q;
    const elbow = q < 0.5 ? 0.25 + 0.35 * Math.sin(q * tau) : 0.2 + 1.3 * Math.sin((q - 0.5) * tau);
    return { shoulder, elbow };
  };
  const l = arm(phase);
  const r = arm(phase + 0.5);
  const kick = Math.sin(phase * tau * 3);
  return {
    hipL: 0.22 * kick,
    kneeL: 0.25 + 0.2 * Math.max(0, kick),
    hipR: -0.22 * kick,
    kneeR: 0.25 + 0.2 * Math.max(0, -kick),
    shoulderL: l.shoulder,
    elbowL: l.elbow,
    shoulderR: r.shoulder,
    elbowR: r.elbow,
    bob: 0,
    lean: 0,
    // The head turns to breathe each stroke, to the side of the recovering arm.
    headYaw: 0.7 * Math.max(0, Math.sin(phase * tau - 0.6)) ** 3,
    headPitch: -0.35,
    twist: 0.25 * Math.sin(phase * tau),
  };
}

/** Treading water: upright, the arms sculling out to the sides and the legs cycling slowly. */
export function treadPose(phase: number): Pose {
  const a = phase * Math.PI * 2;
  return {
    hipL: 0.55 + 0.35 * Math.sin(a),
    kneeL: 0.95 + 0.45 * Math.sin(a + 1.2),
    hipR: 0.55 - 0.35 * Math.sin(a),
    kneeR: 0.95 - 0.45 * Math.sin(a + 1.2),
    shoulderL: 0.55,
    elbowL: 0.55,
    shoulderR: 0.55,
    elbowR: 0.55,
    bob: 0,
    lean: 0.05,
    raiseL: 0.7 + 0.3 * Math.sin(a * 2),
    raiseR: 0.7 + 0.3 * Math.sin(a * 2),
  };
}

/** Floating in a rubber ring: sat low through it, arms resting over it, legs dangling and kicking. */
export function ringPose(phase: number): Pose {
  const a = phase * Math.PI * 2;
  return {
    hipL: 0.85 + 0.15 * Math.sin(a),
    kneeL: 0.7 + 0.2 * Math.sin(a + 0.8),
    hipR: 0.85 - 0.15 * Math.sin(a),
    kneeR: 0.7 - 0.2 * Math.sin(a + 0.8),
    shoulderL: 0.35,
    elbowL: 0.3,
    shoulderR: 0.35,
    elbowR: 0.3,
    bob: 0,
    lean: -0.12,
    raiseL: 0.55,
    raiseR: 0.55,
  };
}

/** How a body is in the water for a style, at stroke phase `phase`. */
export function swimBody(style: SwimStyle, phase: number): SwimBody {
  if (style === 'crawl')
    return { pose: crawlPose(phase), pitch: 1.42, depth: WATER.swim + 0.14, back: 1.05 };
  if (style === 'ring') return { pose: ringPose(phase), pitch: 0, depth: 0.88, back: 0 };
  return { pose: treadPose(phase), pitch: 0.12, depth: WATER.tread, back: 0 };
}

/** The radius of a rubber ring (to the middle of its tube) and the tube's radius (metres). */
export const RING = { radius: 0.45, tube: 0.14 } as const;

/** A swimmer in a pool. */
export interface Swimmer {
  readonly id: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  style: SwimStyle;
  phase: number;
  /** Where they are swimming to; null while they rest. */
  target: { x: number; z: number } | null;
  /** Seconds before they set off again. */
  wait: number;
  readonly water: PlacedWater;
  readonly seed: number;
  readonly scale: number;
  /** A ring's colour (an index), or -1 without one. */
  readonly ring: number;
}

/** A seeded random source (mulberry32). */
export function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A baked swimmer in model space (from `bakedPeople.ts`). */
interface ModelSwimmer {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly ring: boolean;
}

/**
 * The swimmers in every placed Building's pools, in world metres: those the art modelled there,
 * and the standing people it modelled in water too deep to stand in (`extra`).
 */
export function placeSwimmers(
  placements: readonly Placement[],
  swimmersOf: (frame: string) => readonly ModelSwimmer[] | undefined,
  waters: readonly PlacedWater[],
  seed: number,
): Swimmer[] {
  const out: Swimmer[] = [];
  const rand = randomFrom(seed ^ 0x5a17);
  for (const p of placements) {
    if (p.kind !== 'building') continue;
    const list = swimmersOf(p.frame);
    if (!list) continue;
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    for (const b of list) {
      const lx = (b.x - p.pivot[0]) * p.scale;
      const lz = (b.z - p.pivot[1]) * p.scale;
      const x = p.x + lx * c + lz * s;
      const z = p.z - lx * s + lz * c;
      const y = p.y + b.y * p.scale * p.sy;
      const water = waterAt(waters, x, z, y, 2.5, 1.2);
      if (!water) continue;
      const id = out.length;
      const style: SwimStyle = b.ring
        ? 'ring'
        : water.kind === 'swim' && rand() < 0.6
          ? 'crawl'
          : 'tread';
      out.push({
        id,
        x,
        z,
        yaw: b.yaw + p.yaw,
        speed: 0,
        style,
        phase: rand(),
        target: null,
        wait: 0.5 + rand() * 4,
        water,
        seed: Math.floor(rand() * 1e9),
        scale: 0.9 + rand() * 0.15,
        ring: b.ring ? Math.floor(rand() * 4) : -1,
      });
    }
  }
  return out;
}

/** How fast each style moves through the water (metres a second). */
const PACE: Record<SwimStyle, number> = { crawl: WATER.speed, tread: 0.35, ring: 0.28 };

/**
 * Moves the swimmers on: each swims to a point across their pool, rests there a while (treading
 * water, or bobbing in their ring) and sets off again; ring floaters drift and turn slowly.
 * `blocked` keeps them clear of the Explorer.
 */
export function stepSwimmers(
  swimmers: readonly Swimmer[],
  dt: number,
  rand: () => number,
  blocked?: (x: number, z: number) => boolean,
): void {
  for (const s of swimmers) {
    let moved = 0;
    if (s.wait > 0) {
      s.wait -= dt;
      s.speed = Math.max(0, s.speed - dt * 1.5);
      if (s.style === 'ring') s.yaw += dt * 0.15 * (s.seed % 2 === 0 ? 1 : -1);
      if (s.wait <= 0) {
        s.target = pointOn(s.water, rand, s.style === 'ring' ? 1.1 : 0.9);
        if (!s.target) s.wait = 2;
      }
    }
    if (s.wait <= 0 && s.target) {
      if (s.style === 'tread' && s.water.kind === 'swim') s.style = 'crawl';
      const dx = s.target.x - s.x;
      const dz = s.target.z - s.z;
      const d = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz);
      let turn = want - s.yaw;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      s.yaw += Math.max(-1.2 * dt, Math.min(1.2 * dt, turn));
      const pace = PACE[s.style];
      s.speed += (pace - s.speed) * Math.min(1, dt * 1.5);
      const step = s.speed * dt * Math.max(0, Math.cos(turn));
      const nx = s.x + Math.sin(s.yaw) * step;
      const nz = s.z + Math.cos(s.yaw) * step;
      if (!blocked?.(nx, nz) && waterAt([s.water], nx, nz, s.water.y, 0.1, 0.1)) {
        s.x = nx;
        s.z = nz;
        moved = step;
      } else s.target = null;
      if (d < 0.8 || !s.target) {
        s.target = null;
        s.wait = s.style === 'ring' ? 4 + rand() * 8 : 1.5 + rand() * 5;
        if (s.style === 'crawl' && rand() < 0.5) s.style = 'tread';
      }
    }
    s.phase = advanceStroke(
      s.phase,
      moved,
      dt,
      s.style === 'crawl' && s.speed < 0.2 ? 'tread' : s.style,
    );
  }
}
