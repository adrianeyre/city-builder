/**
 * Shared pieces of the fauna's procedural animation: easing towards a target at a rate, a
 * per-animal timer for occasional behaviours (a head shake, an ear flick, a tip-up), and two-bone
 * leg IK in the body's side plane. The gait itself is driven by distance, not time: the phase
 * advances by `speed × dt / stride`, and a planted foot moves back exactly as far as the body
 * moves forward, so feet never slide.
 */
import { type Bone, Matrix4, type Object3D, Vector3 } from 'three';
import type { Rng } from './rng';

/** Every species' `update` takes these. */
export type Motion = 'idle' | 'walk' | 'run' | 'swim' | 'fly' | 'graze' | 'jump';

export interface Animator {
  update(dt: number, motion: Motion, speed: number, time: number): void;
}

/** Moves `current` towards `target` with a time constant of `1 / rate` seconds. */
export function approach(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

export const TAU = Math.PI * 2;

/** 0..1 wrapped. */
export function wrap01(x: number): number {
  return x - Math.floor(x);
}

/**
 * Something that happens now and then: `active` is a 0..1 envelope while it runs. The waits are
 * drawn from the animal's own seeded generator, so a herd does not shake its heads in unison.
 */
export class Occasional {
  private wait: number;
  private t = -1;
  private readonly rng: Rng;
  private readonly minWait: number;
  private readonly maxWait: number;
  readonly duration: number;

  constructor(rng: Rng, minWait: number, maxWait: number, duration: number) {
    this.rng = rng;
    this.minWait = minWait;
    this.maxWait = maxWait;
    this.duration = duration;
    this.wait = minWait * 0.3 + rng() * maxWait;
  }

  /** Advances; `allowed` false holds it off (and lets a running one finish). */
  tick(dt: number, allowed = true): void {
    if (this.t >= 0) {
      this.t += dt;
      if (this.t >= this.duration) {
        this.t = -1;
        this.wait = this.minWait + this.rng() * (this.maxWait - this.minWait);
      }
      return;
    }
    if (!allowed) return;
    this.wait -= dt;
    if (this.wait <= 0) this.t = 0;
  }

  /** Progress 0..1 while running, or -1. */
  get progress(): number {
    return this.t < 0 ? -1 : this.t / this.duration;
  }

  /** A smooth in-and-out envelope, 0 when idle. */
  get envelope(): number {
    const p = this.progress;
    if (p < 0) return 0;
    return Math.sin(Math.PI * p);
  }
}

/** A slowly wandering target (where an idle animal looks), re-drawn every few seconds. */
export class Wander {
  value = 0;
  private target = 0;
  private wait = 0;
  private readonly rng: Rng;
  private readonly amplitude: number;
  private readonly minWait: number;
  private readonly maxWait: number;
  private readonly rate: number;

  constructor(rng: Rng, amplitude: number, minWait: number, maxWait: number, rate = 1.5) {
    this.rng = rng;
    this.amplitude = amplitude;
    this.minWait = minWait;
    this.maxWait = maxWait;
    this.rate = rate;
    this.wait = rng() * maxWait;
  }

  tick(dt: number, scale = 1): number {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.target = (this.rng() * 2 - 1) * this.amplitude;
      this.wait = this.minWait + this.rng() * (this.maxWait - this.minWait);
    }
    this.value = approach(this.value, this.target * scale, this.rate, dt);
    return this.value;
  }
}

/** Signed angle about +x that turns (y, z) direction `a` onto `b`. */
export function angleX(ay: number, az: number, by: number, bz: number): number {
  return Math.atan2(ay * bz - az * by, ay * by + az * bz);
}

const tmpM = new Matrix4();
const tmpV = new Vector3();

/** The matrix of `node` relative to `space` (an ancestor), from local matrices. */
export function matrixIn(node: Object3D, space: Object3D, out: Matrix4): Matrix4 {
  out.identity();
  let n: Object3D | null = node;
  const chain: Object3D[] = [];
  while (n && n !== space) {
    chain.push(n);
    n = n.parent;
  }
  for (let i = chain.length - 1; i >= 0; i--) {
    const c = chain[i]!;
    c.updateMatrix();
    out.multiply(c.matrix);
  }
  return out;
}

/** A leg: four bones (upper, lower, cannon, pastern) and where its toe meets the ground. */
export interface LegRig {
  readonly b0: Bone;
  readonly b1: Bone;
  readonly b2: Bone;
  readonly b3: Bone;
  /** Rest offsets: upper bone → lower bone, and lower bone → toe (yz only matters). */
  readonly u1: Vector3;
  readonly u2: Vector3;
  /** Rest toe in model space. */
  readonly toe: Vector3;
  readonly front: boolean;
  readonly left: boolean;
}

/**
 * Turns the upper two bones of a leg so its toe reaches `target` (model space), bending the way it
 * bends at rest. `space` is the model's root (the skeleton's container).
 */
export function solveLeg(leg: LegRig, target: Vector3, space: Object3D): void {
  const parent = leg.b0.parent;
  if (!parent) return;
  matrixIn(parent, space, tmpM);
  tmpM.invert();
  tmpV.copy(target).applyMatrix4(tmpM).sub(leg.b0.position);
  const ty = tmpV.y;
  const tz = tmpV.z;
  const l1 = Math.hypot(leg.u1.y, leg.u1.z);
  const l2 = Math.hypot(leg.u2.y, leg.u2.z);
  const d = clamp(Math.hypot(ty, tz), Math.abs(l1 - l2) + 1e-4, (l1 + l2) * 0.9995);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const alpha = Math.acos(cosA);
  const bend = Math.sign(leg.u1.y * leg.u2.z - leg.u1.z * leg.u2.y) || 1;
  const tl = Math.hypot(ty, tz) || 1;
  const ny = ty / tl;
  const nz = tz / tl;
  const a = -bend * alpha;
  const c = Math.cos(a);
  const s = Math.sin(a);
  // Upper bone's new direction: the target direction turned by the triangle's angle.
  const uy = (ny * c - nz * s) * l1;
  const uz = (ny * s + nz * c) * l1;
  const th0 = angleX(leg.u1.y, leg.u1.z, uy, uz);
  const ly = ny * d - uy;
  const lz = nz * d - uz;
  const th1 = angleX(leg.u2.y, leg.u2.z, ly, lz) - th0;
  leg.b0.rotation.x = th0;
  leg.b1.rotation.x = th1;
}
