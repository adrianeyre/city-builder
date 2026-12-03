/**
 * Skating at the skate park: on a skateboard, a kick scooter or rollerskates the Explorer glides
 * with momentum, pushing off to speed up, carving round rather than turning on the spot, rolling
 * on when the keys are let go, slowing to brake, and gaining speed down a ramp and losing it up
 * one. Each has its own pose: side-on on the board with the knees bent, pushing with the back foot;
 * hands on the scooter's bars, kicking with one foot; and a skater's stride on the skates, each
 * foot pushing out to the side in turn. Pure, so it is unit-tested; `scene/skating.ts` draws the
 * gear.
 */
import type { Pose } from './gait';

/** What the Explorer rides. */
export type Gear = 'skateboard' | 'scooter' | 'skates';

export const GEARS: readonly Gear[] = ['skateboard', 'scooter', 'skates'];

/** What each is called, for the prompts ("take the skateboard"). */
export const GEAR_NAMES: Readonly<Record<Gear, string>> = {
  skateboard: 'skateboard',
  scooter: 'scooter',
  skates: 'rollerskates',
};

/**
 * How each rides (metres and seconds): top speed pushing and pushing hard (Shift), how fast a push
 * speeds it up, how fast it slows rolling free and braking, how fast it carves round (radians a
 * second), and how high the rider stands on it.
 */
export const GEAR_SPEC: Readonly<
  Record<
    Gear,
    {
      top: number;
      boost: number;
      push: number;
      roll: number;
      brake: number;
      turn: number;
      stand: number;
    }
  >
> = {
  skateboard: { top: 5.5, boost: 7.5, push: 2.6, roll: 0.35, brake: 3.5, turn: 2.2, stand: 0.135 },
  scooter: { top: 5, boost: 6.5, push: 2.8, roll: 0.45, brake: 4.5, turn: 2.6, stand: 0.1 },
  skates: { top: 5, boost: 7, push: 3, roll: 0.3, brake: 3, turn: 3, stand: 0.075 },
};

/** Gravity along a ramp: how much of a drop turns into speed (the rest lost to the wheels). */
const RAMP_GAIN = 0.85;
const G = 9.8;

/**
 * The velocity after a step of `dt`: `ix, iz` is the way the keys point (length up to 1), `run`
 * pushes hard. Below walking pace it goes where it is pointed at once; above, it carves round
 * towards it, pushes up to its top speed, brakes when pointed back against the roll, and rolls on
 * slowly losing speed with no keys held.
 */
export function glide(
  vx: number,
  vz: number,
  ix: number,
  iz: number,
  run: boolean,
  gear: Gear,
  dt: number,
): [number, number] {
  const spec = GEAR_SPEC[gear];
  let speed = Math.hypot(vx, vz);
  let heading = speed > 1e-6 ? Math.atan2(vx, vz) : Math.atan2(ix, iz);
  const want = Math.hypot(ix, iz);
  if (want > 0.05) {
    const aim = Math.atan2(ix, iz);
    let turn = aim - heading;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    if (speed < 0.8) {
      // Barely rolling: step round to face the way and push off.
      heading = aim;
      speed += spec.push * want * dt;
    } else if (Math.abs(turn) > 2.2) {
      // Pointed back against the roll: brake (a foot down, a heel drag, a T-stop).
      speed = Math.max(0, speed - spec.brake * dt);
    } else {
      heading += Math.sign(turn) * Math.min(Math.abs(turn), spec.turn * dt);
      const top = run ? spec.boost : spec.top;
      if (speed < top) speed = Math.min(top, speed + spec.push * want * dt * Math.cos(turn / 2));
      else speed = Math.max(top, speed - spec.roll * 4 * dt);
    }
  } else speed = Math.max(0, speed - spec.roll * dt);
  return [Math.sin(heading) * speed, Math.cos(heading) * speed];
}

/**
 * The speed after rising `dy` metres (negative going down) at `speed`: a ramp's drop turns into
 * speed, and a climb takes it away, as a ball rolls.
 */
export function rampSpeed(speed: number, dy: number): number {
  const v2 = speed * speed - 2 * G * dy * RAMP_GAIN;
  return v2 > 0 ? Math.sqrt(v2) : 0;
}

/** Whether the rider is pushing (speeding up) rather than rolling free. */
export function pushing(speed: number, accelerating: boolean, gear: Gear): boolean {
  return accelerating && speed < GEAR_SPEC[gear].top - 0.2;
}

/** How a body rides its gear: the pose, and the body's turn from the way it rolls (radians). */
export interface GearBody {
  readonly pose: Pose;
  /** Turned from the way it rolls: side-on on a skateboard (positive turns the body left). */
  readonly turn: number;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * The pose on a skateboard at stroke phase `phase` (0 to 1 a push), `push` from 0 (riding side-on,
 * knees bent) to 1 (turned forward pushing: the front foot on the board, the back foot sweeping
 * the ground behind).
 */
export function skateboardPose(phase: number, push: number): GearBody {
  const a = phase * Math.PI * 2;
  const sweep = Math.sin(a);
  const lift = Math.max(0, Math.cos(a));
  const p = smooth(Math.min(1, Math.max(0, push)));
  return {
    pose: {
      // The front (left) foot on the board, the back (right) foot riding or pushing.
      hipL: 0.32 * (1 - p) + 0.12 * p,
      kneeL: 0.62 * (1 - p) + 0.4 * p,
      hipR: 0.32 * (1 - p) + p * (-0.15 + 0.45 * sweep),
      kneeR: 0.62 * (1 - p) + p * (0.25 + 0.6 * lift),
      shoulderL: 0.25 * (1 - p) + p * 0.3 * -sweep,
      elbowL: 0.35,
      shoulderR: -0.15 * (1 - p) + p * 0.3 * sweep,
      elbowR: 0.35,
      bob: -0.13 * (1 - p) - 0.06 * p,
      lean: 0.18 + 0.12 * p,
      raiseL: 0.55 * (1 - p) + 0.15 * p,
      raiseR: 0.45 * (1 - p) + 0.15 * p,
      headYaw: 1.25 * (1 - p),
      spreadL: 0.2 * (1 - p),
      spreadR: 0.2 * (1 - p),
    },
    // Side-on (left foot forward) riding; nearly square to the way pushing.
    turn: 1.35 * (1 - p) + 0.3 * p,
  };
}

/**
 * The pose on a kick scooter: hands on the bars, the left foot on the deck, the right foot kicking
 * back along the ground (`push` 1) or resting on the deck behind the other (0).
 */
export function scooterPose(phase: number, push: number): GearBody {
  const a = phase * Math.PI * 2;
  const sweep = Math.sin(a);
  const lift = Math.max(0, Math.cos(a));
  const p = smooth(Math.min(1, Math.max(0, push)));
  return {
    pose: {
      hipL: 0.1 + 0.15 * p,
      kneeL: 0.18 + 0.3 * p,
      hipR: (1 - p) * -0.12 + p * (-0.2 + 0.5 * sweep),
      kneeR: (1 - p) * 0.2 + p * (0.2 + 0.7 * lift),
      shoulderL: 0.72,
      elbowL: 0.55,
      shoulderR: 0.72,
      elbowR: 0.55,
      bob: -0.03 - 0.05 * p,
      lean: 0.12 + 0.1 * p,
      raiseL: 0.12,
      raiseR: 0.12,
    },
    turn: 0,
  };
}

/**
 * A skater's stride on rollerskates at stride phase `phase` (0 to 1 is a push with each foot):
 * each foot pushes out and back to the side in turn while the other glides under the body, the
 * knees bent and the body leaning on, the arms swinging across. Standing still, `speed` 0, upright.
 */
export function skatesPose(phase: number, speed: number, pushingNow: boolean): GearBody {
  const a = phase * Math.PI * 2;
  const s = smooth(Math.min(1, speed / 2));
  const k = pushingNow ? 1 : 0.35;
  const left = Math.max(0, Math.sin(a));
  const right = Math.max(0, -Math.sin(a));
  return {
    pose: {
      hipL: (0.3 - 0.45 * left * k) * s,
      kneeL: (0.5 - 0.3 * left * k) * s + 0.05,
      hipR: (0.3 - 0.45 * right * k) * s,
      kneeR: (0.5 - 0.3 * right * k) * s + 0.05,
      shoulderL: 0.45 * Math.sin(a) * s * k,
      elbowL: 0.3,
      shoulderR: -0.45 * Math.sin(a) * s * k,
      elbowR: 0.3,
      bob: -0.1 * s,
      lean: 0.32 * s,
      spreadL: 0.05 + 0.32 * left * k * s,
      spreadR: 0.05 + 0.32 * right * k * s,
      twist: 0.15 * Math.sin(a) * s * k,
    },
    turn: 0,
  };
}

/** Metres covered by one stroke (both feet on skates, one push on a board or scooter). */
export const STROKE: Readonly<Record<Gear, number>> = {
  skateboard: 3.2,
  scooter: 2.8,
  skates: 3.4,
};

/** The body on its gear. */
export function gearBody(gear: Gear, phase: number, speed: number, push: number): GearBody {
  if (gear === 'skateboard') return skateboardPose(phase, push);
  if (gear === 'scooter') return scooterPose(phase, push);
  return skatesPose(phase, speed, push > 0.5);
}

/** A piece of gear lying about to be picked up: at a skate park, or where the Explorer left it. */
export interface GearSpot {
  readonly id: number;
  readonly gear: Gear;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Taken by the Explorer (and so not lying here). */
  taken: boolean;
}

/** Where the gear lies at a skate park (model space, metres; yaw as a mover's). */
const RACK: readonly { gear: Gear; at: [number, number]; yaw: number }[] = [
  { gear: 'skateboard', at: [4.4, 19.2], yaw: Math.PI / 2 },
  { gear: 'scooter', at: [4.4, 20.6], yaw: Math.PI / 2 },
  { gear: 'skates', at: [4.4, 22], yaw: Math.PI / 2 },
];

/** The gear lying at each skate park (`frame` a skate park's), placed in the city. */
export function placeGear(
  placements: readonly {
    readonly kind: string;
    readonly frame: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
    readonly pivot: readonly [number, number];
    readonly scale: number;
  }[],
): GearSpot[] {
  const out: GearSpot[] = [];
  for (const p of placements) {
    if (p.kind !== 'building' || !/^buildings\/skatepark_/.test(p.frame)) continue;
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    for (const r of RACK) {
      const lx = (r.at[0] - p.pivot[0]) * p.scale;
      const lz = (r.at[1] - p.pivot[1]) * p.scale;
      out.push({
        id: out.length,
        gear: r.gear,
        x: p.x + lx * c + lz * s,
        y: p.y,
        z: p.z - lx * s + lz * c,
        yaw: r.yaw + p.yaw,
        taken: false,
      });
    }
  }
  return out;
}

/** The gear lying nearest (x, z) within reach, if any. */
export function gearNear(
  spots: readonly GearSpot[],
  x: number,
  z: number,
  y: number,
  reach = 1.4,
): GearSpot | null {
  let best: GearSpot | null = null;
  let bestD = reach;
  for (const g of spots) {
    if (g.taken || Math.abs(g.y - y) > 1.5) continue;
    const d = Math.hypot(g.x - x, g.z - z);
    if (d < bestD) {
      best = g;
      bestD = d;
    }
  }
  return best;
}
