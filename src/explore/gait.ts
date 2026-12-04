/**
 * The Explorer's walk and run cycles, done in code with no rig (#109): limbs swing from their
 * joints. The cycle is driven by distance travelled, not time, so a planted foot moves back under
 * the body exactly as fast as the body moves forward and never slides.
 *
 * One cycle is two steps. During a leg's stance (60% of the cycle when walking, less when running)
 * its foot is on the ground and the straight leg's angle is `asin(x / leg)`, where `x` runs back
 * from in front of the hip to behind it exactly as far as the body moves in that time. In its
 * swing the foot comes forward again with the knee bent to clear the ground.
 */
import { RUN_SPEED, WALK_SPEED } from './units';

export interface Pose {
  /** Hip swing (positive forward), knee bend (positive folds the shin back), in radians. */
  readonly hipL: number;
  readonly kneeL: number;
  readonly hipR: number;
  readonly kneeR: number;
  /** Shoulder swing (positive forward) and elbow bend. */
  readonly shoulderL: number;
  readonly elbowL: number;
  readonly shoulderR: number;
  readonly elbowR: number;
  /** Body lift (metres) and forward lean (radians). */
  readonly bob: number;
  readonly lean: number;
  /**
   * Standing about (`visitors.ts`): the head turned (positive to the body's left) and nodded
   * (positive looks down), the torso twisted (positive to the left), and each arm raised out to
   * its side (positive away from the body). Walking and riding leave them at 0.
   */
  readonly headYaw?: number;
  readonly headPitch?: number;
  readonly twist?: number;
  readonly raiseL?: number;
  readonly raiseR?: number;
  /** Each leg out to its side (positive away from the body): a skater's push, a straddle. */
  readonly spreadL?: number;
  readonly spreadR?: number;
  /** Each shin back in under its knee (positive towards the body): legs round a horse's barrel. */
  readonly tuckL?: number;
  readonly tuckR?: number;
}

export const STANDING: Pose = {
  hipL: 0,
  kneeL: 0,
  hipR: 0,
  kneeR: 0,
  shoulderL: 0,
  elbowL: 0.08,
  shoulderR: 0,
  elbowR: 0.08,
  bob: 0,
  lean: 0,
};

/** How far one step reaches at a speed, for a leg of `leg` metres (hip to ankle). */
export function stepLength(speed: number, leg: number): number {
  const run = Math.min(Math.max((speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0), 1);
  // About 0.8 leg lengths walking and 1.75 running: a natural stride for each.
  return leg * (0.8 + 0.95 * run);
}

/** Share of the cycle a foot is on the ground: 0.6 walking down to 0.38 running. */
export function stanceShare(speed: number): number {
  const run = Math.min(Math.max((speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0), 1);
  return 0.6 - 0.22 * run;
}

/**
 * Advances the cycle phase (0 to 1, one cycle = two steps) for `distance` metres covered at
 * `speed`.
 */
export function advancePhase(phase: number, distance: number, speed: number, leg: number): number {
  const cycle = 2 * stepLength(speed, leg);
  const next = phase + distance / cycle;
  return next - Math.floor(next);
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** One leg at cycle phase `p` (0 = heel strike): hip angle and knee bend. */
function leg(
  p: number,
  stance: number,
  step: number,
  len: number,
  run: number,
): { hip: number; knee: number; lift: number } {
  // During stance the body covers `stance` of a cycle (two steps), so the planted foot must sweep
  // back exactly that far: from `stance * step` in front of the hip to as far behind it.
  const reach = Math.min((stance * step) / len, 0.95);
  if (p < stance) {
    // Planted: the foot moves from `reach` in front to `reach` behind, linearly with distance.
    const t = p / stance;
    const x = reach * (1 - 2 * t);
    return { hip: Math.asin(x), knee: 0.06 + 0.18 * run * Math.sin(Math.PI * t), lift: 0 };
  }
  // Swinging forward from behind to in front, the knee folding to clear the ground.
  const t = (p - stance) / (1 - stance);
  const x = reach * (2 * smooth(t) - 1);
  const fold = Math.sin(Math.PI * Math.min(t * 1.15, 1));
  return { hip: Math.asin(x) + 0.12 * fold, knee: (0.9 + 0.7 * run) * fold, lift: fold };
}

/** The pose at cycle phase `phase` when moving at `speed` m/s with legs `len` metres long. */
export function poseAt(phase: number, speed: number, len: number): Pose {
  if (speed < 0.05) return STANDING;
  const run = Math.min(Math.max((speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0), 1);
  const step = stepLength(speed, len);
  const stance = stanceShare(speed);
  const l = leg(phase, stance, step, len, run);
  const r = leg((phase + 0.5) % 1, stance, step, len, run);
  // Arms swing against the legs; elbows bend more when running.
  const swing = (0.35 + 0.45 * run) * Math.sin(phase * Math.PI * 2);
  const reach = Math.min((stance * step) / len, 0.95);
  // The body rises over each planted leg (twice a cycle).
  const bob =
    (len * (1 - Math.cos(Math.asin(reach))) * 0.5 + 0.03 * run) *
    (0.5 + 0.5 * Math.cos(phase * Math.PI * 4));
  return {
    hipL: l.hip,
    kneeL: l.knee,
    hipR: r.hip,
    kneeR: r.knee,
    shoulderL: -swing,
    elbowL: 0.15 + 0.95 * run,
    shoulderR: swing,
    elbowR: 0.15 + 0.95 * run,
    bob,
    lean: 0.04 + 0.16 * run,
  };
}

/**
 * Where a straight leg's foot is, forward of its hip, at hip angle `hip` (metres). Used by the
 * tests: during stance it must move back exactly as far as the body moves forward.
 */
export function footForward(hip: number, len: number): number {
  return Math.sin(hip) * len;
}
