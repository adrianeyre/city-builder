/**
 * Rides in Explore: an observation wheel, a carousel, a drop tower, a roller coaster and a
 * helter-skelter, from the rides the art records on their Buildings (`RideSpec`). Each ride runs
 * on its own, moving its parts (separate models in the Building's coordinates), and the Explorer
 * can get on: E near its boarding point, then the ride carries them and the camera rides along.
 *
 * Everything here is in the Building's model space (metres); the scene places it with the
 * Building's own matrix. Pure apart from Three.js maths, so the motion is unit-tested.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { RideSeat, RideSpec, Vec3 } from './manifest';
import type { Ride as SeatShape } from './riding';

/** A moving part of a ride, placed for this frame: its model and its transform. */
export interface PartPose {
  readonly frame: string;
  readonly matrix: Matrix4;
}

/** Where the Explorer is on a ride, in the Building's model space. */
export interface RiderPose {
  /** The Figure's seat point (or feet when standing). */
  readonly at: Vector3;
  /** The rider's frame: the Figure faces its +z with its +y up. */
  readonly turn: Quaternion;
  /** How they sit (a seat shape for the Figure's ride pose), or null when standing. */
  readonly seat: SeatShape | null;
  /** The eyes, from `at` along the rider's up. */
  readonly eye: number;
  /** Hidden inside the ride (climbing the helter-skelter's tower). */
  readonly hidden: boolean;
}

/** How each ride seats its rider: the hips at the seat point, hands and feet round them. */
const SEATS = {
  bench: { style: 'seated', hip: [0, 0.05], grips: [0.28, 0.25], feet: [0.42, -0.4], side: 0 },
  horse: { style: 'astride', hip: [0, 0.04], grips: [0.24, 0.42], feet: [0.08, -0.5], side: 0 },
  harness: { style: 'seated', hip: [0, 0.05], grips: [0.12, 0.5], feet: [0.3, -0.45], side: 0 },
  car: { style: 'seated', hip: [0, 0.05], grips: [0.34, 0.35], feet: [0.5, -0.2], side: 0 },
  mat: { style: 'seated', hip: [0, 0.08], grips: [0.12, 0.2], feet: [0.62, 0.04], side: 0 },
} as const satisfies Record<string, SeatShape>;

const UP = new Vector3(0, 1, 0);
/** A capsule's deck: the top of its solid skirt, above its floor (metres). */
const WHEEL_DECK = 0.85;
const G = 9.81;

const v3 = (p: Vec3): Vector3 => new Vector3(p[0], p[1], p[2]);
/** The turn of a rider facing `yaw` (0 facing +z) upright. */
const yawTurn = (yaw: number): Quaternion => new Quaternion().setFromAxisAngle(UP, yaw);
/** Rotation of a vector about +y by `a` (Three.js rotation.y). */
function rotY(v: Vector3, a: number): Vector3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Vector3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}
/** 0 to 1 and back: eased in and out. */
const ease = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t)));

/** A ride's behaviour; `RideState` picks one for each kind. */
export interface RideState {
  readonly spec: RideSpec;
  /** Advances the ride by `dt` seconds. */
  update(dt: number): void;
  /** Its moving parts, placed. */
  parts(): PartPose[];
  /** Whether the Explorer can get on now. */
  canBoard(): boolean;
  /** Gets the Explorer on, nearest the point `near` (model space) where there is a choice. */
  board(near: Vector3): boolean;
  /** Where the Explorer is, while on. */
  rider(): RiderPose | null;
  /** Whether they can get off now. */
  canLeave(): boolean;
  /** The ride is over: they get off. */
  readonly done: boolean;
  leave(): void;
  /** What the prompt says while on (with "E: " when they can get off). */
  readonly label: string;
}

export function createRide(spec: RideSpec, seed = 0): RideState {
  switch (spec.kind) {
    case 'wheel':
      return new WheelRide(spec, seed);
    case 'carousel':
      return new CarouselRide(spec, seed);
    case 'drop':
      return new DropRide(spec, seed);
    case 'coaster':
      return new CoasterRide(spec, seed);
    case 'slide':
      return new SlideRide(spec);
  }
}

/** What the prompt offers near a ride. */
export function boardText(spec: RideSpec): string {
  return {
    wheel: 'E: ride the observation wheel',
    carousel: 'E: ride the carousel',
    drop: 'E: ride the drop tower',
    coaster: 'E: ride the roller coaster',
    slide: 'E: go down the helter-skelter',
  }[spec.kind];
}

// ---------------------------------------------------------------------------------------------

type Spec<K extends RideSpec['kind']> = Extract<RideSpec, { kind: K }>;

/** An observation wheel: turns steadily; the Explorer sits on a capsule's bench for one turn. */
export class WheelRide implements RideState {
  readonly spec: Spec<'wheel'>;
  /** The rim's turn, radians (anticlockwise seen from +z, carrying the capsules up from +x). */
  angle: number;
  private cab = -1;
  private travelled = 0;
  done = false;
  private readonly cabFrames: string[];

  constructor(spec: Spec<'wheel'>, seed = 0) {
    this.spec = spec;
    this.angle = ((seed * 0.37) % 1) * Math.PI * 2;
    this.cabFrames = [];
    for (let j = 0; spec.parts[`cab${j}`]; j++) this.cabFrames.push(spec.parts[`cab${j}`]!);
  }

  /** Capsule k's angle round the hub (-pi/2 is the bottom, at the platform). */
  cabAngle(k: number): number {
    return -Math.PI / 2 + (Math.PI * 2 * k) / this.spec.cabs + this.angle;
  }

  /** Capsule k's pivot. */
  pivotOf(k: number): Vector3 {
    const a = this.cabAngle(k);
    const { hub, radius } = this.spec;
    return new Vector3(hub[0] + radius * Math.cos(a), hub[1] + radius * Math.sin(a), hub[2]);
  }

  update(dt: number): void {
    const step = (dt * Math.PI * 2) / this.spec.period;
    this.angle = (this.angle + step) % (Math.PI * 2);
    if (this.cab >= 0) {
      this.travelled += step;
      if (this.travelled >= Math.PI * 2 - 0.02) this.done = true;
    }
  }

  parts(): PartPose[] {
    const { hub, pivot } = this.spec;
    const out: PartPose[] = [
      {
        frame: this.spec.parts['wheel']!,
        matrix: new Matrix4()
          .makeTranslation(hub[0], hub[1], hub[2])
          .multiply(new Matrix4().makeRotationZ(this.angle))
          .multiply(new Matrix4().makeTranslation(-hub[0], -hub[1], -hub[2])),
      },
    ];
    for (let k = 0; k < this.spec.cabs; k++) {
      const p = this.pivotOf(k);
      out.push({
        frame: this.cabFrames[k % this.cabFrames.length]!,
        matrix: new Matrix4().makeTranslation(p.x - pivot[0], p.y - pivot[1], p.z - pivot[2]),
      });
    }
    return out;
  }

  canBoard(): boolean {
    return this.cab < 0;
  }

  board(): boolean {
    if (this.cab >= 0) return false;
    // The capsule nearest the bottom: it is at the platform, or just leaving or arriving.
    let best = 0;
    let gap = Infinity;
    for (let k = 0; k < this.spec.cabs; k++) {
      let d = this.cabAngle(k) + Math.PI / 2;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) < gap) {
        gap = Math.abs(d);
        best = k;
      }
    }
    this.cab = best;
    this.travelled = 0;
    this.done = false;
    return true;
  }

  rider(): RiderPose | null {
    if (this.cab < 0) return null;
    // Seated at the back (-z) of the capsule, on its deck above the solid skirt (0.8 m up),
    // facing out across it (+z) over the city through the glazed band.
    const p = this.pivotOf(this.cab);
    const at = new Vector3(p.x, p.y - this.spec.hang + WHEEL_DECK, p.z - 0.55);
    return { at, turn: yawTurn(0), seat: SEATS.bench, eye: 0.68, hidden: false };
  }

  canLeave(): boolean {
    return this.cab >= 0 && (this.travelled < 0.12 || this.done);
  }

  leave(): void {
    this.cab = -1;
    this.done = false;
  }

  get label(): string {
    return this.canLeave() ? 'E: get off' : 'Riding the observation wheel';
  }
}

/** A carousel: turns steadily; the Explorer rides a free horse and gets off when they like. */
export class CarouselRide implements RideState {
  readonly spec: Spec<'carousel'>;
  /** The roundabout's turn about +y (negative: the horses go round the way they face). */
  angle: number;
  private seat: RideSeat | null = null;
  readonly done = false;

  constructor(spec: Spec<'carousel'>, seed = 0) {
    this.spec = spec;
    this.angle = -((seed * 0.61) % 1) * Math.PI * 2;
  }

  update(dt: number): void {
    this.angle = (this.angle - (dt * Math.PI * 2) / this.spec.period) % (Math.PI * 2);
  }

  private turned(p: Vec3): Vector3 {
    const c = v3(this.spec.centre);
    return rotY(v3(p).sub(c), this.angle).add(c);
  }

  parts(): PartPose[] {
    const c = this.spec.centre;
    return [
      {
        frame: this.spec.parts['carousel']!,
        matrix: new Matrix4()
          .makeTranslation(c[0], c[1], c[2])
          .multiply(new Matrix4().makeRotationY(this.angle))
          .multiply(new Matrix4().makeTranslation(-c[0], -c[1], -c[2])),
      },
    ];
  }

  canBoard(): boolean {
    return this.seat === null;
  }

  board(near: Vector3): boolean {
    if (this.seat) return false;
    let best: RideSeat | null = null;
    let gap = Infinity;
    for (const s of this.spec.seats) {
      const d = this.turned(s.at).distanceTo(near);
      if (d < gap) {
        gap = d;
        best = s;
      }
    }
    this.seat = best;
    return best !== null;
  }

  rider(): RiderPose | null {
    if (!this.seat) return null;
    return {
      at: this.turned(this.seat.at),
      turn: yawTurn(this.seat.yaw + this.angle),
      seat: SEATS.horse,
      eye: 0.8,
      hidden: false,
    };
  }

  canLeave(): boolean {
    return this.seat !== null;
  }

  leave(): void {
    this.seat = null;
  }

  get label(): string {
    return 'E: get off';
  }
}

/** The drop tower's cycle: seconds in each phase. */
export const DROP = { wait: 9, rise: 14, hold: 3, brake: 1.6 } as const;

/** A drop tower: waits at the bottom, hauls its riders up the mast, holds them, and drops. */
export class DropRide implements RideState {
  readonly spec: Spec<'drop'>;
  phase: 'wait' | 'rise' | 'hold' | 'fall' | 'brake' = 'wait';
  /** Seconds into the phase. */
  t: number;
  /** The gondola's height (of the point modelled at `rest`). */
  y: number;
  private vy = 0;
  private seat: RideSeat | null = null;
  private rode = false;
  done = false;

  constructor(spec: Spec<'drop'>, seed = 0) {
    this.spec = spec;
    this.t = (seed * 2.3) % DROP.wait;
    this.y = spec.low[1];
  }

  /** Where the brakes take over on the way down: the last fifth of the drop. */
  private get brakeAt(): number {
    const { low, high } = this.spec;
    return low[1] + (high[1] - low[1]) * 0.2;
  }

  update(dt: number): void {
    const { low, high } = this.spec;
    this.t += dt;
    switch (this.phase) {
      case 'wait':
        this.y = low[1];
        if (this.t >= DROP.wait) this.next('rise');
        break;
      case 'rise':
        this.y = low[1] + (high[1] - low[1]) * ease(this.t / DROP.rise);
        if (this.t >= DROP.rise) this.next('hold');
        break;
      case 'hold':
        this.y = high[1];
        if (this.t >= DROP.hold) {
          this.next('fall');
          this.vy = 0;
        }
        break;
      case 'fall':
        this.vy -= G * dt;
        this.y += this.vy * dt;
        if (this.y <= this.brakeAt) this.next('brake');
        break;
      case 'brake': {
        // Even deceleration to a stop at the bottom.
        const left = this.y - low[1];
        const a = left > 0.01 ? (this.vy * this.vy) / (2 * left) : 0;
        this.vy = Math.min(0, this.vy + a * dt);
        this.y = Math.max(low[1], this.y + this.vy * dt);
        if (this.y <= low[1] + 0.02 || this.t > DROP.brake * 3) {
          this.y = low[1];
          this.vy = 0;
          this.next('wait');
          if (this.seat && this.rode) this.done = true;
        }
        break;
      }
    }
    if (this.seat && this.phase !== 'wait') this.rode = true;
  }

  private next(phase: DropRide['phase']): void {
    this.phase = phase;
    this.t = 0;
  }

  /** How far the gondola is from where it was modelled. */
  get offset(): number {
    return this.y - this.spec.rest[1];
  }

  parts(): PartPose[] {
    return [
      {
        frame: this.spec.parts['gondola']!,
        matrix: new Matrix4().makeTranslation(0, this.offset, 0),
      },
    ];
  }

  canBoard(): boolean {
    return this.seat === null && this.phase === 'wait' && this.t < DROP.wait - 1.5;
  }

  board(near: Vector3): boolean {
    if (!this.canBoard()) return false;
    let gap = Infinity;
    for (const s of this.spec.seats) {
      const d = v3(s.at).setY(this.y).distanceTo(near.clone().setY(this.y));
      if (d < gap) {
        gap = d;
        this.seat = s;
      }
    }
    this.rode = false;
    this.done = false;
    return this.seat !== null;
  }

  rider(): RiderPose | null {
    if (!this.seat) return null;
    const at = v3(this.seat.at).add(new Vector3(0, this.offset, 0));
    return { at, turn: yawTurn(this.seat.yaw), seat: SEATS.harness, eye: 0.75, hidden: false };
  }

  canLeave(): boolean {
    return this.seat !== null && this.phase === 'wait';
  }

  leave(): void {
    this.seat = null;
    this.done = false;
  }

  get label(): string {
    return this.canLeave() ? 'E: get off' : 'Riding the drop tower';
  }
}

/** A closed path with arc lengths, sampled anywhere along it. */
export class Track {
  readonly points: readonly Vector3[];
  readonly ups: readonly Vector3[];
  /** Arc length at each point; `length` is round the whole loop. */
  readonly at: readonly number[];
  readonly length: number;

  constructor(points: readonly Vec3[], ups: readonly Vec3[]) {
    this.points = points.map(v3);
    this.ups = ups.map((u) => v3(u).normalize());
    const at = [0];
    for (let i = 1; i < this.points.length; i++)
      at.push(at[i - 1]! + this.points[i]!.distanceTo(this.points[i - 1]!));
    this.at = at;
    this.length = at[at.length - 1]! + this.points[0]!.distanceTo(this.points.at(-1)!);
  }

  /** Wraps `s` into [0, length). */
  wrap(s: number): number {
    return ((s % this.length) + this.length) % this.length;
  }

  private segment(s: number): { i: number; j: number; f: number } {
    s = this.wrap(s);
    let lo = 0;
    let hi = this.at.length - 1;
    if (s >= this.at[hi]!) {
      const seg = this.length - this.at[hi]!;
      return { i: hi, j: 0, f: seg > 0 ? (s - this.at[hi]!) / seg : 0 };
    }
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.at[mid]! <= s) lo = mid;
      else hi = mid;
    }
    const seg = this.at[hi]! - this.at[lo]!;
    return { i: lo, j: hi, f: seg > 0 ? (s - this.at[lo]!) / seg : 0 };
  }

  /** The point, unit tangent (forward) and unit up (square to the tangent) at `s`. */
  frame(s: number): { p: Vector3; t: Vector3; u: Vector3 } {
    const { i, j, f } = this.segment(s);
    const a = this.points[i]!;
    const b = this.points[j]!;
    const p = a.clone().lerp(b, f);
    const t = b.clone().sub(a).normalize();
    const u = this.ups[i]!.clone().lerp(this.ups[j]!, f);
    u.addScaledVector(t, -u.dot(t)).normalize();
    return { p, t, u };
  }

  /** The arc length of the point nearest `q`. */
  nearest(q: Vector3): number {
    let best = 0;
    let gap = Infinity;
    for (let i = 0; i < this.points.length; i++) {
      const d = this.points[i]!.distanceToSquared(q);
      if (d < gap) {
        gap = d;
        best = i;
      }
    }
    return this.at[best]!;
  }
}

/** The rotation taking +x to `t` and +y to `u` (a car modelled facing +x). */
function carBasis(t: Vector3, u: Vector3): Matrix4 {
  const z = new Vector3().crossVectors(t, u);
  return new Matrix4().makeBasis(t, u, z);
}

/** Roller coaster speeds and timings. */
export const COASTER = {
  /** Seconds the train waits in the station. */
  wait: 7,
  /** The chain's speed up the lift hill and through the station (m/s). */
  chain: 3.5,
  /** The slowest it ever goes on the track (m/s). */
  minSpeed: 2,
  /** Rolling resistance (m/s²) and air drag (per metre). */
  rolling: 0.12,
  drag: 0.004,
  /** How hard the station brakes (m/s²). */
  brake: 4,
} as const;

/** A roller coaster: the train waits, is hauled up the lift hill, runs the track and stops. */
export class CoasterRide implements RideState {
  readonly spec: Spec<'coaster'>;
  readonly track: Track;
  /** The front car's place on the track, and the train's speed. */
  s: number;
  speed = 0;
  phase: 'wait' | 'run' = 'wait';
  t: number;
  private readonly stop: number;
  private readonly liftEnd: number;
  private readonly stationStart: number;
  private on = false;
  private lap = 0;
  done = false;

  constructor(spec: Spec<'coaster'>, seed = 0) {
    this.spec = spec;
    this.track = new Track(spec.path, spec.up);
    this.stop = this.track.nearest(v3(spec.nose));
    this.s = this.stop;
    this.liftEnd = this.track.at[spec.lift[1]]!;
    this.stationStart = this.track.at[spec.station[0]]!;
    this.t = (seed * 1.7) % COASTER.wait;
  }

  /** Distance still to go round to the stopping point (0 to the track's length). */
  private toStop(): number {
    return this.track.wrap(this.stop - this.s);
  }

  /** Whether the front is between the station's start and the top of the lift: on the chain. */
  private onChain(): boolean {
    const from = this.track.wrap(this.s - this.stationStart);
    return from <= this.track.wrap(this.liftEnd - this.stationStart);
  }

  update(dt: number): void {
    if (this.phase === 'wait') {
      this.t += dt;
      this.speed = 0;
      if (this.t >= COASTER.wait) {
        this.phase = 'run';
        this.lap = 0;
      }
      return;
    }
    const { t } = this.track.frame(this.s);
    if (this.onChain() && this.lap > 5) {
      // Back in the station after the lap: brake to the stopping point.
      const left = this.toStop();
      const v = Math.sqrt(2 * COASTER.brake * Math.max(0, left));
      this.speed = Math.min(Math.max(this.speed - COASTER.brake * dt, 0.6), v);
      if (left < 0.05 || this.speed < 0.05) {
        this.s = this.stop;
        this.speed = 0;
        this.phase = 'wait';
        this.t = 0;
        if (this.on) this.done = true;
        return;
      }
    } else if (this.onChain()) {
      this.speed = Math.min(COASTER.chain, this.speed + 2 * dt);
    } else {
      const a = -G * t.y - COASTER.rolling - COASTER.drag * this.speed * this.speed;
      this.speed = Math.max(COASTER.minSpeed, this.speed + a * dt);
    }
    const step = this.speed * dt;
    this.s = this.track.wrap(this.s + step);
    this.lap += step;
  }

  /** Car `i` (0 the front) on the track: its rail point and turn. */
  carFrame(i: number): { p: Vector3; t: Vector3; u: Vector3 } {
    return this.track.frame(this.s - i * this.spec.spacing);
  }

  parts(): PartPose[] {
    const out: PartPose[] = [];
    for (let i = 0; i < this.spec.cars; i++) {
      const front = i === 0 && this.spec.parts['nose'];
      const ref = front ? this.spec.nose : this.spec.car;
      const { p, t, u } = this.carFrame(i);
      out.push({
        frame: front ? this.spec.parts['nose']! : this.spec.parts['car']!,
        matrix: new Matrix4()
          .makeTranslation(p.x, p.y, p.z)
          .multiply(carBasis(t, u))
          .multiply(new Matrix4().makeTranslation(-ref[0], -ref[1], -ref[2])),
      });
    }
    return out;
  }

  canBoard(): boolean {
    return !this.on && this.phase === 'wait' && this.t < COASTER.wait - 1.5;
  }

  board(): boolean {
    if (!this.canBoard()) return false;
    this.on = true;
    this.done = false;
    return true;
  }

  rider(): RiderPose | null {
    if (!this.on) return null;
    // In the front car's seat, facing along the track.
    const { p, t, u } = this.carFrame(0);
    const at = p.clone().addScaledVector(u, 0.5).addScaledVector(t, -0.15);
    const x = new Vector3().crossVectors(u, t);
    const turn = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, u, t));
    return { at, turn, seat: SEATS.car, eye: 0.8, hidden: false };
  }

  canLeave(): boolean {
    return this.on && this.phase === 'wait';
  }

  leave(): void {
    this.on = false;
    this.done = false;
  }

  get label(): string {
    return this.canLeave() ? 'E: get off' : 'Riding the roller coaster';
  }
}

/** The helter-skelter's climb (seconds) and the slide's speeds (m/s). */
export const SLIDE = { climb: 3.5, minSpeed: 1.5, maxSpeed: 6.5, friction: 0.35 } as const;

/** A helter-skelter: up the stairs inside the tower, then round and round down the slide. */
export class SlideRide implements RideState {
  readonly spec: Spec<'slide'>;
  readonly track: { points: Vector3[]; at: number[]; length: number };
  phase: 'off' | 'climb' | 'slide' = 'off';
  t = 0;
  s = 0;
  speed = 0;
  done = false;

  constructor(spec: Spec<'slide'>) {
    this.spec = spec;
    const points = spec.path.map(v3);
    const at = [0];
    for (let i = 1; i < points.length; i++)
      at.push(at[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
    this.track = { points, at, length: at.at(-1)! };
  }

  /** The point and unit tangent `s` along the slide. */
  frame(s: number): { p: Vector3; t: Vector3 } {
    const { points, at } = this.track;
    s = Math.min(Math.max(0, s), this.track.length);
    let i = 0;
    while (i < at.length - 2 && at[i + 1]! < s) i++;
    const seg = at[i + 1]! - at[i]!;
    const f = seg > 0 ? (s - at[i]!) / seg : 0;
    const a = points[i]!;
    const b = points[i + 1]!;
    return { p: a.clone().lerp(b, f), t: b.clone().sub(a).normalize() };
  }

  update(dt: number): void {
    if (this.phase === 'climb') {
      this.t += dt;
      if (this.t >= SLIDE.climb) {
        this.phase = 'slide';
        this.s = 0;
        this.speed = SLIDE.minSpeed;
      }
    } else if (this.phase === 'slide') {
      const { t } = this.frame(this.s);
      const a = -G * t.y - SLIDE.friction * this.speed;
      this.speed = Math.min(SLIDE.maxSpeed, Math.max(SLIDE.minSpeed, this.speed + a * dt));
      this.s += this.speed * dt;
      if (this.s >= this.track.length) {
        this.s = this.track.length;
        this.done = true;
      }
    }
  }

  parts(): PartPose[] {
    return [];
  }

  canBoard(): boolean {
    return this.phase === 'off';
  }

  board(): boolean {
    if (this.phase !== 'off') return false;
    this.phase = 'climb';
    this.t = 0;
    this.done = false;
    return true;
  }

  rider(): RiderPose | null {
    if (this.phase === 'off') return null;
    if (this.phase === 'climb') {
      // Up the stairs inside the tower: out of sight, the camera rising with them.
      const f = ease(this.t / SLIDE.climb);
      const at = v3(this.spec.tower).lerp(v3(this.spec.top), f);
      const first = this.frame(0);
      const yaw = Math.atan2(first.t.x, first.t.z);
      return { at, turn: yawTurn(yaw), seat: null, eye: 1.6, hidden: true };
    }
    const { p, t } = this.frame(this.s);
    const at = p.clone().add(new Vector3(0, 0.05, 0));
    return {
      at,
      turn: yawTurn(Math.atan2(t.x, t.z)),
      seat: SEATS.mat,
      eye: 0.75,
      hidden: false,
    };
  }

  canLeave(): boolean {
    return this.done;
  }

  /** Where they step off at the bottom: just past the end of the slide. */
  exitPoint(): Vector3 {
    const { p, t } = this.frame(this.track.length);
    return p.clone().addScaledVector(t.setY(0).normalize(), 1.2);
  }

  leave(): void {
    this.phase = 'off';
    this.done = false;
  }

  get label(): string {
    return this.phase === 'climb' ? 'Climbing the helter-skelter' : 'Wheee!';
  }
}
