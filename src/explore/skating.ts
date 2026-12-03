/**
 * Ice skating (the ice rink's room, `venues.ts`): on the ice the Explorer glides. Pushing (a move
 * key) strides them faster along the way they ask to go; their path carves round towards it
 * rather than turning on the spot; let go and they glide on, slowing only a little; pushing
 * against their way of going stops them in a spray of ice. The boards bounce them off. The stride
 * pose pushes each skate out to the side in turn, arms swinging across, crouched and leaning into
 * the turns. Pure, so it is unit-tested.
 */
import type { Pose } from './gait';
import { yawAxes, turnTowards, type WalkInput, type WalkerState } from './walker';

export const SKATE = {
  /** Top speeds pushing (metres a second), and running (sprinting on skates). */
  top: 5.2,
  sprint: 7.4,
  /** Pushing's acceleration, a stop's deceleration, and gliding's friction (m/s²). */
  push: 2.6,
  stop: 7,
  glide: 0.22,
  /** How fast the path carves round (radians a second) at low and high speed. */
  carveSlow: 4.2,
  carveFast: 1.6,
  /** Metres covered by one stride cycle (two pushes). */
  stride: 4.2,
  /** How much of a skater's speed survives bouncing off the boards. */
  bounce: 0.35,
} as const;

/** A skater's motion between frames: their velocity, stride and lean. */
export interface Skate {
  vx: number;
  vz: number;
  /** Stride cycle (0 to 1; a push at each half). */
  phase: number;
  /** How hard they are pushing now (0 gliding to 1). */
  effort: number;
  /** Leaning into a turn (radians, positive to the left), and stopping (0 to 1). */
  lean: number;
  stopping: number;
}

export function createSkate(): Skate {
  return { vx: 0, vz: 0, phase: 0, effort: 0, lean: 0, stopping: 0 };
}

/**
 * Steps a skater on the ice for `dt` seconds. `blocked(x, z)` says where they may not go (the
 * boards); `normal(x, z)` points away from the boards there, to bounce off.
 */
export function stepSkater(
  w: WalkerState,
  s: Skate,
  input: WalkInput,
  dt: number,
  blocked: (x: number, z: number) => boolean,
  normal: (x: number, z: number) => { x: number; z: number },
): void {
  const { fx, fz, rx, rz } = yawAxes(input.yaw);
  let ix = input.forward * fx + input.right * rx;
  let iz = input.forward * fz + input.right * rz;
  const len = Math.hypot(ix, iz);
  if (len > 1) {
    ix /= len;
    iz /= len;
  }
  let speed = Math.hypot(s.vx, s.vz);
  let heading = speed > 0.05 ? Math.atan2(s.vx, s.vz) : w.facing;
  let turned = 0;
  let effort = 0;
  let stopping = 0;
  if (len > 0.1) {
    const want = Math.atan2(ix, iz);
    let diff = want - heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (speed > 1 && Math.abs(diff) > 2.2) {
      // Pushing against the way of going: a hockey stop.
      stopping = 1;
      speed = Math.max(0, speed - SKATE.stop * dt);
    } else {
      // Carve round towards it, then push on.
      const t = Math.min(1, speed / SKATE.top);
      const carve = (SKATE.carveSlow + (SKATE.carveFast - SKATE.carveSlow) * t) * dt;
      const before = heading;
      heading = speed < 0.4 ? want : turnTowards(heading, want, carve);
      turned = heading - before;
      const top = input.run ? SKATE.sprint : SKATE.top;
      if (speed < top) {
        effort = Math.min(1, len);
        speed = Math.min(top, speed + SKATE.push * effort * dt * (input.run ? 1.3 : 1));
      } else speed = Math.max(top, speed - SKATE.glide * 4 * dt);
    }
  } else speed = Math.max(0, speed - (SKATE.glide + 0.015 * speed * speed) * dt);
  s.vx = Math.sin(heading) * speed;
  s.vz = Math.cos(heading) * speed;
  const nx = w.x + s.vx * dt;
  const nz = w.z + s.vz * dt;
  if (blocked(nx, nz)) {
    // Off the boards: the part of the velocity into them is turned back, softened.
    const n = normal(w.x, w.z);
    const into = s.vx * n.x + s.vz * n.z;
    if (into < 0) {
      s.vx -= (1 + SKATE.bounce) * into * n.x;
      s.vz -= (1 + SKATE.bounce) * into * n.z;
    }
    const bx = w.x + s.vx * dt;
    const bz = w.z + s.vz * dt;
    if (!blocked(bx, bz)) {
      w.x = bx;
      w.z = bz;
    }
  } else {
    w.x = nx;
    w.z = nz;
  }
  w.vx = s.vx;
  w.vz = s.vz;
  speed = Math.hypot(s.vx, s.vz);
  if (speed > 0.2) w.facing = turnTowards(w.facing, Math.atan2(s.vx, s.vz), 8 * dt);
  else if (len > 0.1) w.facing = turnTowards(w.facing, Math.atan2(ix, iz), 6 * dt);
  // Leaning into the turn: the faster and tighter, the further.
  const rate = dt > 0 ? turned / dt : 0;
  const want = Math.max(-0.45, Math.min(0.45, rate * speed * 0.16));
  s.lean += (want - s.lean) * Math.min(1, dt * 6);
  s.effort += (effort - s.effort) * Math.min(1, dt * 4);
  s.stopping += (stopping - s.stopping) * Math.min(1, dt * 8);
  // Each push carries the skater on a stride's length; gliding, the stride slowly settles.
  if (s.effort > 0.1) {
    const next = s.phase + (speed * dt) / SKATE.stride + dt * 0.35 * s.effort;
    s.phase = next - Math.floor(next);
  }
}

/**
 * The skating pose: crouched over the skates, leaning forward, pushing each skate out to the side
 * in turn (`effort` how hard), the arms swinging across against the legs; stopping, side on and
 * low. Gliding, the legs come together under the body.
 */
export function skatePose(phase: number, effort: number, stopping = 0): Pose {
  const a = phase * Math.PI * 2;
  // The left skate pushes in the first half of a cycle, the right in the second.
  const pushL = Math.max(0, Math.sin(a)) * effort;
  const pushR = Math.max(0, -Math.sin(a)) * effort;
  const swing = 0.55 * effort * Math.sin(a);
  const crouch = 0.3 + 0.15 * effort + 0.25 * stopping;
  return {
    hipL: crouch + 0.1 - 0.4 * pushL,
    kneeL: 0.45 + 0.25 * effort - 0.25 * pushL + 0.2 * stopping,
    hipR: crouch + 0.1 - 0.4 * pushR,
    kneeR: 0.45 + 0.25 * effort - 0.25 * pushR + 0.2 * stopping,
    spreadL: 0.08 + 0.42 * pushL + 0.25 * stopping,
    spreadR: 0.08 + 0.42 * pushR + 0.1 * stopping,
    shoulderL: swing,
    elbowL: 0.35,
    shoulderR: -swing,
    elbowR: 0.35,
    raiseL: 0.18 + 0.2 * stopping,
    raiseR: 0.18 + 0.2 * stopping,
    bob: -0.06 - 0.1 * crouch,
    lean: 0.25 + 0.18 * effort,
    twist: 0.18 * effort * Math.sin(a),
  };
}
