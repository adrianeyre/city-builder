/**
 * How the four-legged animals move. One animator serves the horse, pony, cow, sheep, pig, goat,
 * dog, giraffe and elephant, configured per species with its gaits (footfall order, how long each
 * foot stays down, stride length, how high it lifts) and its neck, head, ears and tail.
 *
 * Feet are placed by IK: in stance a foot stays on the ground and slides back under the body at
 * exactly the body's speed (the gait phase is advanced by distance); in swing it lifts and comes
 * forward with the knee and fetlock folded. Walk and run are blended by weights that ease in and
 * out, as are grazing, the idles (looking round, a head shake, ear flicks, a tail swish, breathing,
 * resting a hind leg) and the species' own extras such as an elephant's trunk.
 */
import { type Bone, Matrix4, Vector3 } from 'three';
import {
  approach,
  clamp,
  matrixIn,
  type Animator,
  type LegRig,
  type Motion,
  Occasional,
  solveLeg,
  TAU,
  Wander,
  wrap01,
} from './motion';
import type { RigInstance } from './rig';
import { makeRng, type Rng } from './rng';
import type { Vec3 } from './sdf';

export interface Gait {
  /** Where each foot's stance starts in the cycle: left fore, right fore, left hind, right hind. */
  readonly offsets: readonly [number, number, number, number];
  /** Fraction of the cycle each foot is down. */
  readonly duty: number;
  /** Stride (metres per cycle) at `speed` m/s. */
  readonly stride: number;
  readonly speed: number;
  /** Foot lift in swing (metres) and how far the lower joints fold (radians). */
  readonly lift: number;
  readonly fold: number;
  /** Body heave (metres) and rock (radians), and neck swing (radians), per cycle. */
  readonly bob: number;
  readonly pitch: number;
  readonly neck: number;
  /** Body heaves twice per cycle (walk, trot) or once (gallop). */
  readonly twoBeat: boolean;
}

export interface QuadSpec {
  readonly legs: ReadonlyArray<{
    readonly bones: readonly [string, string, string, string];
    /** Where the foot meets the ground at rest (model space). */
    readonly toe: Vec3;
    readonly front: boolean;
    readonly left: boolean;
  }>;
  readonly walk: Gait;
  readonly run: Gait;
  readonly neck: readonly string[];
  readonly head: string;
  readonly jaw?: string;
  readonly ears: readonly string[];
  readonly tail: readonly string[];
  /** A point on the muzzle (model space) and its share of the bend down to the grass per bone. */
  readonly muzzle: Vec3;
  readonly grazeShare: readonly number[];
  /** Where the muzzle goes when grazing (y), or browsing up for a giraffe. */
  readonly grazeHeight: number;
  /** Tail swish amplitude (radians) and stiffness: a pig's curl barely moves, a cow's swings. */
  readonly tailSwish: number;
  readonly tailLift: number;
  /** Ear flick size (radians). */
  readonly earFlick: number;
  readonly extra?: (a: QuadState, dt: number, time: number) => void;
  /** Runs last, after the front feet are re-planted: for lifting a forelimb off the ground. */
  readonly after?: (a: QuadState, dt: number, time: number) => void;
}

/** What a species' extra animation can see. */
export interface QuadState {
  readonly rig: RigInstance;
  readonly bone: (name: string) => Bone;
  readonly rng: Rng;
  readonly gait: number;
  readonly run: number;
  readonly graze: number;
  readonly idle: number;
  readonly phase: number;
  readonly speed: number;
  readonly motion: Motion;
}

function lerpGait(a: Gait, b: Gait, t: number): Gait {
  const l = (x: number, y: number): number => x + (y - x) * t;
  return {
    offsets: [0, 1, 2, 3].map((i) => {
      // Blend offsets the short way round the cycle.
      const x = a.offsets[i]!;
      let y = b.offsets[i]!;
      if (y - x > 0.5) y -= 1;
      if (x - y > 0.5) y += 1;
      return wrap01(l(x, y));
    }) as unknown as [number, number, number, number],
    duty: l(a.duty, b.duty),
    stride: l(a.stride, b.stride),
    speed: l(a.speed, b.speed),
    lift: l(a.lift, b.lift),
    fold: l(a.fold, b.fold),
    bob: l(a.bob, b.bob),
    pitch: l(a.pitch, b.pitch),
    neck: l(a.neck, b.neck),
    twoBeat: t < 0.5 ? a.twoBeat : b.twoBeat,
  };
}

export class QuadAnimator implements Animator {
  private readonly legs: LegRig[];
  private readonly rng: Rng;
  private phase = 0;
  private gaitW = 0;
  private runW = 0;
  private grazeW = 0;
  private idleW = 1;
  private readonly look: Wander;
  private readonly lookUp: Wander;
  private readonly shake: Occasional;
  private readonly earFlicks: Occasional[];
  private readonly swish: Occasional;
  private readonly restHind: Occasional;
  private readonly restSide: number;
  private grazeAngle = 0;
  private readonly targets: Vector3[] = [];
  private readonly hipsRest: Vector3;
  private readonly state: { -readonly [K in keyof QuadState]: QuadState[K] };

  private readonly rig: RigInstance;
  private readonly spec: QuadSpec;

  constructor(rig: RigInstance, spec: QuadSpec, seed: number) {
    this.rig = rig;
    this.spec = spec;
    this.rng = makeRng(seed ^ 0x51ab);
    const b = (n: string): Bone => {
      const x = rig.bones.get(n);
      if (!x) throw new Error(`no bone ${n}`);
      return x;
    };
    this.legs = spec.legs.map((l) => {
      const [n0, n1, n2, n3] = l.bones;
      const b0 = b(n0);
      const b1 = b(n1);
      const b2 = b(n2);
      const b3 = b(n3);
      const toe = new Vector3(...l.toe);
      const u2 = toe.clone().sub(this.restWorld(n1));
      return { b0, b1, b2, b3, u1: b1.position.clone(), u2, toe, front: l.front, left: l.left };
    });
    this.hipsRest = rig.rest.get('hips')!.clone();
    this.look = new Wander(this.rng, 0.55, 2.5, 7, 1.6);
    this.lookUp = new Wander(this.rng, 0.18, 3, 8, 1.2);
    this.shake = new Occasional(this.rng, 9, 24, 0.9);
    this.earFlicks = spec.ears.map(() => new Occasional(this.rng, 1.5, 6, 0.35));
    this.swish = new Occasional(this.rng, 3, 9, 1.1);
    this.restHind = new Occasional(this.rng, 6, 16, 7);
    this.restSide = this.rng() < 0.5 ? 2 : 3;
    this.state = {
      rig,
      bone: b,
      rng: this.rng,
      gait: 0,
      run: 0,
      graze: 0,
      idle: 1,
      phase: 0,
      speed: 0,
      motion: 'idle',
    };
    this.grazeAngle = this.solveGraze();
  }

  /** Finds how far to bend the neck so the muzzle reaches the grass (or the browse height). */
  private solveGraze(): number {
    const { neck, head, grazeShare, muzzle, grazeHeight } = this.spec;
    const chain = [...neck, head].map((n) => this.rig.bones.get(n)!);
    const headBone = this.rig.bones.get(head)!;
    const local = new Vector3(...muzzle).sub(this.restWorld(head));
    const m = new Matrix4();
    const p = new Vector3();
    const muzzleY = (s: number): number => {
      chain.forEach((bone, i) => (bone.rotation.x = s * (grazeShare[i] ?? 0)));
      matrixIn(headBone, this.rig.group, m);
      p.copy(local).applyMatrix4(m);
      return p.y;
    };
    const restY = muzzleY(0);
    const dir = grazeHeight < restY ? 1 : -1;
    let lo = 0;
    let hi = 1.6 * dir;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      const y = muzzleY(mid);
      if (y > grazeHeight === dir > 0) lo = mid;
      else hi = mid;
    }
    chain.forEach((bone) => (bone.rotation.x = 0));
    return (lo + hi) / 2;
  }

  private restWorld(name: string): Vector3 {
    const out = new Vector3();
    let n: Bone | undefined = this.rig.bones.get(name);
    while (n) {
      out.add(this.rig.rest.get(n.name)!);
      n = n.parent && (n.parent as Bone).isBone ? (n.parent as Bone) : undefined;
    }
    return out;
  }

  update(dt0: number, motion: Motion, speed0: number, time: number): void {
    const dt = clamp(dt0, 0, 0.1);
    const spec = this.spec;
    const speed = Math.max(0, speed0);
    const moving = (motion === 'walk' || motion === 'run' || motion === 'graze') && speed > 0.02;
    this.gaitW = approach(this.gaitW, moving ? 1 : 0, moving ? 5 : 3, dt);
    this.runW = approach(this.runW, motion === 'run' ? 1 : 0, 3, dt);
    this.grazeW = approach(this.grazeW, motion === 'graze' ? 1 : 0, 1.8, dt);
    this.idleW = approach(this.idleW, moving || motion === 'graze' ? 0 : 1, 2, dt);
    const g = lerpGait(spec.walk, spec.run, this.runW);
    const stride = g.stride * Math.sqrt(clamp(speed / g.speed, 0.3, 1.8));
    if (moving) this.phase = wrap01(this.phase + (speed * dt) / stride);
    const ph = this.phase;
    const gw = this.gaitW;

    // Body: heave and rock with the gait.
    const hips = this.rig.bones.get('hips')!;
    const beat = g.twoBeat ? 2 : 1;
    const heave = g.bob * Math.cos(TAU * beat * ph) * gw;
    const rock = g.pitch * Math.sin(TAU * (ph - 0.15)) * gw * (g.twoBeat ? 0.3 : 1);
    this.restHind.tick(dt, this.idleW > 0.9);
    const rest = this.restHind.envelope * this.idleW;
    hips.position.copy(this.hipsRest);
    hips.position.y += heave - rest * 0.02;
    hips.rotation.x = rock;
    hips.rotation.z = rest * 0.035 * (this.restSide === 2 ? 1 : -1);
    const chest = this.rig.bones.get('chest');
    if (chest) {
      // Breathing.
      const br = Math.sin(time * (1.4 + this.idleW * 0.3) + this.restSide);
      chest.scale.set(1 + br * 0.012, 1 + br * 0.01, 1);
      chest.rotation.x = this.grazeW * 0.05;
    }

    // Legs.
    const sweep = clamp(stride * g.duty * gw, 0, 0.9 * (this.legs[0]?.toe.y ?? 1) + 2);
    this.legs.forEach((leg, i) => {
      const lp = wrap01(ph + g.offsets[i]!);
      let dz: number;
      let dy = 0;
      let fold = 0;
      if (lp < g.duty) {
        dz = sweep * (0.5 - lp / g.duty);
      } else {
        const s = (lp - g.duty) / (1 - g.duty);
        const e = s * s * (3 - 2 * s);
        dz = sweep * (-0.5 + e);
        dy = g.lift * Math.sin(Math.PI * s) * gw;
        fold = g.fold * Math.sin(Math.PI * Math.min(1, s * 1.25)) * gw;
      }
      // A resting hind leg: the hoof tipped up on its toe, a little forward.
      let restLift = 0;
      if (i === this.restSide) {
        restLift = rest;
        dz += rest * 0.06;
        dy += rest * 0.035;
      }
      // Clear any sideways turn an extra left on the leg (a chimp scratching its head).
      for (const b of [leg.b0, leg.b1, leg.b2, leg.b3]) b.rotation.set(b.rotation.x, 0, 0);
      const target = (this.targets[i] ??= new Vector3());
      target.copy(leg.toe);
      target.z += dz;
      target.y += dy;
      solveLeg(leg, target, this.rig.group);
      const knee = leg.front ? fold : -fold * 0.8;
      leg.b2.rotation.x = knee + (leg.front ? 0 : -restLift * 0.25);
      leg.b3.rotation.x = fold * 0.7 + restLift * 0.6;
    });

    // Neck and head: nod with the gait, look round when idle, drop to graze.
    this.look.tick(dt, this.idleW);
    this.lookUp.tick(dt, this.idleW);
    this.shake.tick(dt, this.idleW > 0.5);
    const nod = g.neck * Math.sin(TAU * beat * ph + 0.6) * gw;
    const graze = this.grazeW * this.grazeAngle;
    const n = spec.neck.length;
    spec.neck.forEach((name, i) => {
      const bone = this.rig.bones.get(name)!;
      bone.rotation.x = graze * (spec.grazeShare[i] ?? 0) + nod * (i === 0 ? 1 : 0.4);
      bone.rotation.x -= this.lookUp.value * (i === n - 1 ? 0.5 : 0.25);
      bone.rotation.y = (this.look.value * 0.6) / n;
    });
    const head = this.rig.bones.get(spec.head)!;
    const chew = this.grazeW * Math.max(0, Math.sin(time * 7.5));
    head.rotation.x = graze * (spec.grazeShare[n] ?? 0) - nod * 0.5 - this.lookUp.value * 0.4;
    head.rotation.x += chew * 0.03;
    head.rotation.y = this.look.value * 0.4;
    const sh = this.shake.envelope;
    head.rotation.z = sh * 0.3 * Math.sin(time * 26);
    if (spec.jaw) {
      const jaw = this.rig.bones.get(spec.jaw)!;
      jaw.rotation.x = chew * 0.09;
      jaw.rotation.y = this.grazeW * 0.03 * Math.sin(time * 7.5);
    }

    // Ears: a lazy drift, a flick now and then, back when galloping.
    spec.ears.forEach((name, i) => {
      const ear = this.rig.bones.get(name)!;
      const f = this.earFlicks[i]!;
      f.tick(dt);
      const side = i === 0 ? 1 : -1;
      ear.rotation.x = -this.runW * 0.5 + f.envelope * spec.earFlick * 0.6 + sh * 0.3;
      ear.rotation.z = side * (0.1 * Math.sin(time * 0.5 + i * 2) + f.envelope * spec.earFlick);
      ear.rotation.y = side * (0.2 * Math.sin(time * 0.31 + i) * this.idleW);
    });

    // Tail: hangs and sways with the gait, swishes at flies, lifts at speed.
    this.swish.tick(dt);
    const sw = this.swish.envelope * Math.sin(this.swish.progress * TAU * 2.5);
    spec.tail.forEach((name, i) => {
      const t = this.rig.bones.get(name)!;
      const k = (i + 1) / spec.tail.length;
      t.rotation.x = this.runW * spec.tailLift * (i === 0 ? 1 : 0.25) + gw * 0.05;
      t.rotation.z =
        spec.tailSwish *
        (0.25 * Math.sin(time * 1.1 + i * 0.7) * this.idleW +
          sw * k +
          0.3 * Math.sin(TAU * ph + i * 0.6) * gw * (1 - this.runW));
    });

    const st = this.state;
    st.gait = gw;
    st.run = this.runW;
    st.graze = this.grazeW;
    st.idle = this.idleW;
    st.phase = ph;
    st.speed = speed;
    st.motion = motion;
    if (spec.extra) {
      spec.extra(st, dt, time);
      // The extra may have moved the body (a dog sitting down): keep the front feet planted.
      this.legs.forEach((leg, i) => {
        if (leg.front) solveLeg(leg, this.targets[i]!, this.rig.group);
      });
    }
    spec.after?.(st, dt, time);
  }
}
