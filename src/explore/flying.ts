/**
 * Flying: arcade handling for the aircraft the player can take at the airport and the helipads,
 * with no physics engine. Pure and run in fixed steps (like `driving.ts`), so the same input flies
 * the same path at any frame rate.
 *
 * Planes (the light aircraft and the airliners) taxi on their wheels like a car with nose-wheel
 * steering, take off once fast enough when the nose is raised, then fly where the nose points:
 * banking turns them, climbing costs speed and diving gains it, and below their stall speed they
 * sink and drop their nose. They land by touching down gently on open ground; anything harder,
 * or flying into a Building, tree or hill, is a crash, after which the aircraft is put back where it
 * last stood safely on the ground (there is no damage).
 *
 * Helicopters spin their rotor up, then lift straight off, hover, fly forwards and back, turn on the
 * spot, climb and descend. They stop against a wall rather than crash, and can land on open ground
 * or a flat roof.
 *
 * Everything stays inside the map, under `CEILING` metres above the ground.
 */
import type { MoveWorld } from './walker';
import type { VehicleState } from './driving';

/** How high above the ground anything may fly, in metres. */
export const CEILING = 320;
/** Gravity, m/s². */
const G = 9.81;

export type AircraftKind = 'plane' | 'helicopter';

export interface AircraftSpec {
  readonly kind: AircraftKind;
  /** Fuselage length, wingspan (or rotor diameter) in metres. */
  readonly length: number;
  readonly span: number;
  /** Planes: lift-off and stall speeds, and the top speed at full throttle in level flight. */
  readonly rotate: number;
  readonly stall: number;
  readonly top: number;
  /** Full-throttle acceleration (m/s²) and nose-wheel base (m). */
  readonly thrust: number;
  readonly wheelbase: number;
  /** How quickly it rolls and pitches (radians a second at full stick). */
  readonly rollRate: number;
  readonly pitchRate: number;
  /** Helicopters: top climb rate (m/s) and turn rate (radians a second). */
  readonly climb: number;
  readonly yawRate: number;
  /** Height of the wing (or rotor) above the wheels: what it can taxi over. */
  readonly wingHeight: number;
  /** The fuselage's width: what people walk round and step out beside. */
  readonly bodyWidth: number;
  /** The pilot's eyes: metres forward of the centre and up from the ground. */
  readonly seat: readonly [number, number];
}

export const AIRCRAFT_SPECS = {
  light: {
    kind: 'plane',
    length: 8.3,
    span: 11,
    rotate: 25,
    stall: 21,
    top: 62,
    thrust: 4.2,
    wheelbase: 3.1,
    rollRate: 1.7,
    pitchRate: 0.9,
    climb: 0,
    yawRate: 0,
    wingHeight: 2.2,
    bodyWidth: 1.3,
    seat: [1.0, 1.75],
  },
  airliner: {
    kind: 'plane',
    length: 17,
    span: 16.6,
    rotate: 36,
    stall: 30,
    top: 95,
    thrust: 6.5,
    wheelbase: 6.7,
    rollRate: 1.1,
    pitchRate: 0.6,
    climb: 0,
    yawRate: 0,
    wingHeight: 1.7,
    bodyWidth: 2.8,
    seat: [7.3, 2.95],
  },
  helicopter: {
    kind: 'helicopter',
    length: 11,
    span: 10.5,
    rotate: 0,
    stall: 0,
    top: 46,
    thrust: 5,
    wheelbase: 3,
    rollRate: 0,
    pitchRate: 0,
    climb: 7,
    yawRate: 1.3,
    wingHeight: 2.6,
    bodyWidth: 2.2,
    seat: [3.7, 1.75],
  },
  /**
   * The rocket on its pad: flown as a helicopter is (straight up off the pad, hovering, turning,
   * flying where it leans), only far faster up, on its engines' thrust; it lands on its legs.
   */
  rocket: {
    kind: 'helicopter',
    length: 12,
    span: 6,
    rotate: 0,
    stall: 0,
    top: 70,
    thrust: 9,
    wheelbase: 3,
    rollRate: 0,
    pitchRate: 0,
    climb: 45,
    yawRate: 0.9,
    wingHeight: 23,
    bodyWidth: 2.4,
    seat: [0, 18.6],
  },
  /** A hot-air balloon: up on the burner, drifting slowly where it is steered, gently down. */
  balloon: {
    kind: 'helicopter',
    length: 16,
    span: 16,
    rotate: 0,
    stall: 0,
    top: 7,
    thrust: 0.8,
    wheelbase: 1.5,
    rollRate: 0,
    pitchRate: 0,
    climb: 3.5,
    yawRate: 0.35,
    wingHeight: 24,
    bodyWidth: 1.6,
    seat: [0, 2.0],
  },
  /** A biplane: slow and nimble, off a grass strip in a few lengths. */
  biplane: {
    kind: 'plane',
    length: 7.6,
    span: 9,
    rotate: 18,
    stall: 15,
    top: 48,
    thrust: 4.8,
    wheelbase: 4.8,
    rollRate: 2.1,
    pitchRate: 1.1,
    climb: 0,
    yawRate: 0,
    wingHeight: 1.1,
    bodyWidth: 1.0,
    seat: [-0.6, 2.4],
  },
} as const satisfies Record<string, AircraftSpec>;

export type AircraftType = keyof typeof AIRCRAFT_SPECS;

/** The aircraft type of a fleet model id, or null for anything that drives. */
export function aircraftType(model: string): AircraftType | null {
  if (model.startsWith('heli-')) return 'helicopter';
  if (model.startsWith('rocket-')) return 'rocket';
  if (model.startsWith('balloon-')) return 'balloon';
  if (model.startsWith('aircraft-biplane')) return 'biplane';
  if (model.startsWith('airliner-')) return 'airliner';
  if (model.startsWith('aircraft-')) return 'light';
  return null;
}

/**
 * The controls, each -1 to 1. Planes: `lever` moves the throttle up or down (and reverses slowly
 * on the ground from idle), `pitch` raises or lowers the nose, `roll` banks right or left (and
 * steers the nose wheel on the ground), `brake` holds the wheel brakes. Helicopters: `forward` flies
 * forwards or back, `turn` turns right or left, `lift` climbs or descends.
 */
export interface FlyInput {
  readonly lever: number;
  readonly pitch: number;
  readonly roll: number;
  readonly brake: boolean;
  readonly forward: number;
  readonly turn: number;
  readonly lift: number;
}

export const NO_FLY: FlyInput = {
  lever: 0,
  pitch: 0,
  roll: 0,
  brake: false,
  forward: 0,
  turn: 0,
  lift: 0,
};

/** Where an aircraft last stood safely: it goes back there after a crash. */
export interface SafePose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

/**
 * An aircraft in flight or on the ground. It is a `VehicleState` too (position, heading, speed,
 * pitch and roll), so it is drawn, left and re-entered like any vehicle.
 */
export interface FlightState extends VehicleState {
  /** Planes: the throttle lever, 0 to 1. */
  throttle: number;
  /** Engine or rotor speed, 0 (stopped) to 1, which turns the propeller or rotor and its sound. */
  rotor: number;
  /** Radians the rotor (or propeller) has turned, for drawing. */
  rotorTurn: number;
  /** Climb rate, m/s. */
  vy: number;
  /** Helicopters: speed sideways (m/s, positive to the right). */
  side: number;
  airborne: boolean;
  /** True for the step in which it crashed (and was put back at `safe`). */
  crashed: boolean;
  safe: SafePose;
}

/** The parts of the city flying needs: the ground (and decks) and the tops of things on it. */
export interface FlyWorld extends MoveWorld {
  /** The height of the highest model (Building, tree, post) at (x, z), or -Infinity. */
  heightAt(x: number, z: number): number;
}

/** The ground (or deck, or water surface) under (x, z), and whether it is water. */
function groundAt(world: FlyWorld, x: number, z: number): { y: number; water: boolean } {
  const s = world.surfaceAt(x, z, 1e6, 0);
  return { y: s?.y ?? 0, water: s?.kind === 'water' };
}

/** What stands under (x, z): the ground, or the top of a model on it if higher. */
function floorAt(world: FlyWorld, x: number, z: number): { y: number; water: boolean } {
  const g = groundAt(world, x, z);
  const top = world.heightAt(x, z);
  return top > g.y ? { y: top, water: false } : g;
}

export function createFlight(state: VehicleState): FlightState {
  return {
    ...state,
    speed: 0,
    throttle: 0,
    rotor: 0,
    rotorTurn: 0,
    vy: 0,
    side: 0,
    airborne: false,
    crashed: false,
    safe: { x: state.x, y: state.y, z: state.z, yaw: state.yaw },
  };
}

/** Speed over the ground (m/s), for the speedometer. */
export function groundSpeed(f: FlightState): number {
  return Math.hypot(f.speed * Math.cos(f.airborne ? f.pitch : 0), f.side);
}

/** Height above what is under it, in metres. */
export function altitude(f: FlightState, world: FlyWorld): number {
  return Math.max(0, f.y - floorAt(world, f.x, f.z).y);
}

/** Whether the player can step out: on the ground and (nearly) stopped. */
export function canLeave(f: FlightState): boolean {
  return !f.airborne && Math.abs(f.speed) < 2 && Math.abs(f.side) < 2;
}

const approach = (v: number, target: number, rate: number): number =>
  v < target ? Math.min(target, v + rate) : Math.max(target, v - rate);

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Puts a crashed aircraft back where it last stood, stopped. */
function crash(f: FlightState): void {
  f.crashed = true;
  f.x = f.safe.x;
  f.y = f.safe.y;
  f.z = f.safe.z;
  f.yaw = f.safe.yaw;
  f.speed = 0;
  f.side = 0;
  f.vy = 0;
  f.pitch = 0;
  f.roll = 0;
  f.steer = 0;
  f.throttle = 0;
  f.airborne = false;
}

/** Turns back towards the map's middle near its edge, and never leaves it. */
function keepInside(f: FlightState, world: FlyWorld, dt: number): void {
  const margin = 40;
  const out =
    f.x < margin || f.z < margin || f.x > world.sizeX - margin || f.z > world.sizeZ - margin;
  if (out && f.airborne) {
    const want = Math.atan2(world.sizeX / 2 - f.x, world.sizeZ / 2 - f.z);
    let diff = want - f.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > Math.PI / 2) f.yaw += Math.sign(diff) * Math.min(Math.abs(diff), 0.9 * dt);
  }
  f.x = clamp(f.x, 1, world.sizeX - 1);
  f.z = clamp(f.z, 1, world.sizeZ - 1);
}

/** Points round a plane on the ground that must not hit anything: nose, tail, and wing tips. */
function taxiBlocked(
  world: FlyWorld,
  spec: AircraftSpec,
  x: number,
  z: number,
  yaw: number,
  y: number,
): boolean {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const hl = spec.length / 2;
  const hs = spec.span / 2;
  const body: [number, number][] = [];
  for (let k = -2; k <= 2; k++) body.push([fx * hl * (k / 2), fz * hl * (k / 2)]);
  for (const [dx, dz] of body) {
    const px = x + dx;
    const pz = z + dz;
    if (px < 0 || pz < 0 || px > world.sizeX || pz > world.sizeZ) return true;
    const g = groundAt(world, px, pz);
    if (g.water && g.y > y - 0.5) return true;
    if (Math.abs(g.y - y) > 1.2) return true;
    if (world.heightAt(px, pz) > y + 0.9) return true;
  }
  for (const s of [-1, 1]) {
    const px = x - fz * hs * s;
    const pz = z + fx * hs * s;
    if (px < 0 || pz < 0 || px > world.sizeX || pz > world.sizeZ) return true;
    if (Math.max(groundAt(world, px, pz).y, world.heightAt(px, pz)) > y + spec.wingHeight)
      return true;
  }
  return false;
}

function stepPlane(
  f: FlightState,
  input: FlyInput,
  world: FlyWorld,
  spec: AircraftSpec,
  dt: number,
) {
  f.throttle = clamp(f.throttle + input.lever * 0.45 * dt, 0, 1);
  // The engine idles while anyone is aboard and follows the lever.
  f.rotor = approach(f.rotor, 0.3 + 0.7 * f.throttle, dt * 0.8);
  const drag = spec.thrust / (spec.top * spec.top);
  const thrust = spec.thrust * f.throttle;

  if (!f.airborne) {
    // Rolling on the wheels: thrust, rolling resistance and the wheel brakes.
    let a = thrust - drag * f.speed * Math.abs(f.speed) - 0.25 * Math.sign(f.speed);
    if (input.brake) a -= Math.sign(f.speed) * Math.min(Math.abs(f.speed) / dt, 6);
    f.speed += a * dt;
    // From idle, pulling the lever back reverses slowly (a push-back at the stand).
    const reversing = f.throttle === 0 && input.lever < 0 && !input.brake && f.speed <= 0.5;
    // Idling, it rolls to a stop (but not while reversing, which starts from a standstill).
    if (f.throttle === 0 && !input.brake && !reversing && Math.abs(f.speed) < 0.3) f.speed = 0;
    if (reversing) f.speed = Math.max(-3, f.speed - 1.5 * dt);
    else if (f.speed < 0 && input.lever >= 0) f.speed = Math.min(0, f.speed + 3 * dt);
    // Nose-wheel steering: full lock at walking pace, very little near lift-off.
    const fast = clamp(Math.abs(f.speed) / spec.rotate, 0, 1);
    const want = input.roll * (0.6 - 0.52 * fast);
    f.steer = approach(f.steer, want, 2.4 * dt);
    const yaw = f.yaw - (f.speed / spec.wheelbase) * Math.tan(f.steer) * dt;
    const nx = f.x + Math.sin(yaw) * f.speed * dt;
    const nz = f.z + Math.cos(yaw) * f.speed * dt;
    if (
      taxiBlocked(world, spec, nx, nz, yaw, f.y) &&
      !taxiBlocked(world, spec, f.x, f.z, f.yaw, f.y)
    ) {
      f.bumped = true;
      f.speed = 0;
    } else {
      f.x = nx;
      f.z = nz;
      f.yaw = yaw;
    }
    const g = groundAt(world, f.x, f.z);
    f.y = approach(f.y, g.y, 6 * dt);
    // Rotate: the nose comes up once fast enough, and it flies when the wings lift it.
    if (input.pitch > 0 && f.speed >= spec.rotate) {
      f.pitch = Math.min(0.22, f.pitch + spec.pitchRate * 0.6 * dt);
      if (f.pitch > 0.06) {
        f.airborne = true;
        f.vy = f.speed * Math.sin(f.pitch);
      }
    } else f.pitch = approach(f.pitch, 0, dt);
    f.roll = approach(f.roll, 0, dt);
    if (Math.abs(f.speed) < 1 && !f.airborne) f.safe = { x: f.x, y: f.y, z: f.z, yaw: f.yaw };
    f.wheelTurn += (f.speed * dt) / 0.35;
    return;
  }

  // In the air: bank to turn, pitch to climb or dive.
  f.steer = 0;
  if (input.roll !== 0) f.roll = clamp(f.roll + input.roll * spec.rollRate * dt, -1.05, 1.05);
  else f.roll = approach(f.roll, 0, 0.9 * dt);
  const lift = clamp(f.speed / spec.stall, 0, 1);
  // Stall protection: near the stall the nose will not come up any further.
  const pitchIn = input.pitch > 0 && f.speed < spec.stall * 1.2 && f.pitch > 0.05 ? 0 : input.pitch;
  f.pitch = clamp(f.pitch + pitchIn * spec.pitchRate * dt, -0.7, 0.6);
  if (lift < 1) f.pitch -= (1 - lift) * 0.9 * dt;
  // A banked plane turns, and holding its nose up in the turn costs a little height.
  const yawRate = (G * Math.tan(f.roll)) / Math.max(f.speed, 12);
  f.yaw -= yawRate * dt;
  f.speed += (thrust - drag * f.speed * f.speed - G * Math.sin(f.pitch)) * dt;
  f.speed = Math.max(0, f.speed);
  // Above the stall the plane goes where its nose points; below it, it sinks.
  const target =
    f.speed * Math.sin(f.pitch) * lift - (1 - lift) * 14 - Math.abs(Math.sin(f.roll)) * 0.8;
  f.vy = approach(f.vy, target, 18 * dt);
  const level = f.speed * Math.cos(f.pitch);
  f.x += Math.sin(f.yaw) * level * dt;
  f.z += Math.cos(f.yaw) * level * dt;
  f.y += f.vy * dt;
  keepInside(f, world, dt);
  const ground = groundAt(world, f.x, f.z);
  if (f.y > ground.y + CEILING) {
    f.y = ground.y + CEILING;
    f.vy = Math.min(0, f.vy);
    f.pitch = Math.min(f.pitch, 0);
  }
  // Into a Building, tree or hill: a crash. Each wing tip counts too.
  const fx = Math.sin(f.yaw);
  const fz = Math.cos(f.yaw);
  for (const [dx, dz, dy] of [
    [fx * spec.length * 0.45, fz * spec.length * 0.45, 0.5],
    [0, 0, 0],
    [-fz * spec.span * 0.45, fx * spec.span * 0.45, -Math.sin(f.roll) * spec.span * 0.45 + 1.5],
    [fz * spec.span * 0.45, -fx * spec.span * 0.45, Math.sin(f.roll) * spec.span * 0.45 + 1.5],
  ] as const) {
    if (world.heightAt(f.x + dx, f.z + dz) > f.y + dy + 0.3) return crash(f);
  }
  if (f.y <= ground.y) {
    const gentle = f.vy > -4.5 && Math.abs(f.roll) < 0.35 && f.pitch > -0.15 && f.pitch < 0.45;
    if (!gentle || ground.water) return crash(f);
    // Touch down: on the wheels, rolling on.
    f.airborne = false;
    f.y = ground.y;
    f.vy = 0;
    f.roll = 0;
    f.speed = level;
  }
}

function stepHeli(
  f: FlightState,
  input: FlyInput,
  world: FlyWorld,
  spec: AircraftSpec,
  dt: number,
) {
  // The rotor runs up over about four seconds; until then it cannot lift.
  f.rotor = approach(f.rotor, 1, dt / 4);
  const ready = f.rotor > 0.95;
  if (!f.airborne) {
    f.speed = approach(f.speed, 0, 6 * dt);
    f.side = approach(f.side, 0, 6 * dt);
    if (ready && input.lift > 0) {
      f.airborne = true;
      f.vy = 0.5;
    } else {
      // Turning on the spot on the ground is allowed (a little, like a pedal turn).
      f.yaw -= input.turn * spec.yawRate * 0.4 * dt * (ready ? 1 : 0);
      f.pitch = approach(f.pitch, 0, dt);
      f.roll = approach(f.roll, 0, dt);
      if (!f.crashed) f.safe = { x: f.x, y: f.y, z: f.z, yaw: f.yaw };
      return;
    }
  }
  f.yaw -= input.turn * spec.yawRate * dt;
  const want = input.forward >= 0 ? input.forward * spec.top : input.forward * spec.top * 0.35;
  f.speed = approach(f.speed, want, spec.thrust * dt);
  f.side = approach(f.side, 0, spec.thrust * dt);
  f.vy = approach(f.vy, input.lift * spec.climb, 6 * dt);
  // The fuselage tilts into the motion: nose down to fly forwards, leaning into turns.
  f.pitch = approach(
    f.pitch,
    -0.22 * (f.speed / spec.top) - (0.08 * (want - f.speed)) / spec.top,
    dt,
  );
  f.roll = approach(f.roll, input.turn * 0.25 * clamp(f.speed / 15, 0.2, 1), 1.2 * dt);
  const fx = Math.sin(f.yaw);
  const fz = Math.cos(f.yaw);
  const nx = f.x + fx * f.speed * dt - fz * f.side * dt;
  const nz = f.z + fz * f.speed * dt + fx * f.side * dt;
  // Against a wall it stops rather than crashing: the rotor's reach is kept clear of anything
  // standing higher than the skids.
  const reach = spec.span / 2;
  const clear = (x: number, z: number, y: number): boolean => {
    for (const [dx, dz] of [
      [0, 0],
      [fx * reach, fz * reach],
      [-fx * reach, -fz * reach],
      [-fz * reach, fx * reach],
      [fz * reach, -fx * reach],
    ] as const)
      if (Math.max(groundAt(world, x + dx, z + dz).y, world.heightAt(x + dx, z + dz)) > y + 0.4)
        return false;
    return true;
  };
  if (clear(nx, nz, f.y)) {
    f.x = nx;
    f.z = nz;
  } else {
    f.bumped = true;
    f.speed = 0;
    f.side = 0;
  }
  f.y += f.vy * dt;
  keepInside(f, world, dt);
  const floor = floorAt(world, f.x, f.z);
  if (f.y > floor.y + CEILING) {
    f.y = floor.y + CEILING;
    f.vy = Math.min(0, f.vy);
  }
  if (f.y <= floor.y) {
    if (floor.water || f.vy < -9) return crash(f);
    f.y = floor.y;
    f.vy = 0;
    // Settles onto the skids when slow and not climbing.
    if (input.lift <= 0 && Math.abs(f.speed) < 6) {
      f.airborne = false;
      f.pitch = 0;
      f.roll = 0;
    }
  }
}

/** Advances an aircraft by one fixed step of `dt` seconds. */
export function stepFlight(
  f: FlightState,
  input: FlyInput,
  world: FlyWorld,
  spec: AircraftSpec,
  dt: number,
): void {
  f.bumped = false;
  f.crashed = false;
  if (spec.kind === 'plane') stepPlane(f, input, world, spec, dt);
  else stepHeli(f, input, world, spec, dt);
  // Rotors turn about 6 times a second at full speed when drawn (faster would strobe); propellers
  // and fans 9.
  f.rotorTurn += f.rotor * (spec.kind === 'helicopter' ? 6 : 9) * Math.PI * 2 * dt;
  const s = world.surfaceAt(f.x, f.z, f.y + 0.5, 1e6);
  f.surface = s?.kind ?? 'ground';
  f.network = f.airborne ? null : (s?.network ?? null);
}

/** Stops the engine (the player got out): the rotor runs down. */
export function idleFlight(f: FlightState, dt: number): void {
  f.rotor = approach(f.rotor, 0, dt / 6);
  f.rotorTurn += f.rotor * 6 * Math.PI * 2 * dt;
  f.throttle = 0;
}
