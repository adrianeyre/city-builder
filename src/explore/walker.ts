/**
 * Walking (#108): the Explorer moves at real-world speeds over the city's surfaces. Pure, and run
 * in fixed time steps (`FixedStep`), so the same input covers the same ground at any frame rate.
 *
 * Rules:
 * - The Explorer follows the ground: up ramps and Approaches, over Bridge decks, through Tunnels.
 * - Steps up of more than `CLIMB` metres are walls (one Elevation step is 2.65 m), so hills are
 *   climbed by their roads and ramps. The body keeps clear of them by its radius and the depth of
 *   the Rock face on them, so it never goes into the rock. Dropping down a single step is allowed; a drop of more (a
 *   Rock face, a Bridge's side) is not.
 * - Buildings, trees and other models block wherever their geometry is at body height.
 * - Water can be waded to `WADE_DEPTH` and no deeper; the map's edge stops everything.
 */
import type { Surface } from './city';
import { glide, rampSpeed, type Gear } from './skateGear';
import { FLOOR_STEP } from './occupancy';
import { ROCK_DEPTH, RUN_SPEED, STEP_METRES, WADE_DEPTH, WALK_SPEED, WATER_SURFACE } from './units';

/** The parts of the city movement needs (the real one is `City3D` plus `Obstacles`). */
export interface MoveWorld {
  /** Map size in metres. */
  readonly sizeX: number;
  readonly sizeZ: number;
  surfaceAt(x: number, z: number, y: number, climb: number): Surface | null;
  hits(x: number, z: number, y: number, r: number, who: 'walker' | 'vehicle'): boolean;
}

/** The Explorer's body: radius, how high a step it takes in its stride, how far it may drop. */
export const WALKER = {
  radius: 0.3,
  climb: 0.55,
  maxDrop: STEP_METRES + 0.2,
  accel: 14,
  gravity: 18,
  turnRate: 10,
} as const;

export interface WalkerState {
  x: number;
  z: number;
  /** Feet height. */
  y: number;
  vx: number;
  vz: number;
  vy: number;
  /** Which way the body faces: yaw in radians, 0 facing +z, increasing anticlockwise from above. */
  facing: number;
  /** Ground under the feet. */
  surface: Surface['kind'];
}

export interface WalkInput {
  /** Forward (+1) and back (-1), and right (+1) and left (-1), from the keys or the stick. */
  readonly forward: number;
  readonly right: number;
  readonly run: boolean;
  /** The camera's yaw: forward moves away from the camera. */
  readonly yaw: number;
  /** In the water (`waters.ts`): wading through a pond, swimming, or floating in a ring. */
  readonly water?: 'wade' | 'swim' | 'ring' | undefined;
  /** On a skateboard, a scooter or rollerskates (`skateGear.ts`): gliding with momentum. */
  readonly gear?: Gear | undefined;
  /** On horseback: walking on, or galloping with run. */
  readonly horse?: boolean | undefined;
}

/** Swimming speeds (metres a second): the crawl, flat out, and paddling a ring. */
export const SWIM_SPEED = { swim: 1.05, sprint: 1.7, ring: 0.6 } as const;
/** A ridden horse's speeds (metres a second), and how fast it speeds up and slows (m/s²). */
export const HORSE_SPEED = { walk: 2.1, gallop: 10, accel: 4 } as const;

export const NO_WALK: WalkInput = { forward: 0, right: 0, run: false, yaw: 0 };

export function createWalker(x: number, z: number, world: MoveWorld): WalkerState {
  const s = world.surfaceAt(x, z, 1e6, 0);
  return {
    x,
    z,
    y: s?.y ?? 0,
    vx: 0,
    vz: 0,
    vy: 0,
    facing: 0,
    surface: s?.kind ?? 'ground',
  };
}

/** Unit vectors of a yaw: forward (+z at yaw 0) and right (-x at yaw 0, as seen facing +z). */
export function yawAxes(yaw: number): { fx: number; fz: number; rx: number; rz: number } {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  return { fx, fz, rx: -fz, rz: fx };
}

/** Where the walker may stand at (x, z), and the surface there; null when it may not. */
export function standAt(
  world: MoveWorld,
  x: number,
  z: number,
  y: number,
  radius: number = WALKER.radius,
): Surface | null {
  if (x < radius || z < radius || x > world.sizeX - radius || z > world.sizeZ - radius) return null;
  const s = world.surfaceAt(x, z, y, WALKER.climb);
  if (!s) return null;
  if (y - s.y > WALKER.maxDrop) return null;
  if (s.kind === 'water' && WATER_SURFACE - s.y > WADE_DEPTH) return null;
  if (world.hits(x, z, s.y, radius, 'walker')) return null;
  if (!clearOfSteps(world, x, z, y, radius + ROCK_DEPTH, WALKER.climb)) return null;
  return s;
}

/**
 * The nearest spot to (x, z) where the walker may stand (feet about `y`): there if it may stand
 * there, else searched outwards in rings to `reach` metres; null when there is none. For someone
 * put where a body cannot be (inside a Building at the start, up on a horse that stood by a rail).
 */
export function freeSpotNear(
  world: MoveWorld,
  x: number,
  z: number,
  y: number,
  reach: number,
): { x: number; z: number; y: number } | null {
  const here = standAt(world, x, z, y + 0.5);
  if (here) return { x, z, y: here.y };
  for (let r = 0.5; r < reach; r += 0.5)
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const s = standAt(world, px, pz, y + 0.6);
      if (s) return { x: px, z: pz, y: s.y };
    }
  return null;
}

/** Directions round a body, for `clearOfSteps`. */
const AROUND = Array.from({ length: 8 }, (_, k) => {
  const a = (k / 8) * Math.PI * 2;
  return { x: Math.cos(a), z: Math.sin(a) };
});

/**
 * Whether every point `reach` metres round (x, z) has a surface within `climb` of `y`: false when
 * something there is a step up too high to climb (a hillside, a Rock face or a Tunnel's wall).
 */
export function clearOfSteps(
  world: MoveWorld,
  x: number,
  z: number,
  y: number,
  reach: number,
  climb: number,
): boolean {
  for (const d of AROUND) {
    const px = x + d.x * reach;
    const pz = z + d.z * reach;
    if (px < 0 || pz < 0 || px > world.sizeX || pz > world.sizeZ) continue;
    if (!world.surfaceAt(px, pz, y, climb)) return false;
  }
  return true;
}

/** Advances the walker by one fixed step of `dt` seconds. */
export function stepWalker(
  state: WalkerState,
  input: WalkInput,
  world: MoveWorld,
  dt: number,
): void {
  // Desired velocity from the input, relative to the camera; diagonal input is not faster.
  const { fx, fz, rx, rz } = yawAxes(input.yaw);
  let ix = input.forward * fx + input.right * rx;
  let iz = input.forward * fz + input.right * rz;
  const len = Math.hypot(ix, iz);
  if (len > 1) {
    ix /= len;
    iz /= len;
  }
  // Wading is slow.
  const wading = state.surface === 'water' || input.water === 'wade';
  const top = input.horse
    ? input.run
      ? HORSE_SPEED.gallop
      : HORSE_SPEED.walk
    : input.water === 'swim'
      ? input.run
        ? SWIM_SPEED.sprint
        : SWIM_SPEED.swim
      : input.water === 'ring'
        ? SWIM_SPEED.ring
        : (input.run && !wading ? RUN_SPEED : WALK_SPEED) * (wading ? 0.6 : 1);
  const tx = ix * top;
  const tz = iz * top;
  const dvx = tx - state.vx;
  const dvz = tz - state.vz;
  const dv = Math.hypot(dvx, dvz);
  // A horse takes a few strides to get up to a gallop, and to pull up.
  const maxDv = (input.horse ? HORSE_SPEED.accel : WALKER.accel) * dt;
  const gear = input.gear && !input.water && state.surface !== 'water' ? input.gear : undefined;
  if (gear) [state.vx, state.vz] = glide(state.vx, state.vz, ix, iz, input.run, gear, dt);
  else if (dv <= maxDv) {
    state.vx = tx;
    state.vz = tz;
  } else {
    state.vx += (dvx / dv) * maxDv;
    state.vz += (dvz / dv) * maxDv;
  }
  const startY = state.y;

  // Move, sliding along whatever is in the way.
  const nx = state.x + state.vx * dt;
  const nz = state.z + state.vz * dt;
  let s = standAt(world, nx, nz, state.y);
  if (s) {
    state.x = nx;
    state.z = nz;
  } else if ((s = standAt(world, nx, state.z, state.y))) {
    state.x = nx;
    state.vz = 0;
  } else if ((s = standAt(world, state.x, nz, state.y))) {
    state.z = nz;
    state.vx = 0;
  } else {
    state.vx = 0;
    state.vz = 0;
    s = world.surfaceAt(state.x, state.z, state.y, WALKER.climb);
  }

  // Follow the ground: step up at once, fall down under gravity.
  if (s) {
    state.surface = s.kind;
    if (s.y >= state.y) {
      state.y = s.y;
      state.vy = 0;
    } else {
      state.vy -= WALKER.gravity * dt;
      state.y = Math.max(s.y, state.y + state.vy * dt);
      if (state.y === s.y) state.vy = 0;
    }
  }

  // Rolling: down a ramp speeds it up, up one slows it (not a fall off a ledge, or a kerb).
  const rose = state.y - startY;
  if (gear && Math.abs(rose) > 1e-4 && Math.abs(rose) < 0.25 && state.vy === 0) {
    const was = Math.hypot(state.vx, state.vz);
    if (was > 1e-6) {
      const k = rampSpeed(was, rose) / was;
      state.vx *= k;
      state.vz *= k;
    }
  }

  // Turn the body towards where it is going.
  const speed = Math.hypot(state.vx, state.vz);
  if (speed > 0.2) {
    const want = Math.atan2(state.vx, state.vz);
    state.facing = turnTowards(state.facing, want, WALKER.turnRate * dt);
  }
}

/** Turns angle `a` towards `b` by at most `step` radians, the short way round. */
export function turnTowards(a: number, b: number, step: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  if (Math.abs(d) <= step) return b;
  return a + Math.sign(d) * step;
}

/**
 * Runs a fixed-step simulation from variable frame times: each frame's time is used up in steps of
 * exactly `step` seconds, and `alpha` says how far the frame is between the last two steps, for
 * smooth drawing.
 */
export class FixedStep {
  private carry = 0;
  alpha = 0;

  readonly step: number;

  constructor(step: number = 1 / 120) {
    this.step = step;
  }

  /** Calls `tick` once per whole step in `dt` seconds (at most `maxSteps`, after a stall). */
  advance(dt: number, tick: (step: number) => void, maxSteps = 30): number {
    this.carry += Math.min(dt, this.step * maxSteps);
    let steps = 0;
    while (this.carry >= this.step) {
      tick(this.step);
      this.carry -= this.step;
      steps += 1;
    }
    this.alpha = this.carry / this.step;
    return steps;
  }
}

export { FLOOR_STEP };

/** The movement world of a city: its surfaces and its obstacles, plus any moving hazards. */
/** How far a road's asphalt stands above the ground under it (metres; the road models' own). */
export const ASPHALT = 0.083;
const ASPHALT_ON = new Set(['road', 'motorway']);

export function moveWorldOf(
  city: {
    width: number;
    height: number;
    surfaceAt(x: number, z: number, y: number, climb: number): Surface | null;
  },
  obstacles: {
    hits(x: number, z: number, y: number, r: number, who: 'walker' | 'vehicle'): boolean;
    floorAt?(
      x: number,
      z: number,
      y: number,
      reach: number,
      who?: 'walker' | 'vehicle',
    ): number | null;
  },
  tileSize: number,
  extra?: (x: number, z: number, y: number, r: number, who: 'walker' | 'vehicle') => boolean,
  /** Whose floors: people on foot also stand on roads' asphalt and pavements. */
  floorsFor: 'walker' | 'vehicle' = 'vehicle',
): MoveWorld {
  return {
    sizeX: city.width * tileSize,
    sizeZ: city.height * tileSize,
    surfaceAt: (x, z, y, climb) => {
      const base = city.surfaceAt(x, z, y, climb);
      if (!base || base.kind === 'tunnel') return base;
      // Model floors (platforms, kerbs, steps) stand on the ground: up to about a metre can be
      // stepped or climbed onto.
      const reach = y + Math.max(climb, FLOOR_STEP) - base.y;
      const f = obstacles.floorAt?.(x, z, base.y, reach, floorsFor) ?? null;
      if (f !== null && f > base.y)
        return { kind: base.kind === 'water' ? 'ground' : base.kind, y: f, network: base.network };
      // On foot in the road: on its asphalt, which stands a few centimetres proud of the ground.
      if (floorsFor === 'walker' && base.kind === 'ground' && ASPHALT_ON.has(base.network ?? ''))
        return { ...base, y: base.y + ASPHALT };
      return base;
    },
    hits: (x, z, y, r, who) =>
      obstacles.hits(x, z, y, r, who) || (extra?.(x, z, y, r, who) ?? false),
  };
}
