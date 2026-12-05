/**
 * Driving (#111): arcade handling with no physics engine. A vehicle accelerates, brakes and steers
 * like a bicycle model (it turns about its rear axle), at real-world speeds: about 50 km/h on roads
 * and 110 km/h on the Motorway network, slower off-road. It follows the ground's height over
 * ramps, Approaches and Bridge decks, stops at the shore, and against a Building, tree or Rock face
 * it slides along the obstacle when it meets it at an angle and stops when it hits it head on.
 * There is no damage. Pure and run in fixed steps, so handling is the same at any frame rate.
 */
import type { Surface } from './city';
import type { MoveWorld } from './walker';
import { MOTORWAY_SPEED, OFFROAD_SPEED, ROAD_SPEED, ROCK_DEPTH } from './units';

export interface VehicleSpec {
  /** Body length and width in metres. */
  readonly length: number;
  readonly width: number;
  /** Distance between the axles. */
  readonly wheelbase: number;
  /** Acceleration (m/s²) and top-speed factor (buses are slower). */
  readonly accel: number;
  readonly topFactor: number;
  /**
   * Tracked (a tank): it turns on the spot by running its tracks against each other, at this
   * many radians a second, rather than steering its front wheels.
   */
  readonly skid?: number;
  /** Top speed the same on any ground (m/s), not the road's limit: fairground and water craft. */
  readonly fixedTop?: number;
}

/** Vehicle sizes by kind; a model's own bounds refine length and width when known. */
export const VEHICLE_SPECS = {
  car: { length: 4.3, width: 1.8, wheelbase: 2.6, accel: 4.2, topFactor: 1 },
  van: { length: 5.4, width: 2.0, wheelbase: 3.3, accel: 3.2, topFactor: 0.9 },
  bus: { length: 11, width: 2.5, wheelbase: 6.2, accel: 1.9, topFactor: 0.8 },
  motorbike: { length: 2.1, width: 0.8, wheelbase: 1.4, accel: 5, topFactor: 1.05 },
  /** Pedalled: about 21 km/h on a road. */
  bicycle: { length: 1.75, width: 0.6, wheelbase: 1.05, accel: 1.8, topFactor: 0.42 },
  kart: { length: 1.8, width: 1.2, wheelbase: 1.05, accel: 6, topFactor: 0.75 },
  /** A golf buggy: electric and slow. */
  buggy: { length: 2.4, width: 1.2, wheelbase: 1.65, accel: 2.2, topFactor: 0.45 },
  tractor: { length: 3.8, width: 1.9, wheelbase: 2.2, accel: 2, topFactor: 0.5 },
  /** Fire engines. */
  truck: { length: 8.2, width: 2.5, wheelbase: 4.6, accel: 2.4, topFactor: 0.85 },
  /** A rowing boat or a swan pedalo on a park's lake: walking pace, slow to get going. */
  boat: { length: 2.9, width: 1.3, wheelbase: 1.5, accel: 0.9, topFactor: 0.2 },
  /** A jet ski: quick off the mark, about 60 km/h flat out. */
  jetski: { length: 3.2, width: 1.2, wheelbase: 1.6, accel: 5, topFactor: 1, fixedTop: 16 },
  /** A speedboat with an outboard: about 70 km/h. */
  speedboat: { length: 6.2, width: 2.3, wheelbase: 3.2, accel: 3.5, topFactor: 1, fixedTop: 19 },
  /** A tank: heavy, about 40 km/h on a road, turning on the spot. */
  tank: { length: 7, width: 3.5, wheelbase: 4, accel: 1.8, topFactor: 0.75, skid: 0.75 },
  /** A dodgem: electric, about 12 km/h anywhere, tight turning. */
  dodgem: { length: 2.1, width: 1.4, wheelbase: 1.2, accel: 3.5, topFactor: 1, fixedTop: 3.4 },
  /** A quad bike: nippy off-road as on it. */
  quad: { length: 2.1, width: 1.2, wheelbase: 1.3, accel: 5.5, topFactor: 0.9 },
  /** A monster truck: huge tyres, quick and as happy on the dirt as the road. */
  monster: { length: 5.4, width: 3.4, wheelbase: 3.4, accel: 4.5, topFactor: 1 },
} as const satisfies Record<string, VehicleSpec>;

/** What kind of vehicle a fleet model is, from its id (`car-hatch-red`, `bicycle-hire`...). */
export type VehicleKind = keyof typeof VEHICLE_SPECS;

export function vehicleKind(model: string): VehicleKind {
  if (model.startsWith('tank-')) return 'tank';
  if (model.startsWith('dodgem-')) return 'dodgem';
  if (model.startsWith('quad-')) return 'quad';
  if (model.startsWith('monster-truck')) return 'monster';
  if (model.startsWith('boat-jetski')) return 'jetski';
  if (model.startsWith('boat-speedboat')) return 'speedboat';
  if (model.startsWith('motorhome-')) return 'van';
  if (model.startsWith('bicycle-') || model.startsWith('cycle-')) return 'bicycle';
  if (model.startsWith('moto-')) return 'motorbike';
  if (model.startsWith('gokart-')) return 'kart';
  if (model.startsWith('golf-cart')) return 'buggy';
  if (model.startsWith('tractor-')) return 'tractor';
  if (model.startsWith('boat-')) return 'boat';
  if (model.startsWith('fire-engine') || model.startsWith('truck-')) return 'truck';
  if (model.startsWith('bus-minibus') || model.startsWith('van-')) return 'van';
  if (model.startsWith('bus')) return 'bus';
  return 'car';
}

/** Whether a kind floats (a lake's boats, jet skis and speedboats), moving only on the water. */
export function afloat(kind: VehicleKind): boolean {
  return kind === 'boat' || kind === 'jetski' || kind === 'speedboat';
}

export interface DriveInput {
  /** 0 to 1 each: accelerate and brake (brake reverses once stopped); -1 left to +1 right. */
  readonly throttle: number;
  readonly brake: number;
  readonly steer: number;
  readonly handbrake: boolean;
}

export const NO_DRIVE: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

export interface VehicleState {
  x: number;
  z: number;
  y: number;
  /** Heading: yaw in radians, 0 facing +z (as the walker). */
  yaw: number;
  /** Signed speed along the heading (negative is reversing), m/s. */
  speed: number;
  /** Current steering angle of the front wheels, radians (positive turns right). */
  steer: number;
  /** Nose-up pitch and right-side-down roll, for drawing on slopes. */
  pitch: number;
  roll: number;
  /** Wheel rotation so far (radians), for drawing. */
  wheelTurn: number;
  surface: Surface['kind'];
  network: Surface['network'];
  /** True for the step in which the vehicle hit something. */
  bumped: boolean;
}

export const DRIVE = {
  brake: 9,
  coast: 0.6,
  overSpeed: 3,
  reverseTop: 6,
  maxSteer: 0.6,
  minSteer: 0.12,
  steerRate: 2.6,
  /** A vehicle climbs at most this much between neighbouring points (ramps are gentler). */
  climb: 0.7,
  /** Speed kept when sliding along an obstacle at a glancing angle. */
  slideKeep: 0.75,
  /** Wheel radius for the spinning wheels. */
  wheelRadius: 0.33,
} as const;

export function createVehicle(
  x: number,
  z: number,
  yaw: number,
  world: MoveWorld,
  y: number = 1e6,
): VehicleState {
  const s = world.surfaceAt(x, z, y, DRIVE.climb);
  return {
    x,
    z,
    y: s?.y ?? 0,
    yaw,
    speed: 0,
    steer: 0,
    pitch: 0,
    roll: 0,
    wheelTurn: 0,
    surface: s?.kind ?? 'ground',
    network: s?.network ?? null,
    bumped: false,
  };
}

/** The top speed on a surface: by its network, slower off-road. */
export function topSpeed(surface: Surface | null, spec: VehicleSpec): number {
  if (spec.fixedTop) return spec.fixedTop;
  const base =
    surface?.network === 'motorway'
      ? MOTORWAY_SPEED
      : surface?.network === 'road'
        ? ROAD_SPEED
        : OFFROAD_SPEED;
  return base * spec.topFactor;
}

/** Points round a vehicle's outline at a pose, for collision: corners and along each side. */
export function outline(
  x: number,
  z: number,
  yaw: number,
  spec: VehicleSpec,
): { x: number; z: number }[] {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const rx = -fz;
  const rz = fx;
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  const along = Math.max(2, Math.ceil(spec.length / 1.5));
  const pts: { x: number; z: number }[] = [];
  for (let k = 0; k <= along; k++) {
    const f = -hl + (2 * hl * k) / along;
    for (const s of [-hw, hw]) pts.push({ x: x + fx * f + rx * s, z: z + fz * f + rz * s });
  }
  pts.push({ x: x + fx * hl, z: z + fz * hl }, { x: x - fx * hl, z: z - fz * hl });
  return pts;
}

/**
 * The surface under a vehicle at a pose, or null when it cannot be there: off the map, in water,
 * against something, or with any part of it on ground too far above or below its centre.
 */
export function fits(
  world: MoveWorld,
  x: number,
  z: number,
  yaw: number,
  y: number,
  spec: VehicleSpec,
): Surface | null {
  const centre = world.surfaceAt(x, z, y, DRIVE.climb);
  if (!centre || centre.kind === 'water') return null;
  if (y - centre.y > DRIVE.climb) return null;
  for (const p of outline(x, z, yaw, spec)) {
    if (p.x < 0 || p.z < 0 || p.x > world.sizeX || p.z > world.sizeZ) return null;
    const s = world.surfaceAt(p.x, p.z, centre.y + 0.4, DRIVE.climb + 0.4);
    if (!s || s.kind === 'water') return null;
    // Every wheel stays on ground near the centre's height: no climbing a step, no running off one.
    if (Math.abs(s.y - centre.y) > DRIVE.climb + spec.length * 0.12) return null;
    if (world.hits(p.x, p.z, s.y, 0.05, 'vehicle')) return null;
  }
  // The body keeps clear of a step up by the depth of the Rock face on it.
  const reach = DRIVE.climb + spec.length * 0.12;
  const grown = {
    ...spec,
    length: spec.length + 2 * ROCK_DEPTH,
    width: spec.width + 2 * ROCK_DEPTH,
  };
  for (const p of outline(x, z, yaw, grown)) {
    if (p.x < 0 || p.z < 0 || p.x > world.sizeX || p.z > world.sizeZ) continue;
    if (!world.surfaceAt(p.x, p.z, centre.y, reach)) return null;
  }
  return centre;
}

/** Advances a vehicle by one fixed step of `dt` seconds. */
/**
 * How many points round a pose's outline are blocked (by a wall, a post or the water's edge), for
 * a vehicle that starts wedged: one parked tight between bollards or against a fence must still
 * be able to drive out, so a move that does not make the overlap worse is allowed.
 */
export function blockedPoints(
  world: MoveWorld,
  x: number,
  z: number,
  yaw: number,
  y: number,
  spec: VehicleSpec,
): number {
  const centre = world.surfaceAt(x, z, y, DRIVE.climb);
  if (!centre || centre.kind === 'water') return Infinity;
  let n = 0;
  for (const p of outline(x, z, yaw, spec)) {
    if (p.x < 0 || p.z < 0 || p.x > world.sizeX || p.z > world.sizeZ) {
      n += 1;
      continue;
    }
    const s = world.surfaceAt(p.x, p.z, centre.y + 0.4, DRIVE.climb + 0.4);
    if (!s || s.kind === 'water' || world.hits(p.x, p.z, s.y, 0.05, 'vehicle')) n += 1;
  }
  return n;
}

export function stepVehicle(
  v: VehicleState,
  input: DriveInput,
  world: MoveWorld,
  spec: VehicleSpec,
  dt: number,
): void {
  v.bumped = false;
  const here = world.surfaceAt(v.x, v.z, v.y, DRIVE.climb);
  const top = topSpeed(here, spec);

  // Engine and brakes.
  if (input.handbrake) {
    v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), DRIVE.brake * 1.2 * dt);
  } else if (input.throttle > 0 && v.speed >= -0.1) {
    if (v.speed < top) v.speed = Math.min(top, v.speed + spec.accel * input.throttle * dt);
  } else if (input.brake > 0) {
    if (v.speed > 0.1) v.speed = Math.max(0, v.speed - DRIVE.brake * input.brake * dt);
    else v.speed = Math.max(-DRIVE.reverseTop, v.speed - spec.accel * 0.6 * input.brake * dt);
  } else if (input.throttle > 0 && v.speed < 0) {
    v.speed = Math.min(0, v.speed + DRIVE.brake * dt);
  } else {
    v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), DRIVE.coast * dt);
  }
  // Leaving the road for the grass (or the motorway for a road) slows down to the new limit.
  if (v.speed > top) v.speed = Math.max(top, v.speed - DRIVE.overSpeed * dt);

  // Steering: full lock at walking pace, much less at speed.
  const fast = Math.min(Math.abs(v.speed) / MOTORWAY_SPEED, 1);
  const lock = DRIVE.maxSteer + (DRIVE.minSteer - DRIVE.maxSteer) * fast;
  const want = input.steer * lock;
  const ds = want - v.steer;
  v.steer += Math.sign(ds) * Math.min(Math.abs(ds), DRIVE.steerRate * dt);

  // Turn about the rear axle (positive steer turns right, which lowers the yaw); a tank turns
  // about its middle at the rate its tracks allow, moving or not (reversing, the other way).
  const yawRate = spec.skid
    ? input.steer * spec.skid * (v.speed < -0.3 ? -1 : 1)
    : (v.speed / spec.wheelbase) * Math.tan(v.steer);
  const yaw = v.yaw - yawRate * dt;
  const dx = Math.sin(yaw) * v.speed * dt;
  const dz = Math.cos(yaw) * v.speed * dt;

  let s = fits(world, v.x + dx, v.z + dz, yaw, v.y, spec);
  if (!s && (dx !== 0 || dz !== 0) && !fits(world, v.x, v.z, v.yaw, v.y, spec)) {
    // Wedged where it stands (parked tight at a Building): any move that gets no more stuck.
    const now = blockedPoints(world, v.x, v.z, v.yaw, v.y, spec);
    const next = blockedPoints(world, v.x + dx, v.z + dz, yaw, v.y, spec);
    if (Number.isFinite(next) && next <= now)
      s = world.surfaceAt(v.x + dx, v.z + dz, v.y, DRIVE.climb);
  }
  if (s) {
    v.x += dx;
    v.z += dz;
    v.yaw = yaw;
  } else {
    v.bumped = true;
    // Slide along the obstacle: keep whichever axis of the move still fits. How much speed is
    // kept depends on how glancing the blow was.
    const tryX = fits(world, v.x + dx, v.z, v.yaw, v.y, spec);
    const tryZ = tryX ? null : fits(world, v.x, v.z + dz, v.yaw, v.y, spec);
    const moved = Math.hypot(dx, dz);
    // Scraping along an obstacle scrubs off speed, more the squarer the blow. The vehicle only
    // moves by the part of its motion along the obstacle, so a glancing blow keeps it going.
    const scrub = (fraction: number): void => {
      const loss = (1 - fraction) * 6 * dt;
      v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), loss);
    };
    if (tryX && Math.abs(dx) > 1e-4) {
      v.x += dx;
      s = tryX;
      scrub(Math.abs(dx) / moved);
    } else if (tryZ && Math.abs(dz) > 1e-4) {
      v.z += dz;
      s = tryZ;
      scrub(Math.abs(dz) / moved);
    } else {
      v.speed = 0;
      s = fits(world, v.x, v.z, v.yaw, v.y, spec) ?? here;
    }
    if (Math.abs(v.speed) < 0.05) v.speed = 0;
  }

  if (s) {
    v.surface = s.kind;
    v.network = s.network;
    // Settle onto the ground: up at once, down quickly but smoothly.
    v.y = s.y >= v.y ? s.y : Math.max(s.y, v.y - 12 * dt);
  }
  // Tilt to the slope under the wheels.
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);
  const hl = spec.wheelbase / 2;
  const front = world.surfaceAt(v.x + fx * hl, v.z + fz * hl, v.y + 0.5, DRIVE.climb + 0.5);
  const back = world.surfaceAt(v.x - fx * hl, v.z - fz * hl, v.y + 0.5, DRIVE.climb + 0.5);
  if (front && back) v.pitch = Math.atan2(front.y - back.y, spec.wheelbase);
  const hw = spec.width / 2;
  const right = world.surfaceAt(v.x - fz * hw, v.z + fx * hw, v.y + 0.5, DRIVE.climb + 0.5);
  const left = world.surfaceAt(v.x + fz * hw, v.z - fx * hw, v.y + 0.5, DRIVE.climb + 0.5);
  if (left && right) v.roll = Math.atan2(left.y - right.y, spec.width);
  v.wheelTurn += (v.speed * dt) / DRIVE.wheelRadius;
}
