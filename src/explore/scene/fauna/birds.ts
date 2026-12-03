/**
 * Birds: a mallard (green-headed drake or mottled brown duck), a farmyard hen (russet or white)
 * and a penguin (gentoo or king). They share a skeleton (body, two neck bones, head, tail, two-part
 * wings, legs with IK feet) and an animator with each species' own habits:
 *
 * - The mallard floats with its waterline at y = 0 when swimming, paddling its feet beneath, its
 *   head bobbing, and now and then tips up to dabble; on land it waddles; it can fly.
 * - The hen walks with the head-bob of a chicken (the head holds still, then thrusts forward),
 *   pecks at the ground, scratches with one foot, and runs with her wings half out.
 * - The penguin stands upright and waddles with tiny steps and its flippers held out; it swims
 *   lying flat with its back at the surface, beating its flippers; running is a belly slide.
 */
import { type Color, Vector3 } from 'three';
import { PartSet, sculpt, type Built } from './build';
import { finishPart, loft, type Station } from './loft';
import {
  catchlightMaterial,
  coatMaterial,
  eyeMaterial,
  hornMaterial,
  mix,
  srgb,
  wetMaterial,
} from './materials';
import {
  approach,
  clamp,
  type Animator,
  type LegRig,
  type Motion,
  Occasional,
  smoothstep,
  solveLeg,
  TAU,
  Wander,
  wrap01,
} from './motion';
import { eye } from './parts';
import { BoneList, type RigInstance } from './rig';
import { makeRng, type Rng } from './rng';
import { cone, ell, withMirrors, type Prim, type Vec3, type VertexInfo } from './sdf';
import { mottleMask, vermiculateMask } from './textures';
import { BufferGeometry, Float32BufferAttribute } from 'three';

export type BirdKind = 'drake' | 'duck' | 'brown' | 'white' | 'gentoo' | 'king';
type Family = 'duck' | 'hen' | 'penguin';

const familyOf = (k: BirdKind): Family =>
  k === 'drake' || k === 'duck' ? 'duck' : k === 'gentoo' || k === 'king' ? 'penguin' : 'hen';

/** Where the water surface sits (model y) when each family swims. */
export const BIRD_WATERLINE: Record<Family, number> = { duck: 0.15, hen: 0, penguin: 0.42 };

interface Layout {
  body: Vec3;
  neck: [Vec3, Vec3];
  head: Vec3;
  tail: Vec3;
  shoulder: Vec3;
  wrist: Vec3;
  /** Leg: knee (hidden in the body), ankle, foot base, toe tip; left side. */
  leg: [Vec3, Vec3, Vec3, Vec3];
}

const LAYOUT: Record<Family, Layout> = {
  duck: {
    body: [0, 0.2, 0],
    neck: [
      [0, 0.27, 0.14],
      [0, 0.35, 0.17],
    ],
    head: [0, 0.41, 0.19],
    tail: [0, 0.23, -0.2],
    shoulder: [0.085, 0.26, 0.08],
    wrist: [0.085, 0.265, -0.04],
    leg: [
      [0.05, 0.15, -0.03],
      [0.055, 0.075, -0.035],
      [0.055, 0.012, -0.005],
      [0.055, 0, 0.055],
    ],
  },
  hen: {
    body: [0, 0.26, 0],
    neck: [
      [0, 0.3, 0.08],
      [0, 0.36, 0.1],
    ],
    head: [0, 0.38, 0.11],
    tail: [0, 0.3, -0.14],
    shoulder: [0.085, 0.3, 0.06],
    wrist: [0.085, 0.29, -0.05],
    leg: [
      [0.045, 0.19, 0.0],
      [0.048, 0.115, -0.025],
      [0.048, 0.014, -0.005],
      [0.048, 0, 0.05],
    ],
  },
  penguin: {
    body: [0, 0.33, 0],
    neck: [
      [0, 0.5, 0.0],
      [0, 0.55, 0.01],
    ],
    head: [0, 0.58, 0.02],
    tail: [0, 0.12, -0.1],
    shoulder: [0.14, 0.46, 0.0],
    wrist: [0.15, 0.33, -0.01],
    leg: [
      [0.06, 0.12, 0.0],
      [0.062, 0.055, 0.01],
      [0.062, 0.012, 0.03],
      [0.062, 0, 0.1],
    ],
  },
};

export function buildBird(kind: BirdKind): Built {
  const fam = familyOf(kind);
  const lay = LAYOUT[fam];
  const king = kind === 'king';
  const S = king ? 1.25 : 1;
  const P = (p: Vec3): Vec3 => [p[0] * S, p[1] * S, p[2] * S];
  const bones = new BoneList();
  bones.add('body', null, P(lay.body));
  bones.add('neck0', 'body', P(lay.neck[0]));
  bones.add('neck1', 'neck0', P(lay.neck[1]));
  bones.add('head', 'neck1', P(lay.head));
  bones.add('tail', 'body', P(lay.tail));
  for (const [s, m] of [
    ['L', 1],
    ['R', -1],
  ] as const) {
    const x = (p: Vec3): Vec3 => P([p[0] * m, p[1], p[2]]);
    bones.add(`wing0${s}`, 'body', x(lay.shoulder));
    bones.add(`wing1${s}`, `wing0${s}`, x(lay.wrist));
    bones.add(`leg0${s}`, 'body', x(lay.leg[0]));
    bones.add(`leg1${s}`, `leg0${s}`, x(lay.leg[1]));
    bones.add(`leg2${s}`, `leg1${s}`, x(lay.leg[2]));
    bones.add(`leg3${s}`, `leg2${s}`, x(lay.leg[3]));
  }
  const set = new PartSet();
  const owned: Array<{ dispose(): void }> = [];
  const eyeMat = eyeMaterial();
  const glint = catchlightMaterial();
  const beakMat = hornMaterial(0.35);
  let coatMat;
  let field;
  let lidColour: Color;
  let eyeAt: Vec3;
  const legColour =
    fam === 'duck'
      ? srgb(0xe0782a)
      : fam === 'hen'
        ? srgb(0xd9b13e)
        : king
          ? srgb(0x2a2624)
          : srgb(0xe8762c);

  if (fam === 'duck') {
    const drake = kind === 'drake';
    const prims: Prim[] = [
      ell('body', [0, 0.2, 0], [0.115, 0.095, 0.19], { tag: 'flank' }),
      ell('leg0L', [0.05, 0.12, -0.03], [0.03, 0.035, 0.04], { k: 0.03, tag: 'flank' }),
      ell('body', [0, 0.205, 0.11], [0.105, 0.098, 0.1], { k: 0.06, tag: 'breast' }),
      cone('tail', [0, 0.215, -0.1], [0, 0.245, -0.27], 0.085, 0.018, { k: 0.06, tag: 'rear' }),
      ell('body', [0, 0.255, -0.02], [0.095, 0.055, 0.16], { k: 0.06, tag: 'back' }),
      cone('neck0', [0, 0.25, 0.13], [0, 0.34, 0.17], 0.052, 0.034, { k: 0.04, tag: 'neck' }),
      cone('neck1', [0, 0.34, 0.17], [0, 0.4, 0.19], 0.034, 0.032, { k: 0.03, tag: 'head' }),
      ell('head', [0, 0.425, 0.2], [0.031, 0.036, 0.048], { k: 0.025, tag: 'head' }),
      ell('head', [0, 0.415, 0.222], [0.029, 0.028, 0.034], { k: 0.02, tag: 'head' }),
    ];
    const green = srgb(0x15452a);
    const chestnut = srgb(0x51281a);
    const grey = srgb(0xa3a29c);
    const back = srgb(0x655a4e);
    const black = srgb(0x141414);
    const brown = srgb(0x86663f);
    const crown = srgb(0x3e2e1e);
    const colour = (v: VertexInfo): Color => {
      if (!drake) {
        let c = mix(brown.clone().multiplyScalar(1.15), brown, smoothstep(-0.6, 0.4, v.n.y));
        // A dark crown and eye stripe on a paler face.
        const head = v.w('head');
        if (head > 0.3) {
          c = mix(c, brown.clone().multiplyScalar(1.25), head);
          c = mix(c, crown, smoothstep(0.42, 0.45, v.p.y) * head);
        }
        return c;
      }
      let c = mix(grey.clone().multiplyScalar(1.1), grey, smoothstep(-0.5, 0.3, v.n.y));
      c = mix(c, back, smoothstep(0.35, 0.8, v.n.y) * smoothstep(0.2, 0.0, v.p.z));
      c = mix(c, chestnut, smoothstep(0.08, 0.13, v.p.z) * smoothstep(0.33, 0.28, v.p.y));
      c = mix(c, black, smoothstep(-0.12, -0.18, v.p.z));
      const neckHead = v.w('head') + v.w('neck') * smoothstep(0.33, 0.35, v.p.y);
      c = mix(c, green, clamp(neckHead, 0, 1));
      // The white collar.
      const collar = smoothstep(0.012, 0.004, Math.abs(v.p.y - 0.318)) * v.w('neck');
      return mix(c, srgb(0xf0eee8), collar);
    };
    const res = sculpt(
      withMirrors(prims).map((p) => scalePrim(p, S)),
      bones,
      {
        cell: 0.0135,
        soft: 0.02,
        colour,
        pattern: (v) =>
          drake
            ? smoothstep(0.1, 0.02, v.p.z) *
              (1 - v.w('head')) *
              (1 - v.w('neck')) *
              smoothstep(0.32, 0.25, v.p.y)
            : 1 - v.w('head') * 0.6,
      },
    );
    field = res.field;
    coatMat = coatMaterial(0.7, {
      mask: drake ? vermiculateMask(41) : mottleMask(43),
      scale: drake ? 3 : 5,
      tint: drake ? srgb(0x7a7a76) : srgb(0x40301e),
    });
    set.add(coatMat, res.geometry);
    lidColour = drake ? green : brown;
    eyeAt = [0.03, 0.43, 0.215];
    // Bill: broad and flat, a darker nail at the tip.
    const billC = drake ? srgb(0xc8b432) : srgb(0xc87a30);
    set.add(
      beakMat,
      loft(
        (
          [
            { p: [0, 0.428, 0.232], w: 0.017, h: 0.012, hb: 0.01 },
            { p: [0, 0.418, 0.25], w: 0.019, h: 0.008, hb: 0.007 },
            { p: [0, 0.408, 0.275], w: 0.021, h: 0.006, hb: 0.005 },
            { p: [0, 0.402, 0.293], w: 0.019, h: 0.005, hb: 0.004 },
            { p: [0, 0.399, 0.302], w: 0.01, h: 0.003, hb: 0.003 },
          ] satisfies Station[]
        ).map((s) => scaleStation(s, S)),
        {
          radial: 12,
          steps: 2,
          capStart: true,
          capEnd: true,
          side: [1, 0, 0],
          colour: (a) => mix(billC, srgb(0x1a1612), smoothstep(0.85, 0.95, a) * 0.8),
          skin: bones.of('head'),
        },
      ),
    );
    // Curled black drake tail feathers, or a plain tail.
    const tailStations: Station[] = drake
      ? [
          { p: [0, 0.255, -0.24], w: 0.006, h: 0.006 },
          { p: [0, 0.285, -0.26], w: 0.005, h: 0.005 },
          { p: [0, 0.3, -0.24], w: 0.004, h: 0.004 },
          { p: [0, 0.29, -0.225], w: 0.001, h: 0.001 },
        ]
      : [];
    if (drake) {
      set.add(
        coatMat,
        loft(tailStations, {
          radial: 6,
          steps: 3,
          capEnd: true,
          colour: black,
          skin: bones.of('tail'),
        }),
      );
    }
    set.add(
      coatMat,
      loft(
        [
          { p: [0, 0.235, -0.2], w: 0.04, h: 0.01 },
          { p: [0, 0.245, -0.26], w: 0.05, h: 0.008 },
          { p: [0, 0.25, -0.3], w: 0.03, h: 0.005 },
          { p: [0, 0.25, -0.315], w: 0.005, h: 0.002 },
        ],
        {
          radial: 8,
          steps: 2,
          capStart: true,
          capEnd: true,
          colour: drake ? srgb(0xdedbd2) : brown,
          skin: bones.of('tail'),
        },
      ),
    );
    // Folded wings with the blue speculum.
    for (const side of [1, -1]) {
      const s = side > 0 ? 'L' : 'R';
      set.add(
        coatMat,
        wingLoft(
          side,
          lay,
          S,
          bones.of(`wing0${s}`),
          bones.of(`wing1${s}`),
          drake ? srgb(0x6e6455) : brown,
          srgb(0x2a3a9a),
          true,
        ),
      );
    }
  } else if (fam === 'hen') {
    const white = kind === 'white';
    const body = white ? srgb(0xe4ded2) : srgb(0x8a4220);
    const hackle = white ? srgb(0xeee9df) : srgb(0xb8702c);
    const tailC = white ? srgb(0xdcd6ca) : srgb(0x2a1a12);
    const prims: Prim[] = [
      ell('body', [0, 0.26, 0], [0.1, 0.1, 0.14], { tag: 'body' }),
      ell('leg0L', [0.045, 0.17, -0.005], [0.035, 0.05, 0.042], { k: 0.035, tag: 'body' }),
      ell('body', [0, 0.25, 0.075], [0.095, 0.1, 0.085], { k: 0.05, tag: 'body' }),
      ell('tail', [0, 0.285, -0.1], [0.08, 0.09, 0.08], { k: 0.05, tag: 'body' }),
      cone('neck0', [0, 0.29, 0.07], [0, 0.36, 0.1], 0.052, 0.034, {
        k: 0.04,
        tag: 'hackle',
        bump: 0.004,
        bumpSize: 0.01,
      }),
      cone('neck1', [0, 0.36, 0.1], [0, 0.385, 0.11], 0.034, 0.03, { k: 0.02, tag: 'hackle' }),
      ell('head', [0, 0.392, 0.115], [0.026, 0.03, 0.034], { k: 0.02, tag: 'head' }),
    ];
    const colour = (v: VertexInfo): Color => {
      let c = mix(body.clone().multiplyScalar(0.85), body, smoothstep(-0.6, 0.3, v.n.y));
      c = mix(c, hackle, smoothstep(0.3, 0.7, v.w('hackle') + v.w('head')));
      return c;
    };
    const res = sculpt(withMirrors(prims), bones, {
      cell: 0.013,
      soft: 0.02,
      colour,
      pattern: (v) => (white ? 0 : 1 - v.w('head')),
    });
    field = res.field;
    coatMat = coatMaterial(
      0.85,
      white ? undefined : { mask: mottleMask(7), scale: 5, tint: srgb(0x7a4426) },
    );
    set.add(coatMat, res.geometry);
    lidColour = srgb(0xc0392b);
    eyeAt = [0.024, 0.398, 0.125];
    set.add(
      beakMat,
      loft(
        [
          { p: [0, 0.392, 0.14], w: 0.01, h: 0.009 },
          { p: [0, 0.388, 0.152], w: 0.007, h: 0.006 },
          { p: [0, 0.381, 0.164], w: 0.002, h: 0.002 },
        ],
        {
          radial: 8,
          steps: 2,
          capStart: true,
          capEnd: true,
          colour: srgb(0xd8b24a),
          skin: bones.of('head'),
        },
      ),
    );
    // Comb (a row of rounded points) and wattles, in red.
    const red = srgb(0xc8281e);
    const comb: Station[] = [0, 1, 2, 3, 4].map((i) => ({
      p: [0, 0.42 + Math.sin((i / 4) * Math.PI) * 0.012, 0.135 - i * 0.012],
      w: 0.004,
      h: 0.01 + Math.sin((i / 4) * Math.PI) * 0.006,
      hb: 0.004,
    }));
    set.add(
      coatMat,
      loft(comb, {
        radial: 8,
        steps: 3,
        capStart: true,
        capEnd: true,
        colour: red,
        skin: bones.of('head'),
      }),
    );
    for (const side of [1, -1]) {
      set.add(
        coatMat,
        loft(
          [
            { p: [side * 0.006, 0.378, 0.142], w: 0.004, h: 0.004 },
            { p: [side * 0.007, 0.364, 0.142], w: 0.007, h: 0.008 },
            { p: [side * 0.007, 0.352, 0.14], w: 0.003, h: 0.003 },
          ],
          {
            radial: 8,
            steps: 2,
            capStart: true,
            capEnd: true,
            colour: red,
            skin: bones.of('head'),
          },
        ),
      );
    }
    // A fan of tail feathers.
    for (const [i, a] of [-0.5, 0, 0.5].entries()) {
      set.add(
        coatMat,
        loft(
          [
            { p: [Math.sin(a) * 0.01, 0.3, -0.15], w: 0.03, h: 0.006 },
            { p: [Math.sin(a) * 0.03, 0.36, -0.19], w: 0.032, h: 0.005 },
            { p: [Math.sin(a) * 0.04, 0.41, -0.2 + i * 0.004], w: 0.022, h: 0.004 },
            { p: [Math.sin(a) * 0.045, 0.43, -0.19], w: 0.004, h: 0.002 },
          ],
          {
            radial: 8,
            steps: 3,
            capStart: true,
            capEnd: true,
            side: [Math.cos(a), 0, Math.sin(a)],
            colour: tailC,
            skin: bones.of('tail'),
          },
        ),
      );
    }
    for (const side of [1, -1]) {
      const s = side > 0 ? 'L' : 'R';
      set.add(
        coatMat,
        wingLoft(
          side,
          lay,
          1,
          bones.of(`wing0${s}`),
          bones.of(`wing1${s}`),
          body.clone().multiplyScalar(0.9),
          body,
          false,
        ),
      );
    }
  } else {
    // Penguin.
    const back = king ? srgb(0x3a4652) : srgb(0x16181b);
    const head = srgb(0x111213);
    const belly = srgb(0xf0eee8);
    const orange = srgb(0xf0a020);
    const prims: Prim[] = [
      ell('body', [0, 0.31, 0], [0.155, 0.25, 0.14], { tag: 'body' }),
      ell('body', [0, 0.22, 0.03], [0.15, 0.19, 0.13], { k: 0.06, tag: 'body' }),
      cone('neck0', [0, 0.45, 0.0], [0, 0.55, 0.015], 0.1, 0.075, { k: 0.06, tag: 'neck' }),
      ell('head', [0, 0.6, 0.03], [0.068, 0.072, 0.078], { k: 0.04, tag: 'head' }),
      cone('tail', [0, 0.14, -0.1], [0, 0.07, -0.17], 0.05, 0.015, { k: 0.04, tag: 'body' }),
    ];
    const colour = (v: VertexInfo): Color => {
      // White front, dark back; the boundary sweeps up the sides to the chin.
      const front =
        smoothstep(-0.15, 0.25, v.n.z + 0.02 - Math.abs(v.n.x) * 0.15) *
        smoothstep(0.56, 0.5, v.p.y / S);
      let c = mix(back, belly, front);
      c = mix(c, head, smoothstep(0.5, 0.56, v.p.y / S) * (1 - front));
      if (king) {
        // Orange ear patches and a golden upper breast.
        const ear =
          smoothstep(0.03, 0.01, Math.hypot(Math.abs(v.p.x / S) - 0.055, v.p.y / S - 0.57)) *
          smoothstep(-0.3, 0.2, -v.n.z);
        c = mix(
          c,
          orange,
          Math.max(
            ear,
            smoothstep(0.42, 0.5, v.p.y / S) * front * smoothstep(0.56, 0.52, v.p.y / S),
          ),
        );
      } else {
        // The gentoo's white bonnet stripe over the eye.
        const cap =
          smoothstep(0.022, 0.012, Math.hypot(Math.abs(v.p.x) - 0.045, v.p.y - 0.64)) *
          smoothstep(0.0, 0.3, Math.abs(v.n.x));
        c = mix(c, belly, cap);
      }
      return c;
    };
    const res = sculpt(
      withMirrors(prims).map((p) => scalePrim(p, S)),
      bones,
      { cell: 0.0155 * S, soft: 0.03 * S, colour },
    );
    field = res.field;
    coatMat = wetMaterial(0.42);
    set.add(coatMat, res.geometry);
    lidColour = head;
    eyeAt = [0.05, 0.615, 0.06];
    const billC = king ? srgb(0x1a1a1a) : srgb(0xe2502a);
    set.add(
      beakMat,
      loft(
        (
          [
            { p: [0, 0.605, 0.09], w: 0.016, h: 0.014 },
            { p: [0, 0.6, 0.12], w: 0.011, h: 0.01 },
            { p: [0, 0.592, 0.15], w: 0.006, h: 0.006 },
            { p: [0, 0.585, 0.165], w: 0.002, h: 0.002 },
          ] satisfies Station[]
        ).map((s) => scaleStation(s, S)),
        {
          radial: 10,
          steps: 2,
          capStart: true,
          capEnd: true,
          colour: (a, r) =>
            king ? mix(billC, orange, Math.abs(r - 0.5) > 0.3 && a < 0.7 ? 0.9 : 0) : billC,
          skin: bones.of('head'),
        },
      ),
    );
    // Flippers: flat, stiff, dark above and white beneath.
    for (const side of [1, -1]) {
      const s = side > 0 ? 'L' : 'R';
      set.add(
        coatMat,
        loft(
          (
            [
              { p: [side * 0.105, 0.47, 0.0], w: 0.01, h: 0.035 },
              { p: [side * 0.14, 0.41, -0.005], w: 0.009, h: 0.042 },
              { p: [side * 0.158, 0.3, -0.015], w: 0.007, h: 0.035 },
              { p: [side * 0.152, 0.22, -0.025], w: 0.004, h: 0.018 },
              { p: [side * 0.145, 0.19, -0.03], w: 0.002, h: 0.004 },
            ] satisfies Station[]
          ).map((st) => scaleStation(st, S)),
          {
            radial: 10,
            steps: 3,
            capStart: true,
            capEnd: true,
            side: [side, 0, 0],
            colour: (_a, r) =>
              mix(back, belly, Math.cos(r * TAU) * (side > 0 ? 1 : -1) < -0.2 ? 0.85 : 0),
            skin: {
              bones: [bones.of(`wing0${s}`), bones.of(`wing1${s}`)],
              at: [0, 0.45],
              blend: 0.15,
            },
          },
        ),
      );
    }
  }

  // Eyes.
  for (const side of [1, -1]) {
    const m = (p: Vec3): Vec3 => P([p[0] * side, p[1], p[2]]);
    const at = m(eyeAt);
    const e = eye(
      field,
      [at[0] + side * 0.2, at[1], at[2]],
      [0, at[1], at[2]],
      0.0065 * S * (fam === 'penguin' ? 1.2 : 1),
      bones.of('head'),
      srgb(fam === 'hen' ? 0xb06a1a : 0x140c08),
      [0, 0.3, 1],
      lidColour,
    );
    set.add(eyeMat, e.eye);
    set.add(glint, e.glint);
    set.add(coatMat, e.lid);
  }
  // Legs and feet.
  const footMat = hornMaterial(0.55);
  for (const side of [1, -1]) {
    const s = side > 0 ? 'L' : 'R';
    const m = (p: Vec3): Vec3 => P([p[0] * side, p[1], p[2]]);
    const [knee, ankle, foot] = lay.leg.map(m) as [Vec3, Vec3, Vec3, Vec3];
    const r = (fam === 'penguin' ? 0.014 : fam === 'hen' ? 0.0095 : 0.0075) * S;
    set.add(
      footMat,
      loft(
        [
          { p: knee, w: r * 1.6, h: r * 1.6 },
          { p: ankle, w: r * 1.1, h: r * 1.2 },
          { p: [foot[0], foot[1] + r, foot[2] - r * 0.5], w: r, h: r },
          { p: foot, w: r * 0.9, h: r * 0.9 },
        ],
        {
          radial: 8,
          steps: 2,
          capStart: true,
          capEnd: true,
          colour: legColour,
          skin: {
            bones: [bones.of(`leg0${s}`), bones.of(`leg1${s}`), bones.of(`leg2${s}`)],
            at: [0, 0.45, 0.85],
            blend: 0.08,
          },
        },
      ),
      ...toes(foot, side, fam, S, legColour, bones.of(`leg2${s}`)),
    );
  }
  set.noShadow(glint);
  const blueprint = set.blueprint(bones);
  owned.push(...set.materials, footMat);
  return { blueprint, owned, animate: (rig, seed) => new BirdAnimator(rig, fam, seed, S) };
}

function scalePrim(p: Prim, s: number): Prim {
  if (s === 1) return p;
  const m = (v: Vec3): Vec3 => [v[0] * s, v[1] * s, v[2] * s];
  if (p.kind === 'cone')
    return {
      ...p,
      a: m(p.a),
      b: m(p.b),
      ra: p.ra * s,
      rb: p.rb * s,
      ...(p.k ? { k: p.k * s } : {}),
    };
  return { ...p, c: m(p.c), r: m(p.r), ...(p.k ? { k: p.k * s } : {}) };
}

function scaleStation(st: Station, s: number): Station {
  return {
    ...st,
    p: [st.p[0] * s, st.p[1] * s, st.p[2] * s],
    w: st.w * s,
    h: st.h * s,
    ...(st.hb !== undefined ? { hb: st.hb * s } : {}),
  };
}

/** A folded wing lying along the side, from the shoulder back past the tail; a blue speculum. */
function wingLoft(
  side: number,
  lay: Layout,
  S: number,
  b0: number,
  b1: number,
  colour: Color,
  band: Color,
  speculum: boolean,
) {
  const [sx, sy, sz] = lay.shoulder;
  const len = sz - lay.tail[2] + 0.04;
  const st: Station[] = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    p: [side * (sx + 0.012 - t * 0.02) * S, (sy - 0.005 + t * 0.012) * S, (sz - t * len) * S],
    w: 0.012 * S * (1 - t * 0.5),
    h: 0.045 * S * Math.sin(Math.PI * (0.15 + t * 0.7)),
    hb: 0.03 * S * Math.sin(Math.PI * (0.15 + t * 0.7)),
  }));
  return loft(st, {
    radial: 10,
    steps: 3,
    capStart: true,
    capEnd: true,
    side: [side, 0, 0],
    colour: (a, r) => {
      const lower = Math.cos(r * TAU) < -0.2;
      return speculum && lower && a > 0.35 && a < 0.6
        ? band
        : mix(colour, colour.clone().multiplyScalar(0.75), a);
    },
    skin: { bones: [b0, b1], at: [0, 0.4], blend: 0.15 },
  });
}

/** Feet: webbed for a duck or penguin, three toes forward and one back for a hen. */
function toes(foot: Vec3, side: number, fam: Family, S: number, colour: Color, bone: number) {
  const [fx, , fz] = foot;
  const len = (fam === 'penguin' ? 0.07 : fam === 'hen' ? 0.045 : 0.05) * S;
  const spread = [-0.45, 0, 0.45];
  if (fam === 'hen') {
    return [...spread, Math.PI].map((a) => {
      const l = a === Math.PI ? len * 0.45 : len;
      return loft(
        [
          { p: [fx, 0.004, fz], w: 0.004, h: 0.003 },
          {
            p: [fx + Math.sin(a) * l * 0.6 * side, 0.003, fz + Math.cos(a) * l * 0.6],
            w: 0.0035,
            h: 0.003,
          },
          { p: [fx + Math.sin(a) * l * side, 0.001, fz + Math.cos(a) * l], w: 0.001, h: 0.001 },
        ],
        { radial: 6, steps: 2, capStart: true, capEnd: true, colour, skin: bone },
      );
    });
  }
  // A webbed foot: a thin fan spanning the toes, a touch thicker at the toes.
  const pos: number[] = [fx, 0.006, fz];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const a = -0.5 + i / n;
    const scallop = 1 - 0.18 * Math.sin((i / n) * Math.PI * 2) ** 2;
    pos.push(fx + Math.sin(a) * len * side * scallop, 0.003, fz + Math.cos(a) * len * scallop);
  }
  const top: number[] = [];
  for (let i = 1; i <= n; i++) top.push(0, i, i + 1, 0, i + 1, i);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(top);
  g.computeVertexNormals();
  return [finishPart(g, colour, bone)];
}

// --- Animation ----------------------------------------------------------------------------------

class BirdAnimator implements Animator {
  private readonly rig: RigInstance;
  private readonly fam: Family;
  private readonly rng: Rng;
  private readonly legs: LegRig[];
  private readonly scale: number;
  private phase = 0;
  private walkW = 0;
  private runW = 0;
  private swimW = 0;
  private flyW = 0;
  private idleW = 1;
  private grazeW = 0;
  private flapPhase = 0;
  private readonly look: Wander;
  private readonly special: Occasional;
  private readonly peck: Occasional;
  private readonly bodyRest: Vector3;
  private readonly targets = [new Vector3(), new Vector3()];

  constructor(rig: RigInstance, fam: Family, seed: number, scale: number) {
    this.rig = rig;
    this.fam = fam;
    this.scale = scale;
    this.rng = makeRng(seed ^ 0xb12d);
    this.look = new Wander(this.rng, 0.9, 1.5, 4, 3);
    // Dabbling for a duck, scratching for a hen, a flipper stretch for a penguin.
    this.special = new Occasional(
      this.rng,
      5,
      14,
      fam === 'duck' ? 3.2 : fam === 'hen' ? 1.6 : 1.5,
    );
    this.peck = new Occasional(this.rng, 1, 4, 0.9);
    this.bodyRest = rig.rest.get('body')!.clone();
    const bone = (n: string) => rig.bones.get(n)!;
    this.legs = ['L', 'R'].map((s) => {
      const b0 = bone(`leg0${s}`);
      const b1 = bone(`leg1${s}`);
      const b2 = bone(`leg2${s}`);
      const b3 = bone(`leg3${s}`);
      const toe = b0.position.clone().add(b1.position).add(b2.position).add(this.bodyRest);
      return {
        b0,
        b1,
        b2,
        b3,
        u1: b1.position.clone(),
        u2: b2.position.clone(),
        toe,
        front: false,
        left: s === 'L',
      };
    });
  }

  update(dt: number, motion: Motion, speed: number, time: number): void {
    const fam = this.fam;
    const sp = Math.max(0, speed);
    const onLand = motion === 'walk' || motion === 'run' || motion === 'graze' || motion === 'idle';
    const moving = (motion === 'walk' || motion === 'run' || motion === 'graze') && sp > 0.01;
    this.walkW = approach(this.walkW, moving ? 1 : 0, 6, dt);
    this.runW = approach(this.runW, motion === 'run' ? 1 : 0, 4, dt);
    this.swimW = approach(this.swimW, motion === 'swim' ? 1 : 0, 3, dt);
    this.flyW = approach(this.flyW, motion === 'fly' ? 1 : 0, 4, dt);
    this.grazeW = approach(this.grazeW, motion === 'graze' ? 1 : 0, 3, dt);
    this.idleW = approach(this.idleW, motion === 'idle' ? 1 : 0, 2, dt);
    const S = this.scale;
    // Small steps: a duck's stride is about its leg length; a hen's a little more.
    const stride =
      (fam === 'penguin' ? 0.12 : fam === 'hen' ? 0.16 : 0.13) * S * (1 + this.runW * 0.8);
    if (moving || motion === 'swim')
      this.phase = wrap01(this.phase + (Math.max(sp, motion === 'swim' ? 0.15 : 0) * dt) / stride);
    const ph = this.phase;
    const w = this.walkW;
    const b = (n: string) => this.rig.bones.get(n)!;
    const body = b('body');
    const neck0 = b('neck0');
    const neck1 = b('neck1');
    const head = b('head');
    const tail = b('tail');
    this.look.tick(dt, this.idleW + this.swimW * 0.5);
    this.special.tick(
      dt,
      (this.idleW > 0.8 && fam !== 'duck') || (fam === 'duck' && this.swimW > 0.8),
    );
    this.peck.tick(dt, this.idleW > 0.5 || this.grazeW > 0.5);
    const sp1 = this.special.envelope;

    // Body: reset, then layer the motions.
    body.position.copy(this.bodyRest);
    body.rotation.set(0, 0, 0);
    neck0.rotation.set(0, 0, 0);
    neck1.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    tail.rotation.set(0, 0, 0);
    const step = Math.sin(TAU * ph);
    // Waddle: a roll from foot to foot, strongest in the duck and penguin.
    const roll = (fam === 'hen' ? 0.04 : fam === 'penguin' ? 0.16 : 0.12) * w * (1 - this.swimW);
    body.rotation.z = roll * step;
    body.rotation.y = roll * 0.5 * step;
    body.position.y += Math.abs(Math.cos(TAU * ph)) * 0.01 * S * w;

    if (fam === 'penguin') {
      // Swimming and belly sliding: lie flat, head forward.
      const flat = Math.max(this.swimW, this.runW * w);
      body.rotation.x += flat * 1.45;
      body.position.y -= this.runW * w * (1 - this.swimW) * 0.17 * S;
      body.position.z -= flat * 0.05 * S;
      // Head up out of the water, tail trailing behind.
      neck0.rotation.x -= flat * 0.6;
      head.rotation.x -= flat * 0.55;
      tail.rotation.x -= flat * 1.25;
    }
    if (fam === 'duck') {
      // Dabbling: tip up, tail to the sky, head under.
      const tip = sp1 * this.swimW;
      body.rotation.x += tip * 1.7;
      body.position.y += tip * 0.02;
      neck0.rotation.x += tip * 0.5;
      tail.rotation.x -= tip * 0.4 + this.swimW * 0.15 * Math.sin(time * 2.3) * (1 - tip);
      // Swimming: head bobs a little with each paddle stroke.
      neck1.rotation.x += this.swimW * (1 - tip) * 0.06 * Math.sin(TAU * ph * 2);
    }
    if (fam === 'hen') {
      // The chicken's head-bob: the head holds in space through each step, then thrusts.
      const saw = wrap01(ph * 2);
      const thrust = saw < 0.75 ? -saw / 0.75 : -1 + (saw - 0.75) / 0.25;
      neck0.rotation.x += w * (0.18 + 0.25 * (thrust + 0.5));
      head.rotation.x -= w * 0.25 * (thrust + 0.5);
      // Running: lean forward, neck out.
      body.rotation.x += this.runW * w * 0.35;
      neck0.rotation.x += this.runW * w * 0.3;
    }
    // Pecking (hen) or nibbling at the grass (duck on land): quick strikes to the ground.
    const pk = this.peck.progress;
    const strike = pk >= 0 ? Math.max(0, Math.sin(pk * Math.PI * 3)) : 0;
    const peckW = (this.idleW + this.grazeW) * (fam === 'penguin' ? 0 : 1) * (1 - this.swimW);
    const reachDown = fam === 'hen' ? 1 : 0.6;
    neck0.rotation.x += peckW * (0.25 * this.grazeW + strike * 0.9 * reachDown);
    neck1.rotation.x += peckW * strike * 0.5 * reachDown;
    head.rotation.x += peckW * strike * 0.3;
    body.rotation.x += peckW * strike * 0.35 * reachDown;
    // Looking about: turn the head, with a little help from the neck.
    neck1.rotation.y += this.look.value * 0.4;
    head.rotation.y += this.look.value * 0.6;
    head.rotation.z += (fam === 'hen' ? 0.25 : 0.1) * Math.sin(time * 0.7) * this.idleW;
    // Breathing.
    body.scale.setScalar(1 + 0.012 * Math.sin(time * 3));
    // Flying: neck out, body level, legs trailing.
    neck0.rotation.x += this.flyW * 0.6;
    head.rotation.x -= this.flyW * 0.5;

    // Wings: folded and still; out and beating in flight (and half out when a hen runs); a
    // penguin's flippers held out as it waddles and beating as it swims.
    this.flapPhase += dt * (fam === 'penguin' ? 2.2 : 7);
    const fp = Math.sin(TAU * this.flapPhase);
    for (const [s, side] of [
      ['L', 1],
      ['R', -1],
    ] as const) {
      const w0 = b(`wing0${s}`);
      const w1 = b(`wing1${s}`);
      if (fam === 'penguin') {
        const out = 0.35 * w * (1 - this.swimW) + 0.15 * this.runW;
        const beat = this.swimW * 0.7 * fp + sp1 * this.idleW * 0.8 * Math.sin(time * 9);
        w0.rotation.set(0, 0, side * (out + beat));
        w1.rotation.set(0, 0, side * this.swimW * 0.2 * fp);
      } else {
        const open = Math.max(this.flyW, fam === 'hen' ? this.runW * w * 0.6 : 0);
        // Swing the folded wing out sideways (about y), then beat it (about z).
        w0.rotation.set(0, side * open * 1.35, side * this.flyW * (0.25 + 0.75 * fp));
        w1.rotation.set(0, -side * open * 0.25, side * this.flyW * 0.35 * fp);
      }
    }

    // Legs: IK steps on land; paddling under water; tucked in flight.
    this.legs.forEach((leg, i) => {
      const lp = wrap01(ph + i * 0.5);
      const duty = 0.6;
      const sweep = stride * duty * w;
      let dz: number;
      let dy = 0;
      if (lp < duty) dz = sweep * (0.5 - lp / duty);
      else {
        const t = (lp - duty) / (1 - duty);
        dz = sweep * (-0.5 + t * t * (3 - 2 * t));
        dy = 0.03 * S * Math.sin(Math.PI * t) * w;
      }
      // A hen's scratch: the foot rakes back twice.
      if (fam === 'hen' && i === 0 && this.special.progress >= 0 && this.idleW > 0.5) {
        const p = this.special.progress;
        dz -= Math.max(0, Math.sin(p * Math.PI * 4)) * 0.05;
        dy += Math.max(0, Math.cos(p * Math.PI * 4)) * 0.02 * Math.sin(p * Math.PI);
      }
      const t = this.targets[i]!;
      t.copy(leg.toe);
      t.z += dz;
      t.y += dy;
      if (onLand) solveLeg(leg, t, this.rig.group);
      else {
        leg.b0.rotation.x = 0;
        leg.b1.rotation.x = 0;
      }
      // Paddling: big alternate strokes, the web folding on the return.
      const paddle = this.swimW * Math.sin(TAU * ph + i * Math.PI);
      leg.b0.rotation.x =
        leg.b0.rotation.x * (1 - this.swimW - this.flyW) +
        this.swimW * (0.5 + paddle * 0.6) +
        this.flyW * -1.1;
      leg.b1.rotation.x =
        leg.b1.rotation.x * (1 - this.swimW - this.flyW) + this.swimW * 0.3 + this.flyW * -0.6;
      leg.b2.rotation.x = this.swimW * (paddle > 0 ? 0.2 : 1.1) * 0.6 + this.flyW * 0.9;
    });
  }
}
