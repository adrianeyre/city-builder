/**
 * The zoo's big animals: a reticulated giraffe and an African elephant. The giraffe's long neck is
 * three bones that sway, it paces at a walk (both legs of a side together), gallops with its neck
 * pumping, and browses by reaching up. The elephant's trunk is a six-bone chain that sways and
 * curls, its ears are broad flaps that fan slowly, and it grazes by sweeping its trunk to the
 * ground and back up to its mouth.
 */
import { BufferGeometry, Color, Float32BufferAttribute, type Vector3, Vector3 as V3 } from 'three';
import type { Built } from './build';
import { gallopGait, paceGait, walkGait } from './gaits';
import { finishPart, loft, type Station } from './loft';
import { mix, srgb } from './materials';
import { smoothstep, TAU } from './motion';
import type { QuadState } from './quadMotion';
import { buildQuadruped, type LegProfile } from './quadruped';
import { cone, ell, type Prim, type Vec3, type VertexInfo } from './sdf';
import { giraffeMask, vermiculateMask } from './textures';

function ratio(a: Color, b: Color): Color {
  return new Color(a.r / b.r, a.g / b.g, a.b / b.b);
}

// --- Giraffe ------------------------------------------------------------------------------------

export function buildGiraffe(): Built {
  const cream = srgb(0xd8c49c);
  const patch = srgb(0x7c3f15);
  const muzzle = srgb(0xb59d76);
  const dark = srgb(0x2b211b);
  const leg: LegProfile = {
    top: [0.075, 0.075, 0.075],
    knee: [0.075, 0.08, 0.075],
    cannon: [0.05, 0.05, 0.065],
    fetlock: [0.06, 0.06, 0.075],
    pastern: [0.06, 0.06, 0.06],
  };
  const prims: Prim[] = [
    ell('chest', [0, 2.45, 0.2], [0.35, 0.45, 0.62]),
    ell('chest', [0, 2.82, 0.42], [0.22, 0.24, 0.38], { k: 0.25 }),
    ell('hips', [0, 2.33, -0.5], [0.29, 0.34, 0.42], { k: 0.25 }),
    ell('chest', [0, 2.25, 0.62], [0.24, 0.3, 0.22], { k: 0.2 }),
    cone('chest', [0.18, 2.8, 0.4], [0.2, 2.25, 0.68], 0.14, 0.15, { k: 0.15 }),
    // Neck: long, deep at the base, tapering to a slim throat, with a short mane along the top.
    cone('neck0', [0, 2.7, 0.72], [0, 3.4, 0.98], 0.29, 0.2, { sx: 0.72, k: 0.2 }),
    cone('neck1', [0, 3.4, 0.98], [0, 4.0, 1.17], 0.2, 0.15, { sx: 0.74, k: 0.1 }),
    cone('neck2', [0, 4.0, 1.17], [0, 4.6, 1.33], 0.15, 0.12, { sx: 0.76, k: 0.08 }),
    // Head.
    ell('head', [0, 4.75, 1.4], [0.11, 0.12, 0.15], { k: 0.06 }),
    cone('head', [0, 4.7, 1.46], [0, 4.5, 1.84], 0.1, 0.07, { sx: 0.8, k: 0.06 }),
    ell('head', [0, 4.47, 1.87], [0.072, 0.068, 0.08], { k: 0.05, tag: 'muzzle' }),
    cone('jaw', [0, 4.6, 1.42], [0, 4.44, 1.8], 0.07, 0.048, { k: 0.05 }),
    ell('head', [0.09, 4.73, 1.52], [0.04, 0.035, 0.05], { k: 0.04 }),
    ell('head', [0, 4.83, 1.52], [0.05, 0.04, 0.07], { k: 0.05 }),
    // Legs.
    cone('fl0L', [0.2, 2.25, 0.65], [0.22, 1.95, 0.5], 0.17, 0.13, { k: 0.15 }),
    cone('fl1L', [0.22, 1.95, 0.5], [0.17, 1.05, 0.56], 0.12, 0.07, { k: 0.1 }),
    cone('hl0L', [0.2, 2.3, -0.6], [0.24, 1.8, -0.4], 0.22, 0.15, { k: 0.18 }),
    cone('hl0L', [0.14, 2.35, -0.85], [0.2, 1.8, -0.7], 0.16, 0.11, { k: 0.15 }),
    cone('hl1L', [0.24, 1.8, -0.4], [0.17, 1.12, -0.85], 0.12, 0.07, { k: 0.1 }),
  ];
  const coat = (v: VertexInfo): Color => {
    const c = mix(cream.clone().multiplyScalar(1.04), cream, smoothstep(-0.7, 0.3, v.n.y));
    return mix(c, muzzle, v.w('muzzle'));
  };
  return buildQuadruped({
    cell: 0.072,
    hips: [0, 2.4, -0.5],
    chest: [0, 2.6, 0.4],
    neck: [
      [0, 2.8, 0.72],
      [0, 3.4, 0.98],
      [0, 4.0, 1.17],
    ],
    head: [0, 4.6, 1.33],
    jaw: [0, 4.58, 1.42],
    ears: [0.1, 4.8, 1.34],
    tail: [
      [0, 2.55, -0.92],
      [0, 2.05, -1.0],
      [0, 1.55, -1.03],
    ],
    fore: [
      [0.2, 2.25, 0.65],
      [0.22, 1.95, 0.5],
      [0.17, 1.05, 0.56],
      [0.17, 0.25, 0.57],
      [0.17, 0, 0.66],
    ],
    hind: [
      [0.2, 2.3, -0.6],
      [0.24, 1.8, -0.4],
      [0.17, 1.1, -0.85],
      [0.17, 0.25, -0.8],
      [0.17, 0, -0.72],
    ],
    foreLeg: leg,
    hindLeg: leg,
    prims,
    coat,
    legColour: () => cream,
    roughness: 0.8,
    pattern: {
      coat: { mask: giraffeMask(31), scale: 0.62, tint: ratio(patch, cream) },
      amount: (v) =>
        (1 - v.w('muzzle')) *
        smoothstep(0.7, 1.4, v.p.y) *
        (0.75 + 0.25 * smoothstep(1.4, 2.2, v.p.y)),
    },
    foot: { kind: 'hoof', radius: 0.085, height: 0.12, colour: dark },
    ear: {
      base: [0.09, 4.8, 1.34],
      tip: [0.27, 4.84, 1.29],
      width: 0.05,
      thickness: 0.014,
      cup: 1.1,
      facing: [0.2, 0.1, 1],
      colour: (_a, r) => mix(cream, muzzle, Math.abs(r - 0.5) < 0.22 ? 0.6 : 0),
    },
    eye: {
      outside: [0.5, 4.74, 1.53],
      inside: [0, 4.74, 1.53],
      radius: 0.034,
      colour: srgb(0x120b08),
      lid: srgb(0x3a2a1e),
    },
    tail_: {
      stations: [
        { p: [0, 2.56, -0.9], w: 0.05, h: 0.05 },
        { p: [0, 2.4, -0.98], w: 0.035, h: 0.035 },
        { p: [0, 1.9, -1.02], w: 0.025, h: 0.025 },
        { p: [0, 1.65, -1.03], w: 0.035, h: 0.035 },
        { p: [0, 1.45, -1.03], w: 0.06, h: 0.05 },
        { p: [0, 1.3, -1.03], w: 0.015, h: 0.015 },
      ],
      at: [0, 0.25, 0.6],
      colour: (a) => mix(cream, dark, smoothstep(0.55, 0.65, a)),
    },
    extras: (ctx) => {
      // Ossicones, with dark hair tufts on top, and a short upright mane.
      for (const side of [1, -1]) {
        ctx.set.add(
          ctx.fur,
          loft(
            [
              { p: [0.055 * side, 4.82, 1.37], w: 0.035, h: 0.035 },
              { p: [0.065 * side, 4.94, 1.35], w: 0.026, h: 0.026 },
              { p: [0.07 * side, 5.03, 1.34], w: 0.028, h: 0.028 },
              { p: [0.072 * side, 5.07, 1.34], w: 0.032, h: 0.032 },
              { p: [0.072 * side, 5.1, 1.34], w: 0.008, h: 0.008 },
            ],
            {
              radial: 10,
              steps: 3,
              capStart: true,
              capEnd: true,
              colour: (a) => mix(cream, dark, smoothstep(0.5, 0.7, a)),
              skin: ctx.bones.of('head'),
            },
          ),
        );
      }
      const mane: Station[] = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        return {
          p: [0, 2.98 + t * 1.75, 0.6 + t * 0.66],
          w: 0.018,
          h: 0.06 * (1 - t * 0.4),
          hb: 0.02,
        };
      });
      ctx.set.add(
        ctx.fur,
        loft(mane, {
          radial: 8,
          steps: 3,
          capStart: true,
          capEnd: true,
          colour: srgb(0x7a4a26),
          skin: ctx.chain(['neck0', 'neck1', 'neck2', 'head'], [0, 0.3, 0.65, 0.97], 0.12),
        }),
      );
    },
    spec: {
      walk: paceGait(2.2, { stride: 3.6, speed: 1.4, lift: 0.18, neck: 0.04 }),
      run: gallopGait(2.2, { stride: 6.5, speed: 9, pitch: 0.06, neck: 0.22, bob: 0.06 }),
      neck: ['neck0', 'neck1', 'neck2'],
      head: 'head',
      jaw: 'jaw',
      ears: ['earL', 'earR'],
      tail: ['tail0', 'tail1', 'tail2'],
      muzzle: [0, 4.45, 1.9],
      grazeShare: [0.6, 0.4, 0.3, -0.9],
      grazeHeight: 5.3,
      tailSwish: 0.5,
      tailLift: 0.6,
      earFlick: 0.4,
      extra: (s, _dt, time) => {
        // A slow sway along the neck, out of step with itself.
        ['neck0', 'neck1', 'neck2'].forEach((n, i) => {
          const b = s.bone(n);
          b.rotation.z = 0.025 * Math.sin(time * 0.5 + i * 0.8) * (0.3 + s.idle);
          b.rotation.x += 0.02 * Math.sin(time * 0.37 + i) * s.idle;
        });
      },
    },
  });
}

// --- Elephant -----------------------------------------------------------------------------------

const TRUNK = ['trunk0', 'trunk1', 'trunk2', 'trunk3', 'trunk4', 'trunk5'];

export function buildElephant(): Built {
  const grey = srgb(0x625c56);
  const dark = srgb(0x4b4642);
  const pale = srgb(0x7a736b);
  const leg: LegProfile = {
    top: [0.2, 0.2, 0.2],
    knee: [0.205, 0.21, 0.205],
    cannon: [0.2, 0.205, 0.2],
    fetlock: [0.215, 0.22, 0.215],
    pastern: [0.232, 0.236, 0.232],
  };
  const trunkPts: Vec3[] = [
    [0, 2.45, 2.18],
    [0, 2.05, 2.35],
    [0, 1.6, 2.42],
    [0, 1.15, 2.42],
    [0, 0.75, 2.38],
    [0, 0.45, 2.36],
  ];
  const prims: Prim[] = [
    ell('chest', [0, 2.2, 0.35], [0.74, 0.92, 1.05]),
    ell('hips', [0, 2.15, -0.75], [0.72, 0.86, 0.85], { k: 0.4 }),
    ell('hips', [0, 1.78, -0.2], [0.7, 0.55, 0.9], { k: 0.4 }),
    ell('chest', [0, 2.95, 0.55], [0.38, 0.25, 0.5], { k: 0.3 }),
    // Head: a great domed skull, a broad forehead, and the base of the trunk.
    ell('neck0', [0, 2.6, 1.2], [0.55, 0.6, 0.4], { k: 0.3 }),
    ell('head', [0, 2.82, 1.72], [0.48, 0.55, 0.5], { k: 0.25 }),
    ell('head', [0, 2.72, 2.0], [0.4, 0.45, 0.3], { k: 0.2 }),
    cone('head', [0, 2.6, 2.05], [0, 2.3, 2.25], 0.3, 0.22, { k: 0.15 }),
    cone('jaw', [0, 2.2, 1.85], [0, 2.05, 2.08], 0.16, 0.1, { k: 0.1 }),
    ell('head', [0.36, 2.82, 1.95], [0.1, 0.09, 0.1], { k: 0.12 }),
    // Legs: pillars.
    cone('fl0L', [0.45, 1.95, 0.75], [0.47, 1.45, 0.62], 0.36, 0.3, { k: 0.3 }),
    cone('fl1L', [0.47, 1.45, 0.62], [0.42, 0.55, 0.7], 0.28, 0.23, { k: 0.15 }),
    cone('hl0L', [0.45, 2.0, -1.0], [0.5, 1.3, -0.75], 0.4, 0.3, { k: 0.3 }),
    cone('hl1L', [0.5, 1.3, -0.75], [0.42, 0.6, -0.98], 0.27, 0.23, { k: 0.15 }),
  ];
  const coat = (v: VertexInfo): Color => {
    let c = mix(dark, grey, smoothstep(-0.7, 0.3, v.n.y));
    c = mix(c, pale, smoothstep(0.75, 1, v.n.y) * 0.4);
    return c;
  };
  return buildQuadruped({
    cell: 0.1,
    soft: 0.14,
    hips: [0, 2.3, -0.8],
    chest: [0, 2.4, 0.5],
    neck: [[0, 2.6, 1.2]],
    head: [0, 2.75, 1.6],
    jaw: [0, 2.2, 1.78],
    ears: [0.48, 2.85, 1.55],
    tail: [
      [0, 2.55, -1.6],
      [0, 2.0, -1.72],
      [0, 1.5, -1.75],
    ],
    bones: TRUNK.map((n, i) => [n, i === 0 ? 'head' : TRUNK[i - 1]!, trunkPts[i]!] as const),
    fore: [
      [0.45, 1.95, 0.75],
      [0.47, 1.45, 0.62],
      [0.42, 0.62, 0.7],
      [0.42, 0.36, 0.71],
      [0.42, 0, 0.74],
    ],
    hind: [
      [0.45, 2.0, -1.0],
      [0.5, 1.3, -0.75],
      [0.42, 0.66, -0.98],
      [0.42, 0.36, -0.96],
      [0.42, 0, -0.94],
    ],
    foreLeg: leg,
    hindLeg: leg,
    prims,
    coat,
    legColour: () => grey,
    roughness: 0.92,
    pattern: {
      coat: { mask: vermiculateMask(9), scale: 0.8, tint: new Color(0.86, 0.86, 0.86) },
      amount: () => 0.6,
    },
    limbPattern: 0.6,
    foot: { kind: 'pad', radius: 0.245, height: 0.2, colour: srgb(0x9a907f) },
    eye: {
      outside: [0.8, 2.78, 2.0],
      inside: [0, 2.78, 2.0],
      radius: 0.03,
      colour: srgb(0x1c120c),
      lid: dark,
    },
    tail_: {
      stations: [
        { p: [0, 2.58, -1.55], w: 0.07, h: 0.07 },
        { p: [0, 2.35, -1.68], w: 0.04, h: 0.04 },
        { p: [0, 1.8, -1.74], w: 0.028, h: 0.028 },
        { p: [0, 1.45, -1.75], w: 0.035, h: 0.035 },
        { p: [0, 1.3, -1.75], w: 0.01, h: 0.01 },
      ],
      at: [0, 0.3, 0.65],
      colour: (a) => mix(grey, srgb(0x2a2522), smoothstep(0.75, 0.85, a)),
    },
    extras: (ctx) => {
      // The trunk: a ringed, tapering tube down the chain.
      const st: Station[] = [
        { p: [0, 2.6, 2.1], w: 0.26, h: 0.24 },
        ...trunkPts.slice(1).map((p, i) => {
          const r = 0.2 - i * 0.03;
          return { p, w: r, h: r * 0.92 };
        }),
        { p: [0, 0.32, 2.38], w: 0.07, h: 0.06 },
      ];
      ctx.set.add(
        ctx.fur,
        loft(st, {
          radial: 18,
          steps: 6,
          capStart: false,
          capEnd: true,
          colour: (a, _r, p) => {
            const ring = 0.5 + 0.5 * Math.sin(p.y * 90);
            return mix(grey, dark, ring * 0.35 * smoothstep(0.1, 0.3, a));
          },
          skin: ctx.chain(['head', ...TRUNK], [0, 0.08, 0.25, 0.42, 0.58, 0.74, 0.88], 0.07),
          pattern: 0,
        }),
      );
      // Tusks curving forward and up.
      for (const side of [1, -1]) {
        const tusk: Station[] = Array.from({ length: 6 }, (_, i) => {
          const t = i / 5;
          return {
            p: [side * (0.2 + t * 0.06), 2.2 - Math.sin(t * 1.4) * 0.45, 2.15 + t * 0.55],
            w: 0.07 * (1 - t * 0.75),
            h: 0.07 * (1 - t * 0.75),
          };
        });
        ctx.set.add(
          ctx.horn,
          loft(tusk, {
            radial: 10,
            steps: 3,
            capStart: true,
            capEnd: true,
            colour: srgb(0xeee3c8),
            skin: ctx.bones.of('head'),
          }),
        );
      }
      // Ears: broad, thin flaps hinged at the side of the head.
      for (const side of [1, -1]) {
        const ear = earFlap(side, ctx.bones.of(side > 0 ? 'earL' : 'earR'), grey, srgb(0x84706a));
        ctx.set.add(ctx.fur, ear);
      }
    },
    spec: {
      walk: walkGait(1.9, {
        stride: 2.0,
        speed: 1.3,
        lift: 0.14,
        fold: 0.22,
        bob: 0.03,
        neck: 0.03,
      }),
      run: walkGait(1.9, {
        stride: 3.0,
        speed: 4,
        duty: 0.5,
        lift: 0.22,
        fold: 0.3,
        bob: 0.06,
        neck: 0.05,
      }),
      neck: ['neck0'],
      head: 'head',
      jaw: 'jaw',
      ears: ['earL', 'earR'],
      tail: ['tail0', 'tail1', 'tail2'],
      muzzle: [0, 2.2, 2.05],
      grazeShare: [0.15, 0.1],
      grazeHeight: 2.1,
      tailSwish: 0.4,
      tailLift: 0.3,
      earFlick: 0.15,
      extra: elephantExtra,
    },
  });
}

/** The trunk sways and curls; the ears fan; grazing sweeps the trunk down to the grass and up. */
function elephantExtra(s: QuadState, _dt: number, time: number): void {
  const pluck = s.graze;
  // Grazing cycle: down to the ground (0..0.45), curl up to the mouth (0.45..0.9), pause.
  const cycle = (time * 0.22) % 1;
  const curl = pluck * smoothstep(0.4, 0.6, cycle) * (1 - smoothstep(0.85, 0.98, cycle));
  const reach = pluck * (1 - curl);
  TRUNK.forEach((n, i) => {
    const b = s.bone(n);
    const k = i / (TRUNK.length - 1);
    const sway = (0.06 + 0.04 * k) * Math.sin(time * 0.9 - i * 0.55) * (0.4 + s.idle * 0.6);
    b.rotation.z = sway;
    b.rotation.x =
      0.04 * Math.sin(time * 0.7 - i * 0.6) * s.idle +
      reach * (i < 2 ? 0.08 : -0.1) +
      curl * -0.55 * k +
      s.gait * 0.05 * Math.sin(s.phase * TAU * 2 - i * 0.5);
  });
  for (const [n, side] of [
    ['earL', 1],
    ['earR', -1],
  ] as const) {
    const ear = s.bone(n);
    const fan = 0.5 + 0.5 * Math.sin(time * 0.8 + (side > 0 ? 0 : 1.7));
    ear.rotation.y = side * (0.05 + 0.3 * fan * (0.4 + s.idle * 0.6) + s.run * 0.4);
  }
}

/** A flat, slightly cupped ear flap, hinged along its front edge. */
function earFlap(side: number, bone: number, outer: Color, inner: Color): BufferGeometry {
  // Outline in the ear's plane: u back from the hinge, v down; an African ear's ragged oval.
  const outline: Array<[number, number]> = [];
  const n = 28;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const u = 0.62 + 0.64 * Math.cos(a) + 0.08 * Math.cos(3 * a);
    const v = 0.38 + 0.78 * Math.sin(a) + 0.1 * Math.sin(2 * a);
    outline.push([Math.max(0, u), v]);
  }
  const hinge = new V3(side * 0.48, 2.85, 1.55);
  const uAxis = new V3(side * 0.35, 0, -1).normalize();
  const vAxis = new V3(0, -1, 0);
  const nrm = new V3().crossVectors(uAxis, vAxis).normalize().multiplyScalar(side);
  const rings = 6;
  const pos: number[] = [];
  const index: number[] = [];
  const point = (u: number, v: number, off: number): V3 => {
    const cup = (u * u + v * v) * 0.12;
    return hinge
      .clone()
      .addScaledVector(uAxis, u)
      .addScaledVector(vAxis, v)
      .addScaledVector(nrm, cup + off);
  };
  const layers = [0.025, -0.025];
  const centre: [number, number] = [0.45, 0.2];
  for (const off of layers) {
    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      for (const [u, v] of outline) {
        const p = point(
          centre[0] + (u - centre[0]) * t,
          centre[1] + (v - centre[1]) * t,
          off * (1 - t * 0.6),
        );
        pos.push(p.x, p.y, p.z);
      }
    }
  }
  const per = (rings + 1) * n;
  for (let l = 0; l < 2; l++) {
    for (let r = 0; r < rings; r++) {
      for (let i = 0; i < n; i++) {
        const a = l * per + r * n + i;
        const b = l * per + r * n + ((i + 1) % n);
        const c = a + n;
        const d = b + n;
        if ((l === 0) === side > 0) index.push(a, c, b, b, c, d);
        else index.push(a, b, c, b, d, c);
      }
    }
  }
  // The rim joining the two layers.
  for (let i = 0; i < n; i++) {
    const a = rings * n + i;
    const b = rings * n + ((i + 1) % n);
    if (side > 0) index.push(a, b, per + a, b, per + b, per + a);
    else index.push(a, per + a, b, b, per + a, per + b);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return finishPart(
    g,
    // nrm points in towards the head: the inner face is the one turned that way.
    (_p: Vector3, nn: Vector3) => mix(outer, inner, smoothstep(-0.2, 0.6, nn.dot(nrm))),
    bone,
  );
}
