/**
 * A chimpanzee: long arms, short legs and a dark coat over bare face, ears, hands and feet. Built
 * on the general quadruped because a chimp on the ground knuckle-walks on all fours: the hands are
 * fists with the weight on the knuckles, the elbows point back and the knees forward. When idle it
 * now and then sits back on its haunches, looking about, and scratches its head with one hand.
 */
import { type Bone, type Color, Matrix4, Quaternion, Vector3 } from 'three';
import type { Built } from './build';
import { gallopGait, walkGait } from './gaits';
import { mix, srgb } from './materials';
import { approach, Occasional, smoothstep } from './motion';
import type { QuadState } from './quadMotion';
import { buildQuadruped, type LegProfile } from './quadruped';
import { cone, ell, type Prim, type VertexInfo } from './sdf';

const ARM: LegProfile = {
  top: [0.032, 0.03, 0.03],
  knee: [0.03, 0.026, 0.026],
  cannon: [0.034, 0.022, 0.024],
  fetlock: [0.036, 0.024, 0.024],
  pastern: [0.034, 0.022, 0.022],
};

const LEG: LegProfile = {
  top: [0.034, 0.034, 0.034],
  knee: [0.03, 0.03, 0.03],
  cannon: [0.032, 0.022, 0.024],
  fetlock: [0.036, 0.022, 0.024],
  pastern: [0.038, 0.02, 0.022],
};

interface SitState {
  w: number;
  scratchW: number;
  timer: Occasional;
  scratch: Occasional;
}

const V = Array.from({ length: 6 }, () => new Vector3());
const Q = new Quaternion();
const M = new Matrix4();

/** Turns `bone` (blending by `k`) so its child, at `childRest` from it, lies towards `target`. */
function aim(bone: Bone, childRest: Vector3, target: Vector3, k: number): void {
  const parent = bone.parent;
  if (!parent) return;
  parent.updateWorldMatrix(true, false);
  M.copy(parent.matrixWorld).invert();
  const t = V[5]!.copy(target).applyMatrix4(M).sub(bone.position).normalize();
  Q.setFromUnitVectors(childRest.clone().normalize(), t);
  bone.quaternion.slerp(Q, k);
}

export function buildMonkey(): Built {
  const hair = srgb(0x1d1916);
  const hairLight = srgb(0x2c2622);
  const skin = srgb(0x7a6052);
  const hand = srgb(0x2e2723);
  const prims: Prim[] = [
    ell('chest', [0, 0.56, 0.1], [0.15, 0.15, 0.17], { tag: 'body', bump: 0.006, bumpSize: 0.02 }),
    ell('hips', [0, 0.48, -0.1], [0.13, 0.12, 0.15], {
      k: 0.08,
      tag: 'body',
      bump: 0.006,
      bumpSize: 0.02,
    }),
    ell('hips', [0, 0.45, 0.01], [0.12, 0.11, 0.13], { k: 0.08, tag: 'body' }),
    cone('neck0', [0, 0.61, 0.18], [0, 0.7, 0.29], 0.085, 0.065, { k: 0.06, tag: 'body' }),
    // Head: a low cranium, a heavy brow, a protruding muzzle and jaw.
    ell('head', [0, 0.765, 0.3], [0.07, 0.066, 0.078], { k: 0.04, tag: 'head' }),
    ell('head', [0, 0.77, 0.362], [0.058, 0.018, 0.022], { k: 0.02, tag: 'face' }),
    ell('head', [0, 0.722, 0.378], [0.05, 0.045, 0.042], { k: 0.03, tag: 'face' }),
    ell('head', [0, 0.705, 0.405], [0.04, 0.03, 0.022], { k: 0.02, tag: 'face' }),
    ell('jaw', [0, 0.678, 0.37], [0.044, 0.026, 0.042], { k: 0.025, tag: 'face' }),
    // Arms: a broad shoulder, upper arm and forearm.
    ell('fl0L', [0.12, 0.6, 0.17], [0.075, 0.08, 0.08], {
      k: 0.06,
      tag: 'body',
      bump: 0.005,
      bumpSize: 0.02,
    }),
    cone('fl0L', [0.15, 0.6, 0.19], [0.17, 0.38, 0.15], 0.055, 0.04, {
      k: 0.04,
      tag: 'body',
      bump: 0.005,
      bumpSize: 0.02,
    }),
    cone('fl1L', [0.17, 0.38, 0.15], [0.17, 0.16, 0.19], 0.042, 0.031, { k: 0.03, tag: 'body' }),
    // Legs: short thighs and shins.
    cone('hl0L', [0.09, 0.47, -0.14], [0.14, 0.3, 0.0], 0.07, 0.05, {
      k: 0.05,
      tag: 'body',
      bump: 0.005,
      bumpSize: 0.02,
    }),
    cone('hl1L', [0.14, 0.3, 0.0], [0.13, 0.12, -0.09], 0.045, 0.034, { k: 0.03, tag: 'body' }),
  ];
  const coat = (v: VertexInfo): Color => {
    let c = mix(hairLight, hair, smoothstep(-0.5, 0.4, v.n.y));
    // A bare face, paler around the mouth.
    c = mix(c, skin, smoothstep(0.35, 0.7, v.w('face')) * smoothstep(0.0, 0.4, v.n.z + 0.3));
    return c;
  };
  const sits = new WeakMap<QuadState, SitState>();
  const state = (s: QuadState): SitState => {
    let st = sits.get(s);
    if (!st) {
      st = {
        w: 0,
        scratchW: 0,
        timer: new Occasional(s.rng, 4, 12, 10),
        scratch: new Occasional(s.rng, 1, 3, 2.2),
      };
      sits.set(s, st);
    }
    return st;
  };
  return buildQuadruped({
    cell: 0.021,
    hips: [0, 0.5, -0.12],
    chest: [0, 0.58, 0.12],
    neck: [[0, 0.66, 0.24]],
    head: [0, 0.73, 0.3],
    jaw: [0, 0.69, 0.35],
    ears: [0.07, 0.76, 0.3],
    tail: [[0, 0.46, -0.25]],
    fore: [
      [0.15, 0.6, 0.19],
      [0.17, 0.38, 0.15],
      [0.17, 0.14, 0.19],
      [0.17, 0.045, 0.215],
      [0.17, 0, 0.24],
    ],
    hind: [
      [0.09, 0.47, -0.14],
      [0.14, 0.3, 0.0],
      [0.13, 0.1, -0.09],
      [0.13, 0.03, -0.04],
      [0.13, 0, 0.05],
    ],
    foreLeg: ARM,
    hindLeg: LEG,
    prims,
    coat,
    legColour: (p: Vector3) => mix(hand, hair, smoothstep(0.08, 0.13, p.y)),
    roughness: 0.88,
    foot: { kind: 'paw', radius: 0.036, height: 0.04, colour: srgb(0x1a1512) },
    ear: {
      base: [0.068, 0.755, 0.3],
      tip: [0.098, 0.775, 0.29],
      width: 0.03,
      thickness: 0.006,
      cup: 0.6,
      facing: [1, 0, 0.15],
      colour: () => skin.clone().multiplyScalar(0.9),
      shape: [0.7, 1, 1, 0.95, 0.75, 0.4],
    },
    eye: {
      outside: [0.3, 0.745, 0.375],
      inside: [0, 0.745, 0.375],
      radius: 0.01,
      colour: srgb(0x3a1e0c),
      lid: skin.clone().multiplyScalar(0.7),
    },
    spec: {
      walk: walkGait(0.5, {
        stride: 0.75,
        speed: 1,
        lift: 0.05,
        fold: 0.5,
        pitch: 0.03,
        bob: 0.012,
      }),
      run: gallopGait(0.5, { stride: 1.5, speed: 3.5, pitch: 0.08, bob: 0.03, fold: 0.8 }),
      neck: ['neck0'],
      head: 'head',
      jaw: 'jaw',
      ears: ['earL', 'earR'],
      tail: ['tail0'],
      muzzle: [0, 0.7, 0.41],
      grazeShare: [1, 0.5],
      grazeHeight: 0.2,
      tailSwish: 0,
      tailLift: 0,
      earFlick: 0.05,
      extra: (s, dt) => {
        const st = state(s);
        st.timer.tick(dt, s.idle > 0.95);
        const sitting = st.timer.progress >= 0 && st.timer.progress < 0.93 && s.idle > 0.5;
        st.w = approach(st.w, sitting ? 1 : 0, 2.5, dt);
        const w = st.w;
        if (w < 1e-3) return;
        // Sitting: rump down on the ground, the back upright, knees up and the feet flat in front.
        const hips = s.bone('hips');
        hips.rotation.x -= 0.95 * w;
        hips.position.y -= 0.33 * w;
        hips.position.z -= 0.04 * w;
        s.bone('chest').rotation.x -= 0.15 * w;
        s.bone('neck0').rotation.x += 0.95 * w;
        s.bone('head').rotation.x += 0.2 * w;
        for (const side of ['L', 'R']) {
          const lerp = (n: string, v: number): void => {
            const b = s.bone(n);
            b.rotation.x += (v - b.rotation.x) * w;
          };
          lerp(`hl0${side}`, -0.25);
          lerp(`hl1${side}`, 0.7);
          lerp(`hl2${side}`, 0.95);
          lerp(`hl3${side}`, 0);
        }
      },
      after: (s, dt, time) => {
        const st = state(s);
        st.scratch.tick(dt, st.w > 0.9);
        st.scratchW = approach(st.scratchW, st.scratch.progress >= 0 && st.w > 0.5 ? 1 : 0, 4, dt);
        const k = st.scratchW * st.w;
        if (k < 1e-3) return;
        // Scratching the head: the left arm raised, elbow out to the side, the fingers on the
        // crown and rubbing back and forth. Solved in model space as a two-bone reach.
        const up = s.bone('fl0L');
        const fore = s.bone('fl1L');
        const wrist = s.bone('fl2L');
        const head = s.bone('head');
        const rest = s.rig.rest;
        const l1 = rest.get('fl1L')!.length();
        const l2 = rest.get('fl2L')!.length();
        head.updateWorldMatrix(true, false);
        up.updateWorldMatrix(true, false);
        const shoulder = up.getWorldPosition(V[0]!);
        const crown = V[1]!
          .set(0.1, 0.05 + 0.015 * Math.sin(time * 13), -0.03 + 0.02 * Math.sin(time * 13))
          .applyMatrix4(head.matrixWorld);
        const reach = V[2]!.copy(crown).sub(shoulder);
        const d = Math.min(reach.length(), (l1 + l2) * 0.98);
        reach.normalize();
        // The elbow swings out and up from the line to the crown.
        const pole = V[3]!.set(1, 0.6, -0.2).normalize();
        pole.addScaledVector(reach, -pole.dot(reach)).normalize();
        const a1 = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
        const elbow = V[4]!
          .copy(shoulder)
          .addScaledVector(reach, Math.cos(a1) * l1)
          .addScaledVector(pole, Math.sin(a1) * l1);
        aim(up, rest.get('fl1L')!, elbow, k);
        fore.updateWorldMatrix(true, false);
        aim(fore, rest.get('fl2L')!, crown, k);
        // The hand curls over onto the top of the head.
        wrist.updateWorldMatrix(true, false);
        aim(
          wrist,
          rest.get('fl3L')!,
          V[1]!.set(0.01, 0.075, -0.01).applyMatrix4(head.matrixWorld),
          k,
        );
        s.bone('head').rotation.z += 0.15 * k;
      },
    },
  });
}
