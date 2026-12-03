/**
 * Dogs: a Labrador (golden or black), a Dalmatian and a rough Collie, sharing one build with breed
 * changes to the coat, ears, tail and fur. Dogs trot when walking and gallop when running; when
 * idle they look about with their tail wagging, and every so often sit down for a while.
 */
import { Color, type Vector3 } from 'three';
import type { Built } from './build';
import { gallopGait, trotGait } from './gaits';
import { mix, srgb } from './materials';
import { approach, Occasional, smoothstep } from './motion';
import type { QuadState } from './quadMotion';
import { buildQuadruped, type LegProfile } from './quadruped';
import { cone, ell, type Prim, type VertexInfo } from './sdf';
import { spotMask } from './textures';

export type DogBreed = 'labrador-golden' | 'labrador-black' | 'dalmatian' | 'collie';

const LEG: LegProfile = {
  top: [0.024, 0.024, 0.024],
  knee: [0.022, 0.024, 0.022],
  cannon: [0.017, 0.018, 0.02],
  fetlock: [0.018, 0.019, 0.02],
  pastern: [0.019, 0.02, 0.019],
};

export function buildDog(breed: DogBreed): Built {
  const collie = breed === 'collie';
  const dal = breed === 'dalmatian';
  const base =
    breed === 'labrador-golden'
      ? srgb(0xc08f48)
      : breed === 'labrador-black'
        ? srgb(0x1d1a19)
        : dal
          ? srgb(0xe2ddd3)
          : srgb(0x8f5524);
  const pale =
    breed === 'labrador-golden'
      ? srgb(0xd4ad6e)
      : breed === 'labrador-black'
        ? srgb(0x2a2523)
        : srgb(0xf3f0ea);
  const nose = srgb(0x1a1716);
  const fluff = collie ? { bump: 0.014, bumpSize: 0.03 } : {};
  const prims: Prim[] = [
    ell('chest', [0, 0.45, 0.1], [0.12, 0.15, 0.2], { tag: 'body', ...fluff }),
    ell('hips', [0, 0.47, -0.12], [0.1, 0.1, 0.16], { k: 0.1, tag: 'body', ...fluff }),
    ell('hips', [0, 0.49, -0.25], [0.105, 0.11, 0.12], { k: 0.1, tag: 'body', ...fluff }),
    cone('chest', [0, 0.54, 0.14], [0, 0.53, -0.04], 0.07, 0.065, { k: 0.08, tag: 'body' }),
    cone('hips', [0, 0.53, -0.04], [0, 0.53, -0.3], 0.065, 0.07, { k: 0.08, tag: 'body' }),
    ell('chest', [0, 0.42, 0.25], [0.085, 0.1, 0.08], {
      k: 0.08,
      tag: collie ? 'ruff' : 'body',
      ...fluff,
    }),
    cone('neck0', [0, 0.51, 0.22], [0, 0.66, 0.36], 0.085, 0.062, {
      k: 0.08,
      tag: collie ? 'ruff' : 'body',
      ...(collie ? { bump: 0.02, bumpSize: 0.03 } : {}),
    }),
    // Head: a rounded skull, a stop, a square muzzle and a black nose.
    ell('head', [0, 0.725, 0.42], [0.058, 0.058, 0.07], { k: 0.04, tag: 'head' }),
    cone(
      'head',
      [0, 0.705, 0.47],
      [0, 0.67, 0.58],
      collie ? 0.036 : 0.042,
      collie ? 0.026 : 0.034,
      { k: 0.035, tag: 'muzzle' },
    ),
    ell('head', [0, 0.675, 0.592], [0.021, 0.017, 0.015], { k: 0.015, tag: 'nose' }),
    cone('jaw', [0, 0.675, 0.45], [0, 0.648, 0.565], 0.034, 0.024, { k: 0.03, tag: 'muzzle' }),
    ell('head', [0.032, 0.695, 0.45], [0.034, 0.038, 0.042], { k: 0.035, tag: 'head' }),
    ell('head', [0.03, 0.742, 0.475], [0.02, 0.015, 0.02], { k: 0.02, tag: 'head' }),
    // Legs.
    cone('fl0L', [0.08, 0.42, 0.26], [0.09, 0.32, 0.18], 0.055, 0.04, { k: 0.06, tag: 'leg' }),
    cone('fl1L', [0.09, 0.32, 0.18], [0.075, 0.11, 0.2], 0.03, 0.021, { k: 0.03, tag: 'leg' }),
    cone('hl0L', [0.08, 0.47, -0.26], [0.1, 0.32, -0.17], 0.075, 0.05, {
      k: 0.07,
      tag: 'leg',
      ...fluff,
    }),
    cone('hl0L', [0.05, 0.5, -0.34], [0.08, 0.32, -0.26], 0.06, 0.045, {
      k: 0.06,
      tag: 'leg',
      ...fluff,
    }),
    cone('hl1L', [0.1, 0.32, -0.17], [0.075, 0.16, -0.33], 0.038, 0.022, { k: 0.035, tag: 'leg' }),
  ];
  const coat = (v: VertexInfo): Color => {
    let c = mix(pale, base, smoothstep(-0.8, 0.1, v.n.y));
    if (collie) {
      // Sable with a white ruff, white chest, legs and blaze.
      const white = srgb(0xf2eee6);
      c = mix(
        c,
        white,
        smoothstep(0.35, 0.7, v.w('ruff')) * smoothstep(-0.2, 0.5, v.n.z - v.n.y * 0.5),
      );
      c = mix(c, white, smoothstep(0.3, 0.2, v.p.y));
      c = mix(c, white, v.w('muzzle') * smoothstep(0.3, 0.8, v.n.y + v.n.z));
    }
    return mix(c, nose, v.w('nose'));
  };
  const earColour = (): Color =>
    breed === 'labrador-black'
      ? base
      : collie
        ? srgb(0x8a5224)
        : dal
          ? srgb(0x2a2523)
          : base.clone().multiplyScalar(0.85);
  const tailFur = collie ? 0.04 : dal ? 0.016 : 0.024;
  const sit = new WeakMap<QuadState, { w: number; timer: Occasional; wag: number }>();
  return buildQuadruped({
    cell: collie ? 0.022 : 0.0215,
    hips: [0, 0.5, -0.2],
    chest: [0, 0.52, 0.15],
    neck: [
      [0, 0.56, 0.27],
      [0, 0.65, 0.35],
    ],
    head: [0, 0.71, 0.4],
    jaw: [0, 0.675, 0.45],
    ears: [0.05, 0.75, 0.41],
    tail: [
      [0, 0.52, -0.36],
      [0, 0.49, -0.47],
      [0, 0.44, -0.58],
    ],
    fore: [
      [0.08, 0.42, 0.26],
      [0.09, 0.32, 0.18],
      [0.075, 0.1, 0.2],
      [0.075, 0.035, 0.215],
      [0.075, 0, 0.24],
    ],
    hind: [
      [0.08, 0.47, -0.26],
      [0.1, 0.32, -0.17],
      [0.075, 0.15, -0.33],
      [0.075, 0.04, -0.3],
      [0.075, 0, -0.275],
    ],
    foreLeg: LEG,
    hindLeg: LEG,
    prims,
    coat,
    legColour: (p: Vector3) =>
      collie ? mix(base, srgb(0xf2eee6), smoothstep(0.3, 0.2, p.y)) : mix(pale, base, 0.6),
    roughness: collie ? 0.9 : 0.72,
    ...(dal
      ? {
          pattern: {
            coat: { mask: spotMask(23), scale: 2.6, tint: new Color(0.03, 0.028, 0.026) },
            amount: (v: VertexInfo) => 1 - v.w('nose'),
          },
        }
      : {}),
    foot: { kind: 'paw', radius: 0.027, height: 0.03, colour: srgb(0x2a2522) },
    ear: collie
      ? {
          base: [0.045, 0.755, 0.41],
          tip: [0.06, 0.82, 0.43],
          width: 0.028,
          thickness: 0.006,
          cup: 1.0,
          facing: [0.3, 0, 1],
          colour: earColour,
        }
      : {
          base: [0.05, 0.755, 0.41],
          tip: [0.078, 0.655, 0.44],
          width: 0.034,
          thickness: 0.006,
          cup: -0.25,
          facing: [1, 0, 0.25],
          colour: earColour,
          shape: [0.6, 1, 1, 0.95, 0.8, 0.45],
        },
    eye: {
      outside: [0.3, 0.722, 0.485],
      inside: [0, 0.722, 0.485],
      radius: 0.011,
      colour: srgb(0x2a1608),
      lid: breed === 'labrador-black' ? base : srgb(0x2a2220),
    },
    tail_: {
      stations: [
        { p: [0, 0.52, -0.33], w: tailFur * 1.1, h: tailFur * 1.1 },
        { p: [0, 0.505, -0.42], w: tailFur * 1.15, h: tailFur * 1.1 },
        { p: [0, 0.47, -0.52], w: tailFur, h: tailFur },
        { p: [0, collie ? 0.36 : 0.42, -0.6], w: tailFur * 0.75, h: tailFur * 0.75 },
        {
          p: [0, collie ? 0.25 : 0.38, collie ? -0.62 : -0.66],
          w: tailFur * 0.2,
          h: tailFur * 0.2,
        },
      ],
      at: [0, 0.3, 0.6],
      colour: (a) =>
        collie ? mix(base, srgb(0xf2eee6), smoothstep(0.75, 0.95, a)) : mix(pale, base, 0.7),
    },
    spec: {
      walk: trotGait(0.42, { stride: 0.8, speed: 1.3, lift: 0.05, fold: 0.9 }),
      run: gallopGait(0.42, { stride: 1.9, speed: 6, pitch: 0.1, bob: 0.025 }),
      neck: ['neck0', 'neck1'],
      head: 'head',
      jaw: 'jaw',
      ears: ['earL', 'earR'],
      tail: ['tail0', 'tail1', 'tail2'],
      muzzle: [0, 0.66, 0.6],
      grazeShare: [1, 0.3, 0.3],
      grazeHeight: 0.08,
      tailSwish: 0.15,
      tailLift: -0.4,
      earFlick: 0.25,
      extra: (s, dt, time) => {
        let st = sit.get(s);
        if (!st) {
          st = { w: 0, timer: new Occasional(s.rng, 6, 18, 12), wag: 0 };
          sit.set(s, st);
        }
        st.timer.tick(dt, s.idle > 0.95);
        const sitting = st.timer.progress >= 0 && st.timer.progress < 0.92 && s.idle > 0.5;
        st.w = approach(st.w, sitting ? 1 : 0, 3, dt);
        const w = st.w;
        // A wagging tail: quick when standing about, gentle at a trot, held out at a gallop.
        st.wag = approach(st.wag, s.idle * 0.6 + s.gait * (1 - s.run) * 0.25, 2, dt);
        const wag = Math.sin(time * 11) * st.wag;
        ['tail0', 'tail1', 'tail2'].forEach((n, i) => {
          const t = s.bone(n);
          t.rotation.y = wag * (0.6 + i * 0.25);
          t.rotation.x += s.idle * -0.35 * (i === 0 ? 1 : 0) + w * 0.5 * (i === 0 ? 1 : 0);
        });
        if (w < 1e-3) return;
        // Sitting: the rump down and back, the hind legs folded flat, the front held up.
        const hips = s.bone('hips');
        hips.rotation.x += -0.62 * w;
        hips.position.y -= 0.13 * w;
        hips.position.z -= 0.05 * w;
        for (const side of ['L', 'R']) {
          s.bone(`hl0${side}`).rotation.x = mixN(s.bone(`hl0${side}`).rotation.x, -0.45, w);
          s.bone(`hl1${side}`).rotation.x = mixN(s.bone(`hl1${side}`).rotation.x, 1.55, w);
          s.bone(`hl2${side}`).rotation.x = mixN(s.bone(`hl2${side}`).rotation.x, -1.75, w);
          s.bone(`hl3${side}`).rotation.x = mixN(s.bone(`hl3${side}`).rotation.x, 0.5, w);
        }
        s.bone('neck0').rotation.x += 0.35 * w;
        s.bone('head').rotation.x -= 0.1 * w;
      },
    },
  });
}

function mixN(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
