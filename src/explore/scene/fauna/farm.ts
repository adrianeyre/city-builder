/**
 * The farmyard's four-legged animals: a dairy cow (black-and-white Holstein, or a red-and-white
 * Hereford with horns), a sheep (a woolly cream ewe, or a black-faced Suffolk), a pig (pink, or a
 * spotted Gloucester Old Spot) and a goat (white Saanen, or a brown goat with a pale face stripe).
 * Each is a set of sculpted primitives and landmarks for the shared quadruped builder.
 */
import { Color, type Vector3 } from 'three';
import type { Built } from './build';
import { gallopGait, trotGait, walkGait } from './gaits';
import { loft, type Station } from './loft';
import { mix, srgb } from './materials';
import { smoothstep, TAU } from './motion';
import { buildQuadruped, type LegProfile } from './quadruped';
import { cone, ell, type Prim, type VertexInfo } from './sdf';
import { holsteinMask, spotMask } from './textures';

function ratio(a: Color, b: Color): Color {
  return new Color(a.r / b.r, a.g / b.g, a.b / b.b);
}

const scaleProfile = (p: LegProfile, k: number): LegProfile => ({
  top: [p.top[0] * k, p.top[1] * k, p.top[2] * k],
  knee: [p.knee[0] * k, p.knee[1] * k, p.knee[2] * k],
  cannon: [p.cannon[0] * k, p.cannon[1] * k, p.cannon[2] * k],
  fetlock: [p.fetlock[0] * k, p.fetlock[1] * k, p.fetlock[2] * k],
  pastern: [p.pastern[0] * k, p.pastern[1] * k, p.pastern[2] * k],
});

const CLOVEN_LEG: LegProfile = {
  top: [0.05, 0.05, 0.05],
  knee: [0.05, 0.052, 0.05],
  cannon: [0.036, 0.036, 0.048],
  fetlock: [0.042, 0.042, 0.055],
  pastern: [0.04, 0.04, 0.042],
};

// --- Cow ----------------------------------------------------------------------------------------

export function buildCow(breed: 'holstein' | 'hereford'): Built {
  const hereford = breed === 'hereford';
  const white = srgb(0xdcd6cb);
  const black = srgb(0x1b1918);
  const red = srgb(0x7e3318);
  const muzzle = hereford ? srgb(0xd9a99a) : srgb(0x3a3230);
  const body = hereford ? red : white;
  const prims: Prim[] = [
    ell('chest', [0, 1.08, 0.2], [0.32, 0.38, 0.55]),
    ell('hips', [0, 0.98, -0.15], [0.33, 0.3, 0.45], { k: 0.2 }),
    ell('hips', [0, 1.17, -0.52], [0.29, 0.3, 0.38], { k: 0.18 }),
    ell('hips', [0.19, 1.41, -0.44], [0.07, 0.06, 0.08], { k: 0.1 }),
    ell('hips', [0.09, 1.38, -0.82], [0.05, 0.05, 0.06], { k: 0.08 }),
    cone('chest', [0, 1.4, 0.55], [0, 1.4, 0], 0.12, 0.12, { k: 0.15 }),
    cone('hips', [0, 1.4, 0], [0, 1.42, -0.75], 0.12, 0.11, { k: 0.15 }),
    ell('chest', [0, 1.33, 0.55], [0.15, 0.14, 0.2], { k: 0.14 }),
    ell('chest', [0, 0.9, 0.7], [0.18, 0.2, 0.2], { k: 0.15 }),
    ell('neck0', [0, 0.93, 0.88], [0.06, 0.15, 0.12], { k: 0.12, tag: 'dewlap' }),
    cone('chest', [0.17, 1.33, 0.5], [0.2, 1.0, 0.68], 0.12, 0.12, { k: 0.12 }),
    cone('neck0', [0, 1.15, 0.7], [0, 1.28, 0.98], 0.26, 0.2, { sx: 0.72, k: 0.12 }),
    cone('neck1', [0, 1.28, 0.98], [0, 1.36, 1.1], 0.2, 0.15, { sx: 0.75, k: 0.08 }),
    // Head: a broad poll, a long straight face and a wide, wet muzzle.
    ell('head', [0, 1.37, 1.17], [0.11, 0.1, 0.1], { k: 0.06, tag: 'face' }),
    cone('head', [0, 1.33, 1.2], [0, 1.07, 1.43], 0.1, 0.082, { sx: 0.85, k: 0.06, tag: 'face' }),
    ell('head', [0, 1.02, 1.47], [0.095, 0.078, 0.075], { k: 0.05, tag: 'muzzle' }),
    cone('jaw', [0, 1.22, 1.13], [0, 1.0, 1.4], 0.07, 0.055, { sx: 0.9, k: 0.06 }),
    ell('head', [0.06, 1.22, 1.15], [0.05, 0.1, 0.09], { k: 0.05 }),
    ell('head', [0.085, 1.33, 1.2], [0.035, 0.03, 0.04], { k: 0.03, tag: 'face' }),
    ell('head', [0.045, 1.02, 1.53], [0.014, 0.018, 0.012], { sub: true, k: 0.01 }),
    // Legs.
    cone('fl0L', [0.2, 1.0, 0.68], [0.21, 0.8, 0.52], 0.13, 0.11, { k: 0.1 }),
    cone('fl1L', [0.21, 0.8, 0.52], [0.17, 0.44, 0.57], 0.1, 0.06, { k: 0.07 }),
    ell('fl1L', [0.19, 0.66, 0.55], [0.075, 0.15, 0.08], { k: 0.05 }),
    cone('hl0L', [0.22, 1.2, -0.5], [0.25, 0.85, -0.3], 0.22, 0.15, { k: 0.14 }),
    cone('hl0L', [0.15, 1.25, -0.78], [0.2, 0.85, -0.6], 0.14, 0.11, { k: 0.12 }),
    cone('hl1L', [0.25, 0.85, -0.3], [0.17, 0.52, -0.72], 0.12, 0.065, { k: 0.08 }),
    // Udder and teats.
    ell('hips', [0, 0.69, -0.48], [0.14, 0.12, 0.16], { k: 0.08, tag: 'udder' }),
    cone('hips', [0.05, 0.6, -0.42], [0.05, 0.5, -0.42], 0.018, 0.014, { k: 0.02, tag: 'udder' }),
    cone('hips', [0.05, 0.6, -0.55], [0.05, 0.5, -0.56], 0.018, 0.014, { k: 0.02, tag: 'udder' }),
  ];
  const coat = (v: VertexInfo): Color => {
    let c = mix(body.clone().multiplyScalar(1.08), body, smoothstep(-0.8, 0.2, v.n.y));
    if (hereford) {
      // White face, crest, dewlap, belly line and lower legs.
      const face = v.w('face') + v.w('muzzle') * 0.3;
      c = mix(
        c,
        white,
        Math.max(smoothstep(0.35, 0.8, face), smoothstep(0.45, 0.8, v.w('dewlap'))),
      );
      c = mix(c, white, smoothstep(-0.55, -0.85, v.n.y) * smoothstep(1.05, 0.8, v.p.y));
      c = mix(c, white, smoothstep(0.5, 0.35, v.p.y));
    }
    c = mix(c, muzzle, v.w('muzzle'));
    c = mix(c, srgb(0xe6a59a), v.w('udder'));
    return c;
  };
  const leg: LegProfile = scaleProfile(CLOVEN_LEG, 1.25);
  return buildQuadruped({
    cell: 0.055,
    hips: [0, 1.25, -0.4],
    chest: [0, 1.2, 0.35],
    neck: [
      [0, 1.18, 0.72],
      [0, 1.3, 0.97],
    ],
    head: [0, 1.4, 1.1],
    jaw: [0, 1.26, 1.13],
    ears: [0.09, 1.37, 1.1],
    tail: [
      [0, 1.45, -0.85],
      [0, 1.15, -0.92],
      [0, 0.78, -0.93],
    ],
    fore: [
      [0.2, 1.0, 0.68],
      [0.21, 0.8, 0.52],
      [0.17, 0.42, 0.57],
      [0.17, 0.13, 0.58],
      [0.17, 0, 0.64],
    ],
    hind: [
      [0.22, 1.2, -0.5],
      [0.25, 0.85, -0.3],
      [0.17, 0.5, -0.72],
      [0.17, 0.13, -0.65],
      [0.17, 0, -0.59],
    ],
    foreLeg: leg,
    hindLeg: leg,
    prims,
    coat,
    legColour: (p) => (hereford ? mix(red, white, smoothstep(0.5, 0.38, p.y)) : white),
    roughness: 0.85,
    ...(hereford
      ? {}
      : {
          pattern: {
            coat: { mask: holsteinMask(11), scale: 0.55, tint: ratio(black, white) },
            amount: (v) => (1 - v.w('muzzle')) * (1 - v.w('udder')) * smoothstep(0.5, 0.75, v.p.y),
          },
        }),
    foot: { kind: 'cloven', radius: 0.055, height: 0.075, colour: srgb(0x2d2723) },
    ear: {
      base: [0.1, 1.37, 1.11],
      tip: [0.26, 1.33, 1.08],
      width: 0.055,
      thickness: 0.013,
      cup: 0.9,
      facing: [0.15, -0.2, 1],
      colour: (_a, r) =>
        mix(hereford ? red : white, srgb(0xd9b5aa), Math.abs(r - 0.5) < 0.22 ? 0.7 : 0),
    },
    eye: {
      outside: [0.4, 1.315, 1.2],
      inside: [0, 1.315, 1.2],
      radius: 0.024,
      colour: srgb(0x120c09),
      lid: hereford ? white.clone().multiplyScalar(0.8) : srgb(0x2a2524),
    },
    tail_: {
      stations: [
        { p: [0, 1.46, -0.82], w: 0.035, h: 0.035 },
        { p: [0, 1.38, -0.9], w: 0.03, h: 0.03 },
        { p: [0, 1.1, -0.93], w: 0.02, h: 0.02 },
        { p: [0, 0.75, -0.93], w: 0.018, h: 0.018 },
        { p: [0, 0.62, -0.93], w: 0.04, h: 0.04 },
        { p: [0, 0.48, -0.93], w: 0.04, h: 0.035 },
        { p: [0, 0.4, -0.93], w: 0.008, h: 0.008 },
      ],
      at: [0, 0.2, 0.55],
      colour: (a) => mix(body, hereford ? white : black, smoothstep(0.72, 0.8, a)),
    },
    extras: (ctx) => {
      if (!hereford) return;
      // Short horns curving out and forward.
      for (const side of [1, -1]) {
        const st: Station[] = [
          { p: [0.07 * side, 1.45, 1.13], w: 0.03, h: 0.03 },
          { p: [0.15 * side, 1.47, 1.12], w: 0.024, h: 0.024 },
          { p: [0.22 * side, 1.5, 1.15], w: 0.016, h: 0.016 },
          { p: [0.25 * side, 1.55, 1.2], w: 0.004, h: 0.004 },
        ];
        ctx.set.add(
          ctx.horn,
          loft(st, {
            radial: 8,
            steps: 3,
            capStart: true,
            capEnd: true,
            colour: (a) => mix(srgb(0xe8dcc0), srgb(0x3a3228), smoothstep(0.6, 1, a)),
            skin: ctx.bones.of('head'),
          }),
        );
      }
    },
    spec: {
      walk: walkGait(1.0, { stride: 1.45, speed: 1.1 }),
      run: gallopGait(1.0, { stride: 2.8, speed: 4, pitch: 0.06 }),
      neck: ['neck0', 'neck1'],
      head: 'head',
      jaw: 'jaw',
      ears: ['earL', 'earR'],
      tail: ['tail0', 'tail1', 'tail2'],
      muzzle: [0, 0.98, 1.5],
      grazeShare: [1, 0.3, -0.1],
      grazeHeight: 0.06,
      tailSwish: 0.45,
      tailLift: 0.4,
      earFlick: 0.4,
    },
  });
}

// --- Sheep --------------------------------------------------------------------------------------

export function buildSheep(kind: 'white' | 'blackface'): Built {
  const wool = srgb(0xd3c8ae);
  const face = kind === 'blackface' ? srgb(0x1d1918) : srgb(0xe3dccd);
  const nose = kind === 'blackface' ? srgb(0x141110) : srgb(0xc9a8a0);
  const bump = { bump: 0.028, bumpSize: 0.045 };
  const prims: Prim[] = [
    ell('chest', [0, 0.62, 0.1], [0.23, 0.24, 0.34], { tag: 'wool', ...bump }),
    ell('hips', [0, 0.63, -0.2], [0.235, 0.24, 0.3], { k: 0.12, tag: 'wool', ...bump }),
    cone('neck0', [0, 0.66, 0.3], [0, 0.78, 0.45], 0.16, 0.12, { k: 0.1, tag: 'wool', ...bump }),
    // Face.
    ell('head', [0, 0.84, 0.54], [0.062, 0.066, 0.07], { k: 0.04, tag: 'face' }),
    cone('head', [0, 0.82, 0.57], [0, 0.69, 0.71], 0.05, 0.034, { sx: 0.85, k: 0.04, tag: 'face' }),
    ell('head', [0, 0.675, 0.715], [0.036, 0.034, 0.035], { k: 0.03, tag: 'nose' }),
    cone('jaw', [0, 0.77, 0.56], [0, 0.66, 0.69], 0.03, 0.022, { k: 0.03, tag: 'face' }),
    ell('head', [0, 0.895, 0.52], [0.07, 0.05, 0.065], { k: 0.04, tag: 'wool', ...bump }),
    ell('head', [0.045, 0.835, 0.58], [0.02, 0.018, 0.025], { k: 0.02, tag: 'face' }),
    // Upper legs, mostly hidden in the fleece.
    cone('fl0L', [0.1, 0.5, 0.26], [0.11, 0.36, 0.22], 0.07, 0.05, {
      k: 0.06,
      tag: 'wool',
      ...bump,
    }),
    cone('fl1L', [0.11, 0.36, 0.22], [0.09, 0.21, 0.25], 0.035, 0.024, { k: 0.04, tag: 'face' }),
    cone('hl0L', [0.11, 0.56, -0.26], [0.13, 0.38, -0.15], 0.09, 0.06, {
      k: 0.08,
      tag: 'wool',
      ...bump,
    }),
    cone('hl1L', [0.13, 0.38, -0.15], [0.09, 0.23, -0.33], 0.04, 0.024, { k: 0.04, tag: 'face' }),
  ];
  const coat = (v: VertexInfo): Color => {
    const w = smoothstep(0.35, 0.6, v.w('wool'));
    // Wool is a touch darker and greyer in its creases (where the normal turns down).
    let c = mix(wool.clone().multiplyScalar(0.82), wool, smoothstep(-0.6, 0.4, v.n.y));
    c = mix(face, c, w);
    return mix(c, nose, v.w('nose'));
  };
  const leg = scaleProfile(CLOVEN_LEG, 0.48);
  return buildQuadruped({
    cell: 0.03,
    hips: [0, 0.62, -0.2],
    chest: [0, 0.62, 0.15],
    neck: [[0, 0.68, 0.33]],
    head: [0, 0.84, 0.5],
    jaw: [0, 0.77, 0.56],
    ears: [0.05, 0.85, 0.53],
    tail: [
      [0, 0.66, -0.46],
      [0, 0.54, -0.52],
    ],
    fore: [
      [0.1, 0.48, 0.26],
      [0.11, 0.36, 0.22],
      [0.09, 0.2, 0.25],
      [0.09, 0.06, 0.25],
      [0.09, 0, 0.27],
    ],
    hind: [
      [0.11, 0.55, -0.26],
      [0.13, 0.38, -0.15],
      [0.09, 0.22, -0.33],
      [0.09, 0.06, -0.3],
      [0.09, 0, -0.28],
    ],
    foreLeg: leg,
    hindLeg: leg,
    prims,
    coat,
    legColour: () => face,
    roughness: 0.95,
    foot: { kind: 'cloven', radius: 0.026, height: 0.035, colour: srgb(0x2a2420) },
    ear: {
      base: [0.05, 0.85, 0.53],
      tip: [0.15, 0.82, 0.51],
      width: 0.024,
      thickness: 0.008,
      cup: 0.8,
      facing: [0.2, -0.4, 1],
      colour: (_a, r) => mix(face, nose, Math.abs(r - 0.5) < 0.22 ? 0.5 : 0),
    },
    eye: {
      outside: [0.3, 0.83, 0.59],
      inside: [0, 0.83, 0.59],
      radius: 0.013,
      colour: srgb(0x231a0e),
      lid: face.clone().multiplyScalar(0.7),
    },
    tail_: {
      stations: [
        { p: [0, 0.67, -0.44], w: 0.045, h: 0.04 },
        { p: [0, 0.6, -0.5], w: 0.05, h: 0.045 },
        { p: [0, 0.5, -0.52], w: 0.035, h: 0.03 },
        { p: [0, 0.45, -0.52], w: 0.01, h: 0.01 },
      ],
      at: [0, 0.4],
      colour: () => wool,
    },
    spec: {
      walk: walkGait(0.5, { stride: 0.7, speed: 0.8 }),
      run: gallopGait(0.5, { stride: 1.6, speed: 4, pitch: 0.08 }),
      neck: ['neck0'],
      head: 'head',
      jaw: 'jaw',
      ears: ['earL', 'earR'],
      tail: ['tail0', 'tail1'],
      muzzle: [0, 0.66, 0.73],
      grazeShare: [1, 0.25],
      grazeHeight: 0.04,
      tailSwish: 0.5,
      tailLift: 0.2,
      earFlick: 0.4,
    },
  });
}

// --- Pig ----------------------------------------------------------------------------------------

export function buildPig(kind: 'pink' | 'spotted'): Built {
  const pink = srgb(0xe0a492);
  const pale = srgb(0xe8b9a9);
  const snoutC = srgb(0xe29a8c);
  const black = srgb(0x2a2220);
  const prims: Prim[] = [
    ell('chest', [0, 0.52, 0.12], [0.25, 0.27, 0.4]),
    ell('hips', [0, 0.53, -0.25], [0.255, 0.28, 0.36], { k: 0.15 }),
    ell('hips', [0, 0.58, -0.4], [0.2, 0.2, 0.22], { k: 0.12 }),
    ell('chest', [0, 0.6, 0.42], [0.17, 0.18, 0.15], { k: 0.12 }),
    // Head: a wedge from the jowls down to the flat disc of the snout.
    ell('head', [0, 0.62, 0.55], [0.13, 0.13, 0.12], { k: 0.1 }),
    cone('head', [0, 0.62, 0.6], [0, 0.55, 0.78], 0.1, 0.055, { sx: 0.95, k: 0.05 }),
    ell('head', [0, 0.545, 0.8], [0.055, 0.05, 0.025], { k: 0.03, tag: 'snout' }),
    ell('head', [0.022, 0.55, 0.83], [0.008, 0.012, 0.01], { sub: true, k: 0.006 }),
    cone('jaw', [0, 0.52, 0.58], [0, 0.5, 0.74], 0.07, 0.035, { k: 0.05 }),
    ell('head', [0.075, 0.66, 0.65], [0.03, 0.025, 0.035], { k: 0.03 }),
    // Legs: short and neat.
    cone('fl0L', [0.13, 0.42, 0.33], [0.13, 0.3, 0.28], 0.08, 0.06, { k: 0.08 }),
    cone('fl1L', [0.13, 0.3, 0.28], [0.11, 0.17, 0.3], 0.05, 0.035, { k: 0.05 }),
    cone('hl0L', [0.13, 0.5, -0.38], [0.14, 0.32, -0.3], 0.12, 0.07, { k: 0.1 }),
    cone('hl1L', [0.14, 0.32, -0.3], [0.11, 0.18, -0.4], 0.06, 0.035, { k: 0.05 }),
  ];
  const coat = (v: VertexInfo): Color => {
    const c = mix(pale, pink, smoothstep(-0.7, 0.4, v.n.y));
    return mix(c, snoutC, v.w('snout'));
  };
  const leg = scaleProfile(CLOVEN_LEG, 0.62);
  return buildQuadruped({
    cell: 0.033,
    hips: [0, 0.55, -0.25],
    chest: [0, 0.55, 0.15],
    neck: [[0, 0.58, 0.4]],
    head: [0, 0.64, 0.5],
    jaw: [0, 0.55, 0.56],
    ears: [0.07, 0.72, 0.53],
    tail: [
      [0, 0.62, -0.58],
      [0, 0.62, -0.63],
    ],
    fore: [
      [0.13, 0.4, 0.32],
      [0.13, 0.3, 0.28],
      [0.11, 0.16, 0.3],
      [0.11, 0.05, 0.3],
      [0.11, 0, 0.32],
    ],
    hind: [
      [0.13, 0.48, -0.38],
      [0.14, 0.32, -0.3],
      [0.11, 0.17, -0.41],
      [0.11, 0.05, -0.39],
      [0.11, 0, -0.37],
    ],
    foreLeg: leg,
    hindLeg: leg,
    prims,
    coat,
    legColour: () => pink,
    roughness: 0.62,
    ...(kind === 'spotted'
      ? {
          pattern: {
            coat: { mask: spotMask(5), scale: 0.45, tint: ratio(black, pale) },
            amount: (v: VertexInfo) => (1 - v.w('snout')) * smoothstep(0.2, 0.35, v.p.y),
          },
        }
      : {}),
    foot: { kind: 'cloven', radius: 0.03, height: 0.04, colour: srgb(0x8a6a5a) },
    ear: {
      base: [0.065, 0.72, 0.53],
      tip: [0.12, 0.69, 0.68],
      width: 0.06,
      thickness: 0.01,
      cup: 0.6,
      facing: [0.5, 0.7, 0.4],
      colour: () => pink,
      shape: [0.7, 1, 1, 0.85, 0.55, 0.1],
    },
    eye: {
      outside: [0.3, 0.655, 0.66],
      inside: [0, 0.655, 0.66],
      radius: 0.011,
      colour: srgb(0x160f0b),
      lid: pink.clone().multiplyScalar(0.75),
    },
    tail_: {
      // A curly tail: a short helix.
      stations: Array.from({ length: 9 }, (_, i): Station => {
        const t = i / 8;
        const a = t * TAU * 1.3;
        return {
          p: [Math.sin(a) * 0.025, 0.6 + Math.cos(a) * 0.025 - t * 0.05, -0.6 - t * 0.04],
          w: 0.012 * (1 - t * 0.6),
          h: 0.012 * (1 - t * 0.6),
        };
      }),
      at: [0, 0.5],
      colour: () => pink,
    },
    spec: {
      walk: walkGait(0.42, { stride: 0.62, speed: 0.8, lift: 0.04 }),
      run: trotGait(0.42, { stride: 1.0, speed: 3, offsets: [0.5, 0.38, 0.12, 0], duty: 0.38 }),
      neck: ['neck0'],
      head: 'head',
      jaw: 'jaw',
      ears: ['earL', 'earR'],
      tail: ['tail0', 'tail1'],
      muzzle: [0, 0.52, 0.82],
      grazeShare: [0.8, 0.6],
      grazeHeight: 0.05,
      tailSwish: 0.6,
      tailLift: 0.1,
      earFlick: 0.25,
    },
  });
}

// --- Goat ---------------------------------------------------------------------------------------

export function buildGoat(kind: 'white' | 'brown'): Built {
  const coatC = kind === 'white' ? srgb(0xd6cfc1) : srgb(0x5e3d24);
  const belly = kind === 'white' ? srgb(0xddd7cb) : srgb(0x8a6444);
  const faceStripe = srgb(0xe6dccb);
  const nose = kind === 'white' ? srgb(0xd8b8ac) : srgb(0x2b201a);
  const prims: Prim[] = [
    ell('chest', [0, 0.6, 0.1], [0.17, 0.21, 0.32]),
    ell('hips', [0, 0.6, -0.2], [0.16, 0.19, 0.28], { k: 0.12 }),
    cone('chest', [0, 0.75, 0.22], [0, 0.74, -0.38], 0.07, 0.07, { k: 0.12 }),
    ell('chest', [0, 0.6, 0.32], [0.12, 0.14, 0.12], { k: 0.1 }),
    cone('neck0', [0, 0.66, 0.3], [0, 0.85, 0.42], 0.1, 0.07, { sx: 0.8, k: 0.08 }),
    // Head: long, narrow, with a straight face.
    ell('head', [0, 0.92, 0.45], [0.055, 0.055, 0.065], { k: 0.04, tag: 'face' }),
    cone('head', [0, 0.9, 0.48], [0, 0.78, 0.62], 0.045, 0.03, { sx: 0.85, k: 0.035, tag: 'face' }),
    ell('head', [0, 0.77, 0.63], [0.03, 0.03, 0.032], { k: 0.025, tag: 'nose' }),
    cone('jaw', [0, 0.85, 0.47], [0, 0.75, 0.6], 0.03, 0.02, { k: 0.03, tag: 'face' }),
    ell('head', [0.04, 0.915, 0.49], [0.018, 0.016, 0.022], { k: 0.02, tag: 'face' }),
    cone('fl0L', [0.09, 0.52, 0.3], [0.1, 0.4, 0.22], 0.065, 0.05, { k: 0.07 }),
    cone('fl1L', [0.1, 0.4, 0.22], [0.085, 0.24, 0.25], 0.04, 0.025, { k: 0.04 }),
    cone('hl0L', [0.1, 0.6, -0.28], [0.12, 0.42, -0.16], 0.09, 0.06, { k: 0.08 }),
    cone('hl0L', [0.07, 0.65, -0.42], [0.1, 0.42, -0.34], 0.07, 0.05, { k: 0.06 }),
    cone('hl1L', [0.12, 0.42, -0.16], [0.085, 0.26, -0.34], 0.045, 0.025, { k: 0.04 }),
  ];
  const coat = (v: VertexInfo): Color => {
    let c = mix(belly, coatC, smoothstep(-0.7, 0.2, v.n.y));
    if (kind === 'brown') {
      // Pale stripes down each side of the face, pale belly and lower legs.
      c = mix(c, faceStripe, v.w('face') * smoothstep(0.2, 0.7, v.n.z) * 0.8);
      c = mix(c, faceStripe, smoothstep(0.3, 0.2, v.p.y));
    }
    return mix(c, nose, v.w('nose'));
  };
  const leg = scaleProfile(CLOVEN_LEG, 0.5);
  return buildQuadruped({
    cell: 0.027,
    hips: [0, 0.62, -0.2],
    chest: [0, 0.62, 0.12],
    neck: [[0, 0.7, 0.32]],
    head: [0, 0.92, 0.42],
    jaw: [0, 0.84, 0.47],
    ears: [0.045, 0.92, 0.44],
    tail: [
      [0, 0.74, -0.44],
      [0, 0.8, -0.48],
    ],
    fore: [
      [0.09, 0.5, 0.3],
      [0.1, 0.4, 0.22],
      [0.085, 0.24, 0.25],
      [0.085, 0.06, 0.255],
      [0.085, 0, 0.275],
    ],
    hind: [
      [0.1, 0.6, -0.28],
      [0.12, 0.42, -0.16],
      [0.085, 0.26, -0.34],
      [0.085, 0.06, -0.31],
      [0.085, 0, -0.29],
    ],
    foreLeg: leg,
    hindLeg: leg,
    prims,
    coat,
    legColour: (p: Vector3) =>
      kind === 'brown' ? mix(coatC, faceStripe, smoothstep(0.3, 0.2, p.y)) : coatC,
    roughness: 0.85,
    foot: { kind: 'cloven', radius: 0.026, height: 0.035, colour: srgb(0x3a3028) },
    ear: {
      base: [0.045, 0.93, 0.44],
      tip: [0.15, 0.9, 0.42],
      width: 0.025,
      thickness: 0.007,
      cup: 1,
      facing: [0.3, -0.1, 1],
      colour: (_a, r) => mix(coatC, nose, Math.abs(r - 0.5) < 0.22 ? 0.5 : 0),
    },
    eye: {
      outside: [0.3, 0.912, 0.5],
      inside: [0, 0.912, 0.5],
      radius: 0.012,
      colour: srgb(0x8a6a20),
      lid: coatC.clone().multiplyScalar(0.7),
    },
    tail_: {
      stations: [
        { p: [0, 0.74, -0.42], w: 0.022, h: 0.02 },
        { p: [0, 0.79, -0.47], w: 0.022, h: 0.012 },
        { p: [0, 0.84, -0.48], w: 0.008, h: 0.004 },
      ],
      at: [0, 0.4],
      colour: () => coatC,
    },
    extras: (ctx) => {
      // Horns sweeping back, and a beard.
      for (const side of [1, -1]) {
        const st: Station[] = Array.from({ length: 6 }, (_, i) => {
          const t = i / 5;
          const a = t * 1.6;
          return {
            p: [
              side * (0.025 + t * 0.03),
              0.96 + Math.sin(a) * 0.09,
              0.45 - (1 - Math.cos(a)) * 0.09,
            ],
            w: 0.014 * (1 - t * 0.85),
            h: 0.018 * (1 - t * 0.85),
          };
        });
        ctx.set.add(
          ctx.horn,
          loft(st, {
            radial: 8,
            steps: 3,
            capStart: true,
            capEnd: true,
            colour: (a) => mix(srgb(0x8a7a64), srgb(0x5a4c3c), a),
            skin: ctx.bones.of('head'),
          }),
        );
      }
      ctx.set.add(
        ctx.fur,
        loft(
          [
            { p: [0, 0.76, 0.56], w: 0.016, h: 0.014 },
            { p: [0, 0.72, 0.55], w: 0.02, h: 0.016 },
            { p: [0, 0.66, 0.54], w: 0.012, h: 0.01 },
            { p: [0, 0.63, 0.535], w: 0.003, h: 0.003 },
          ],
          {
            radial: 8,
            steps: 3,
            capStart: true,
            capEnd: true,
            colour: kind === 'white' ? srgb(0xe6e0d2) : srgb(0x3a2a1e),
            skin: ctx.bones.of('jaw'),
          },
        ),
      );
    },
    spec: {
      walk: walkGait(0.5, { stride: 0.8, speed: 1 }),
      run: gallopGait(0.5, { stride: 1.8, speed: 4.5 }),
      neck: ['neck0'],
      head: 'head',
      jaw: 'jaw',
      ears: ['earL', 'earR'],
      tail: ['tail0', 'tail1'],
      muzzle: [0, 0.75, 0.64],
      grazeShare: [1, 0.3],
      grazeHeight: 0.05,
      tailSwish: 0.3,
      tailLift: 0.3,
      earFlick: 0.4,
    },
  });
}
