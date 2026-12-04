/**
 * Horses and ponies. The body is sculpted (barrel, quarters, withers, a deep narrow neck, a long
 * head with a soft muzzle), the lower legs are lofted with knees, tendons, fetlocks and pasterns,
 * and the hooves, mane, forelock, tail and ears are separate parts. Coats are bay, black, dappled
 * grey or chestnut, with dark points on a bay and white socks and a blaze on a chestnut.
 *
 * Tack is optional: a racehorse wears a small racing saddle on a white number cloth and a bridle;
 * a police horse wears a general-purpose saddle on a navy cloth with a hi-vis trim, and a bridle.
 * A pony is the same build, shorter in the leg, stockier and with a fuller mane.
 */
import { BufferGeometry, Color, Float32BufferAttribute, type Material, Vector3 } from 'three';
import type { Built } from './build';
import { PartSet, sculpt } from './build';
import { finishPart, loft } from './loft';
import {
  catchlightMaterial,
  coatMaterial,
  eyeMaterial,
  hornMaterial,
  mix,
  srgb,
} from './materials';
import { smoothstep, TAU } from './motion';
import { band, ear, eye, hoof, limb, ribbon } from './parts';
import { QuadAnimator, type QuadSpec } from './quadMotion';
import { BoneList } from './rig';
import { cone, ell, fieldNormal, surfacePoint, withMirrors, type Prim, type Vec3 } from './sdf';
import { spotMask } from './textures';
import { numberCloth } from './tack';

export type HorseCoat = 'bay' | 'black' | 'grey' | 'chestnut';
/** A racehorse's number cloth, a police horse's, or a hack's plain saddle for riding out. */
export type HorseTack = 'none' | 'race' | 'police' | 'riding';

interface Coat {
  body: Color;
  back: Color;
  belly: Color;
  points: Color;
  muzzle: Color;
  hair: Color;
  hoof: Color;
  /** White socks (height in metres, 0 for none) and a blaze. */
  socks: number;
  blaze: boolean;
  dapple: boolean;
}

function coatOf(coat: HorseCoat): Coat {
  switch (coat) {
    case 'black':
      return {
        body: srgb(0x241d1a),
        back: srgb(0x1a1513),
        belly: srgb(0x332824),
        points: srgb(0x161211),
        muzzle: srgb(0x2a2220),
        hair: srgb(0x121010),
        hoof: srgb(0x2b2724),
        socks: 0,
        blaze: false,
        dapple: false,
      };
    case 'grey':
      return {
        body: srgb(0xaeaaa3),
        back: srgb(0x9e9a93),
        belly: srgb(0xc2beb7),
        points: srgb(0x8a8680),
        muzzle: srgb(0x4a4542),
        hair: srgb(0xd9d6d0),
        hoof: srgb(0x4a4540),
        socks: 0,
        blaze: false,
        dapple: true,
      };
    case 'chestnut':
      return {
        body: srgb(0x86421e),
        back: srgb(0x763818),
        belly: srgb(0x98522a),
        points: srgb(0x80401c),
        muzzle: srgb(0x6a3a24),
        hair: srgb(0x9a4a20),
        hoof: srgb(0x8a7a66),
        socks: 0.28,
        blaze: true,
        dapple: false,
      };
    default:
      return {
        body: srgb(0x66321a),
        back: srgb(0x512812),
        belly: srgb(0x7a4426),
        points: srgb(0x1b1513),
        muzzle: srgb(0x2b201c),
        hair: srgb(0x15110f),
        hoof: srgb(0x2e2925),
        socks: 0,
        blaze: false,
        dapple: false,
      };
  }
}

export interface HorseOptions {
  readonly coat: HorseCoat;
  readonly tack: HorseTack;
  readonly pony: boolean;
  /** Race number on the cloth. */
  readonly number: number;
}

export function buildHorse(o: HorseOptions): Built {
  const coat = coatOf(o.coat);
  // A pony: shorter legs and neck, a stockier body, all from the horse's proportions.
  const sy = o.pony ? 0.7 : 1;
  const sz = o.pony ? 0.76 : 1;
  const sx = o.pony ? 0.82 : 1;
  const sr = o.pony ? 0.82 : 1;
  const P = (p: Vec3): Vec3 => [p[0] * sx, p[1] * sy, p[2] * sz];
  const R = (r: number): number => r * sr;
  const pc = (
    bone: string,
    a: Vec3,
    b: Vec3,
    ra: number,
    rb: number,
    x: Parameters<typeof cone>[5] = {},
  ): Prim => cone(bone, P(a), P(b), R(ra), R(rb), x);
  const pe = (bone: string, c: Vec3, r: Vec3, x: Parameters<typeof ell>[3] = {}): Prim =>
    ell(bone, P(c), [R(r[0]) * (o.pony ? 1.08 : 1), R(r[1]), R(r[2])], x);

  const bones = new BoneList();
  bones.add('hips', null, P([0, 1.36, -0.35]));
  bones.add('chest', 'hips', P([0, 1.36, 0.3]));
  bones.add('neck0', 'chest', P([0, 1.38, 0.62]));
  bones.add('neck1', 'neck0', P([0, 1.62, 0.84]));
  bones.add('head', 'neck1', P([0, 1.93, 1.0]));
  bones.add('jaw', 'head', P([0, 1.79, 1.05]));
  bones.add('earL', 'head', P([0.055, 1.98, 1.0]));
  bones.add('earR', 'head', P([-0.055, 1.98, 1.0]));
  bones.add('tail0', 'hips', P([0, 1.5, -0.84]));
  bones.add('tail1', 'tail0', P([0, 1.3, -0.98]));
  bones.add('tail2', 'tail1', P([0, 0.95, -1.03]));
  const fore: Vec3[] = [
    [0.15, 1.17, 0.68],
    [0.16, 1.0, 0.52],
    [0.145, 0.5, 0.56],
    [0.145, 0.2, 0.562],
    [0.145, 0, 0.625],
  ];
  const hind: Vec3[] = [
    [0.16, 1.33, -0.52],
    [0.2, 1.0, -0.32],
    [0.15, 0.6, -0.665],
    [0.145, 0.2, -0.605],
    [0.145, 0, -0.535],
  ];
  for (const side of [1, -1]) {
    const s = side > 0 ? 'L' : 'R';
    const m = (p: Vec3): Vec3 => P([p[0] * side, p[1], p[2]]);
    bones.add(`fl0${s}`, 'chest', m(fore[0]!));
    bones.add(`fl1${s}`, `fl0${s}`, m(fore[1]!));
    bones.add(`fl2${s}`, `fl1${s}`, m(fore[2]!));
    bones.add(`fl3${s}`, `fl2${s}`, m(fore[3]!));
    bones.add(`hl0${s}`, 'hips', m(hind[0]!));
    bones.add(`hl1${s}`, `hl0${s}`, m(hind[1]!));
    bones.add(`hl2${s}`, `hl1${s}`, m(hind[2]!));
    bones.add(`hl3${s}`, `hl2${s}`, m(hind[3]!));
  }

  const prims: Prim[] = withMirrors([
    // Barrel, belly, quarters, croup, withers, breast.
    pe('chest', [0, 1.28, 0.16], [0.255, 0.33, 0.48]),
    pe('hips', [0, 1.15, -0.12], [0.24, 0.22, 0.34], { k: 0.2 }),
    pe('hips', [0, 1.32, -0.5], [0.245, 0.29, 0.38], { k: 0.18 }),
    pe('hips', [0, 1.47, -0.52], [0.19, 0.13, 0.3], { k: 0.14 }),
    pe('chest', [0, 1.5, 0.42], [0.1, 0.12, 0.2], { k: 0.14 }),
    pe('chest', [0, 1.17, 0.5], [0.15, 0.17, 0.16], { k: 0.16 }),
    // Shoulder blade, slanting from the withers to the point of the shoulder.
    pc('chest', [0.11, 1.48, 0.4], [0.13, 1.18, 0.64], 0.08, 0.095, { k: 0.12 }),
    // Neck: deep at the base, narrow across, with a crest along the top.
    pc('neck0', [0, 1.36, 0.62], [0, 1.63, 0.84], 0.2, 0.155, { sx: 0.6, k: 0.13 }),
    pc('neck1', [0, 1.63, 0.84], [0, 1.88, 0.96], 0.155, 0.095, { sx: 0.62, k: 0.07 }),
    pc('neck0', [0, 1.58, 0.52], [0, 1.77, 0.78], 0.085, 0.07, { sx: 0.85, k: 0.1 }),
    pc('neck1', [0, 1.77, 0.78], [0, 1.95, 0.96], 0.07, 0.06, { sx: 0.85, k: 0.08 }),
    // Head: a broad flat forehead, flat round jowls either side, a wedge of a face and a soft
    // muzzle; the throat narrows where it meets the neck.
    pe('head', [0, 1.925, 1.06], [0.086, 0.072, 0.1], { k: 0.05 }),
    pc('head', [0, 1.88, 1.1], [0, 1.6, 1.355], 0.072, 0.05, { sx: 0.82, k: 0.04 }),
    pe('head', [0.045, 1.79, 1.07], [0.034, 0.095, 0.1], { rot: [-0.5, 0, 0], k: 0.04 }),
    pe('head', [0, 1.565, 1.38], [0.06, 0.066, 0.074], { k: 0.05, tag: 'muzzle' }),
    pc('jaw', [0, 1.72, 1.04], [0, 1.54, 1.32], 0.045, 0.034, { sx: 0.95, k: 0.05 }),
    pe('jaw', [0, 1.52, 1.355], [0.044, 0.028, 0.044], { k: 0.035, tag: 'muzzle' }),
    pe('head', [0.062, 1.893, 1.12], [0.026, 0.022, 0.038], { k: 0.025 }),
    pe('head', [0.038, 1.585, 1.435], [0.012, 0.02, 0.015], { sub: true, k: 0.012 }),
    // Fore: arm and forearm.
    pc('fl0L', [0.15, 1.17, 0.68], [0.16, 1.0, 0.52], 0.1, 0.09, { k: 0.1 }),
    pc('fl1L', [0.16, 1.0, 0.52], [0.145, 0.5, 0.56], 0.085, 0.05, { k: 0.06 }),
    pe('fl1L', [0.152, 0.87, 0.545], [0.068, 0.14, 0.075], { k: 0.05 }),
    // Hind: thigh, buttock, gaskin.
    pc('hl0L', [0.155, 1.33, -0.52], [0.19, 1.0, -0.33], 0.17, 0.115, { k: 0.14 }),
    pc('hl0L', [0.11, 1.38, -0.78], [0.15, 0.96, -0.62], 0.13, 0.095, { k: 0.12 }),
    pc('hl1L', [0.19, 1.0, -0.33], [0.155, 0.64, -0.66], 0.105, 0.062, { k: 0.07 }),
    pe('hl1L', [0.17, 0.83, -0.52], [0.065, 0.14, 0.085], { rot: [0.75, 0, 0], k: 0.05 }),
  ]);

  const pointsFrom = P([0, 0.74, 0])[1];
  const pointsTo = P([0, 0.5, 0])[1];
  const bodyColour = (p: Vector3, n: Vector3, muzzle: number): Color => {
    let c = mix(coat.belly, coat.body, smoothstep(-0.75, 0.1, n.y));
    c = mix(c, coat.back, smoothstep(0.4, 1, n.y) * 0.6);
    c = mix(c, coat.points, smoothstep(pointsFrom, pointsTo, p.y));
    c = mix(c, coat.muzzle, muzzle);
    // Blaze: a white stripe down the face.
    if (coat.blaze && p.z > P([0, 0, 1.08])[2] && Math.abs(p.x) < R(0.03) && n.z > 0.2) {
      c = mix(c, srgb(0xf2efe8), smoothstep(R(0.03), R(0.018), Math.abs(p.x)));
    }
    return c;
  };
  const { field, geometry: body } = sculpt(prims, bones, {
    cell: o.pony ? 0.037 : 0.049,
    soft: 0.05,
    colour: (v) => bodyColour(v.p, v.n, v.w('muzzle')),
    pattern: (v) =>
      coat.dapple ? smoothstep(pointsTo + 0.2, pointsFrom + 0.3, v.p.y) * (1 - v.w('muzzle')) : 0,
  });

  const pattern = coat.dapple
    ? { mask: spotMask(77), scale: 1.6, tint: new Color(1.12, 1.12, 1.12) }
    : undefined;
  const furMat = coatMaterial(0.8, pattern);
  const hairMat = coatMaterial(0.78);
  const hoofMat = hornMaterial(0.42);
  const eyeMat = eyeMaterial();
  const glintMat = catchlightMaterial();
  const set = new PartSet();
  set.add(furMat, body);

  // Lower legs and hooves.
  const legColour =
    (sockTop: number) =>
    (_a: number, _r: number, p: Vector3): Color => {
      let c = mix(coat.body, coat.points, smoothstep(pointsFrom, pointsTo, p.y));
      if (sockTop > 0) c = mix(c, srgb(0xf0ece4), smoothstep(sockTop + 0.02, sockTop - 0.02, p.y));
      return c;
    };
  for (const side of [1, -1]) {
    const s = side > 0 ? 'L' : 'R';
    const x = (v: number): number => v * side;
    const foreStations = [
      { p: [0.145, 0.53, 0.56], w: 0.04, h: 0.04, hb: 0.04 },
      { p: [0.145, 0.49, 0.56], w: 0.041, h: 0.044, hb: 0.042 },
      { p: [0.145, 0.44, 0.56], w: 0.035, h: 0.034, hb: 0.04 },
      { p: [0.145, 0.32, 0.56], w: 0.029, h: 0.029, hb: 0.045 },
      { p: [0.145, 0.215, 0.562], w: 0.036, h: 0.036, hb: 0.055 },
      { p: [0.145, 0.15, 0.58], w: 0.032, h: 0.032, hb: 0.038 },
      { p: [0.145, 0.095, 0.598], w: 0.034, h: 0.035, hb: 0.034 },
      { p: [0.145, 0.07, 0.603], w: 0.041, h: 0.043, hb: 0.04 },
    ] as const;
    const hindStations = [
      { p: [0.15, 0.65, -0.665], w: 0.04, h: 0.04, hb: 0.05 },
      { p: [0.15, 0.59, -0.665], w: 0.04, h: 0.042, hb: 0.064 },
      { p: [0.148, 0.52, -0.65], w: 0.036, h: 0.035, hb: 0.05 },
      { p: [0.146, 0.36, -0.625], w: 0.03, h: 0.031, hb: 0.045 },
      { p: [0.145, 0.215, -0.605], w: 0.036, h: 0.036, hb: 0.055 },
      { p: [0.145, 0.15, -0.585], w: 0.032, h: 0.032, hb: 0.038 },
      { p: [0.145, 0.095, -0.566], w: 0.034, h: 0.035, hb: 0.034 },
      { p: [0.145, 0.07, -0.56], w: 0.041, h: 0.043, hb: 0.04 },
    ] as const;
    const scaleSt = (
      st: ReadonlyArray<{ p: readonly number[]; w: number; h: number; hb: number }>,
    ) =>
      st.map((q) => ({
        p: P([x(q.p[0]!), q.p[1]!, q.p[2]!]),
        w: R(q.w) * (o.pony ? 1.25 : 1.12),
        h: R(q.h) * (o.pony ? 1.22 : 1.1),
        hb: R(q.hb) * (o.pony ? 1.22 : 1.1),
      }));
    const sockFore = coat.socks > 0 && side > 0 ? 0 : 0;
    const sockHind = coat.socks > 0 ? P([0, coat.socks, 0])[1] : 0;
    set.add(
      furMat,
      limb(
        scaleSt(foreStations),
        [bones.of(`fl2${s}`), bones.of(`fl3${s}`)],
        [4],
        legColour(sockFore),
      ),
      limb(
        scaleSt(hindStations),
        [bones.of(`hl2${s}`), bones.of(`hl3${s}`)],
        [4],
        legColour(sockHind),
      ),
    );
    const ft = fore[4]!;
    const ht = hind[4]!;
    set.add(
      hoofMat,
      hoof(
        P([x(ft[0]), 0, ft[2]]),
        R(0.056) * (o.pony ? 1.1 : 1),
        P([0, 0.085, 0])[1],
        bones.of(`fl3${s}`),
        coat.hoof,
      ),
      hoof(
        P([x(ht[0]), 0, ht[2]]),
        R(0.054) * (o.pony ? 1.1 : 1),
        P([0, 0.085, 0])[1],
        bones.of(`hl3${s}`),
        coat.hoof,
      ),
    );
  }

  // Ears.
  const earColour = (_a: number, r: number): Color => {
    // The hollow (facing forward, round the middle of the section) is darker.
    const inside = smoothstep(0.35, 0.5, Math.abs(r - 0.5) < 0.25 ? 0.5 : 0);
    return mix(coat.body, coat.points.clone().lerp(coat.back, 0.5), inside * 0.7);
  };
  for (const side of [1, -1]) {
    const s = side > 0 ? 'L' : 'R';
    set.add(
      furMat,
      ear(
        P([0.052 * side, 1.975, 1.0]),
        P([0.078 * side, 2.15, 1.04]),
        R(0.04),
        R(0.015),
        1.0,
        bones.of(`ear${s}`),
        earColour,
        [0.7 * side, 0.1, 1],
      ),
    );
  }

  // Eyes.
  for (const side of [1, -1]) {
    const e = eye(
      field,
      P([0.3 * side, 1.872, 1.125]),
      P([0, 1.872, 1.125]),
      R(0.027),
      bones.of('head'),
      srgb(0x150d09),
      [0, 0.3, 1],
      coat.points.clone().lerp(coat.body, 0.4),
    );
    set.add(eyeMat, e.eye);
    set.add(furMat, e.lid);
    set.add(glintMat, e.glint);
  }
  set.noShadow(glintMat);

  // Mane along the crest, forelock, and tail.
  set.add(
    hairMat,
    ...mane(field, P, R, bones, coat.hair, o.pony),
    tail(P, R, bones, coat.hair, o.pony),
  );

  // Tack.
  const owned: Array<{ dispose(): void }> = [];
  if (o.tack !== 'none') {
    const t = tackParts(field, P, R, bones, o.tack, o.number);
    for (const [mat, parts] of t.parts) set.add(mat, ...parts);
    for (const mat of t.noShadow) set.noShadow(mat);
    owned.push(...t.owned);
  }

  const blueprint = set.blueprint(bones);
  owned.push(...set.materials);
  if (pattern?.mask) owned.push(pattern.mask);
  const legLen = P([0, 1.17, 0])[1];
  const spec: QuadSpec = {
    legs: [
      { bones: ['fl0L', 'fl1L', 'fl2L', 'fl3L'], toe: P(fore[4]!), front: true, left: true },
      {
        bones: ['fl0R', 'fl1R', 'fl2R', 'fl3R'],
        toe: P([-fore[4]![0], 0, fore[4]![2]]),
        front: true,
        left: false,
      },
      { bones: ['hl0L', 'hl1L', 'hl2L', 'hl3L'], toe: P(hind[4]!), front: false, left: true },
      {
        bones: ['hl0R', 'hl1R', 'hl2R', 'hl3R'],
        toe: P([-hind[4]![0], 0, hind[4]![2]]),
        front: false,
        left: false,
      },
    ],
    walk: {
      offsets: [0.25, 0.75, 0, 0.5],
      duty: 0.62,
      stride: 1.75 * (legLen / 1.17),
      speed: 1.6 * (legLen / 1.17),
      lift: 0.09 * (legLen / 1.17),
      fold: 0.7,
      bob: 0.012,
      pitch: 0.02,
      neck: 0.05,
      twoBeat: true,
    },
    run: {
      offsets: [0.5, 0.38, 0.12, 0],
      duty: 0.3,
      stride: 5.6 * (legLen / 1.17),
      speed: 11 * (legLen / 1.17),
      lift: 0.22 * (legLen / 1.17),
      fold: 1.5,
      bob: 0.05,
      pitch: 0.07,
      neck: 0.12,
      twoBeat: false,
    },
    neck: ['neck0', 'neck1'],
    head: 'head',
    jaw: 'jaw',
    ears: ['earL', 'earR'],
    tail: ['tail0', 'tail1', 'tail2'],
    muzzle: P([0, 1.52, 1.4]),
    grazeShare: [1, 0.12, -0.3],
    grazeHeight: 0.07,
    tailSwish: 0.35,
    tailLift: 0.55,
    earFlick: 0.35,
  };
  return {
    blueprint,
    owned,
    animate: (rig, seed) => new QuadAnimator(rig, spec, seed),
  };
}

type Pt = (p: Vec3) => Vec3;
type Rd = (r: number) => number;

/** The mane: a ridge of hair along the crest that falls a little to the right, and a forelock. */
function mane(
  field: ReturnType<typeof sculpt>['field'],
  P: Pt,
  R: Rd,
  bones: BoneList,
  hair: Color,
  pony: boolean,
): BufferGeometry[] {
  const stations: Array<{ p: Vec3; w: number; h: number; hb: number }> = [];
  const n = 11;
  const shade = (t: number): Color => mix(hair, hair.clone().multiplyScalar(1.6), t * 0.15);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    // Along the crest from the withers to the poll.
    const z = 0.46 + t * 0.53;
    const y = 1.64 + t * 0.33;
    const from = P([0, y + 0.3, z - 0.15]);
    const toward = P([0, y - 0.1, z + 0.05]);
    const hit = surfacePoint(
      field,
      from,
      [toward[0] - from[0], toward[1] - from[1], toward[2] - from[2]],
      2,
    );
    const thick = (pony ? 1.5 : 1) * (0.5 + Math.sin(Math.PI * Math.min(1, t * 1.15)) * 0.5);
    stations.push({
      p: [hit.x - R(0.022), hit.y + R(0.006) * thick, hit.z],
      w: R(0.032) * thick,
      h: R(0.06) * thick,
      hb: R(0.02),
    });
  }
  const neckSkin = {
    bones: [bones.of('chest'), bones.of('neck0'), bones.of('neck1'), bones.of('head')],
    at: [0, 0.12, 0.5, 0.97],
    blend: 0.12,
  };
  const maneGeo = loft(stations, {
    radial: 10,
    steps: 3,
    capStart: true,
    capEnd: true,
    side: [1, 0, 0],
    colour: (_a, r) => shade(0.5 + 0.5 * Math.sin(r * TAU * 5)),
    skin: neckSkin,
  });
  // Forelock: a tuft from the poll down over the forehead.
  const fl = loft(
    [
      { p: P([0, 1.99, 1.0]), w: R(0.03), h: R(0.02) },
      { p: P([0, 1.97, 1.06]), w: R(0.034), h: R(0.018) },
      { p: P([0, 1.9, 1.13]), w: R(0.03), h: R(0.014) },
      { p: P([0, 1.82, 1.165]), w: R(0.012), h: R(0.006) },
    ],
    { radial: 8, steps: 3, capStart: true, capEnd: true, colour: hair, skin: bones.of('head') },
  );
  return [maneGeo, fl];
}

function tail(P: Pt, R: Rd, bones: BoneList, hair: Color, pony: boolean): BufferGeometry {
  const f = pony ? 1.25 : 1;
  const st = [
    { p: P([0, 1.52, -0.8]), w: R(0.05), h: R(0.05) },
    { p: P([0, 1.45, -0.91]), w: R(0.066) * f, h: R(0.07) * f },
    { p: P([0, 1.27, -0.98]), w: R(0.08) * f, h: R(0.085) * f },
    { p: P([0, 1.0, -1.0]), w: R(0.085) * f, h: R(0.085) * f },
    { p: P([0, 0.75, -0.99]), w: R(0.075) * f, h: R(0.07) * f },
    { p: P([0, 0.58, -0.975]), w: R(0.055) * f, h: R(0.05) * f },
    { p: P([0, pony ? 0.36 : 0.49, -0.97]), w: R(0.015), h: R(0.015) },
  ];
  return loft(st, {
    radial: 14,
    steps: 4,
    capStart: true,
    capEnd: true,
    colour: (a, r) =>
      mix(
        hair,
        hair.clone().multiplyScalar(1.7),
        (0.5 + 0.5 * Math.sin(r * TAU * 7)) * 0.18 + a * 0.1,
      ),
    skin: {
      bones: [bones.of('tail0'), bones.of('tail1'), bones.of('tail2')],
      at: [0, 0.22, 0.55],
      blend: 0.12,
    },
  });
}

/** Bridle, saddle and cloth for a racehorse, a police horse or a horse ridden out. */
function tackParts(
  field: ReturnType<typeof sculpt>['field'],
  P: Pt,
  R: Rd,
  bones: BoneList,
  kind: HorseTack,
  number: number,
): {
  parts: Map<Material, BufferGeometry[]>;
  owned: Array<{ dispose(): void }>;
  noShadow: Material[];
} {
  const leather = hornMaterial(0.5);
  const parts = new Map<Material, BufferGeometry[]>();
  const add = (m: Material, g: BufferGeometry): void => {
    const list = parts.get(m) ?? [];
    list.push(g);
    parts.set(m, list);
  };
  const strap =
    kind === 'police' ? srgb(0x1a1410) : kind === 'riding' ? srgb(0x4a2c18) : srgb(0x2a1a10);
  const head = bones.of('head');
  // Noseband, browband, headpiece and throatlatch, and cheekpieces down to the bit.
  const headAxis = new Vector3(0, -0.27, 0.27).normalize();
  const hx: Vec3 = [headAxis.x, headAxis.y, headAxis.z];
  add(
    leather,
    band(
      field,
      P([0, 1.66, 1.27]),
      hx,
      R(0.022),
      R(0.006),
      strap,
      head,
      [0, TAU],
      [0, 1, 0],
      28,
      R(0.4),
    ),
  );
  add(
    leather,
    band(
      field,
      P([0, 1.95, 1.07]),
      [0, -0.6, 0.8],
      R(0.016),
      R(0.006),
      strap,
      head,
      [-1.3, 1.3],
      [0, 0, 1],
      16,
      R(0.4),
    ),
  );
  add(
    leather,
    band(
      field,
      P([0, 1.94, 0.99]),
      [0, 0.3, 1],
      R(0.018),
      R(0.006),
      strap,
      head,
      [-2.0, 2.0],
      [0, 1, 0],
      20,
      R(0.4),
    ),
  );
  for (const side of [1, -1]) {
    const pts: Vector3[] = [];
    const nrm: Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const c = P([0, 1.93 - t * 0.36, 1.02 + t * 0.27]);
      const from: Vec3 = [c[0] + side * 0.4, c[1], c[2]];
      const hit = surfacePoint(field, from, [-side, 0, 0], 1);
      const nn = fieldNormal(field, hit);
      pts.push(hit.addScaledVector(nn, R(0.004)));
      nrm.push(nn);
    }
    add(leather, ribbonOf(pts, nrm, R(0.016), R(0.006), strap, head));
    // The bit ring.
    const ring = loft(
      Array.from({ length: 13 }, (_, i) => {
        const a = (i / 12) * TAU;
        const c = P([side * 0.072, 1.52 + Math.cos(a) * 0.022, 1.36 + Math.sin(a) * 0.022]);
        return { p: c, w: R(0.0035), h: R(0.0035) };
      }),
      { radial: 6, steps: 2, colour: srgb(0xb8b8b8), skin: bones.of('jaw') },
    );
    add(hornMaterial(0.25), ring);
  }
  // Reins from the bit rings back along each side of the neck, meeting at the withers.
  for (const side of [1, -1]) {
    const reinPts: Vector3[] = [];
    const reinN: Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const c = P([
        side * 0.07 * (1 - t),
        1.52 + t * 0.12 + Math.sin(t * Math.PI) * 0.16,
        1.36 - t * 0.85,
      ]);
      const nn = new Vector3(side, 0.3, 0).normalize();
      if (t > 0.3) {
        const from: Vec3 = [c[0] + side * 0.5, c[1] + 0.2, c[2]];
        const hit = surfacePoint(field, from, [-side, -0.4, 0], 1.2);
        nn.copy(fieldNormal(field, hit));
        reinPts.push(hit.addScaledVector(nn, R(0.005)));
      } else reinPts.push(new Vector3(...c));
      reinN.push(nn);
    }
    add(
      leather,
      ribbonOf(reinPts, reinN, R(0.014), R(0.005), strap, (p) => {
        const t = Math.max(0, Math.min(1, (P([0, 0, 1.36])[2] - p.z) / P([0, 0, 0.85])[2]));
        return new Map([
          [bones.of('head'), Math.max(0, 1 - t * 2)],
          [bones.of('neck1'), Math.max(0, 1 - Math.abs(t - 0.5) * 2)],
          [bones.of('neck0'), Math.max(0, t * 2 - 1)],
        ]);
      }),
    );
  }

  // Saddle cloth and saddle over the back.
  const cloth = numberCloth(kind === 'race' ? number : 0, kind);
  const owned: Array<{ dispose(): void }> = [leather];
  if (cloth.texture) owned.push(cloth.texture);
  owned.push(cloth.material);
  // The police and riding saddles are full-size; a race saddle is a scrap of leather.
  const full = kind !== 'race';
  const zFront = full ? 0.36 : 0.32;
  const zBack = full ? -0.22 : -0.1;
  add(
    cloth.material,
    drape(
      field,
      P,
      R,
      bones,
      zFront,
      zBack,
      full ? 0.42 : 0.36,
      R(0.008),
      true,
      undefined,
      0,
      kind === 'riding' ? 7 : 12,
    ),
  );
  const seatColour =
    kind === 'police' ? srgb(0x2a1b12) : kind === 'riding' ? srgb(0x5b3418) : srgb(0x1a1a1a);
  add(
    leather,
    drape(
      field,
      P,
      R,
      bones,
      zFront - 0.05,
      zBack + (full ? 0.06 : 0.1),
      full ? 0.15 : 0.12,
      R(full ? 0.04 : 0.018),
      false,
      seatColour,
      R(0.012),
    ),
  );
  if (full) {
    // Girth and stirrups hanging either side: a police rider's short, a hack's long enough for the
    // Explorer's feet at the bottom of the barrel.
    const leathers = kind === 'riding' ? 0.36 : 0.22;
    add(
      leather,
      band(
        field,
        P([0, 1.25, 0.24]),
        [0, 0, 1],
        R(0.05),
        R(0.008),
        strap,
        bones.of('chest'),
        [0, TAU],
        [0, 1, 0],
        28,
      ),
    );
    for (const side of [1, -1]) {
      const top = P([side * 0.32, 1.45, 0.15]);
      const leatherStrap = loft(
        [
          { p: top, w: R(0.015), h: R(0.004) },
          { p: [top[0] + side * 0.03, top[1] - leathers, top[2]], w: R(0.015), h: R(0.004) },
        ],
        { radial: 4, steps: 1, side: [0, 0, 1], colour: strap, skin: bones.of('chest') },
      );
      add(leather, leatherStrap);
      const iron = loft(
        Array.from({ length: 13 }, (_, i) => {
          const a = (i / 12) * TAU;
          return {
            p: [
              top[0] + side * 0.012,
              top[1] - leathers - 0.05 + Math.cos(a) * 0.045,
              top[2] + Math.sin(a) * 0.05,
            ] as Vec3,
            w: R(0.005),
            h: R(0.005),
          };
        }),
        { radial: 6, steps: 2, colour: srgb(0xb0b0b0), skin: bones.of('chest') },
      );
      add(hornMaterial(0.25), iron);
    }
  }
  // The cloth is a thin shell close over the coat: letting it cast shadows streaks it with acne.
  return { parts, owned, noShadow: [cloth.material] };
}

function ribbonOf(
  pts: Vector3[],
  nrm: Vector3[],
  width: number,
  thickness: number,
  colour: Color,
  bone: number | ((p: Vector3) => Map<number, number>),
): BufferGeometry {
  return ribbon(pts, nrm, new Vector3(0, 0, 1), width, thickness, colour, bone);
}

/**
 * A cloth or saddle draped over the back between `zFront` and `zBack`, hanging `drop` metres down
 * each side, lifted `lift` off the coat.
 */
function drape(
  field: ReturnType<typeof sculpt>['field'],
  P: Pt,
  R: Rd,
  bones: BoneList,
  zFront: number,
  zBack: number,
  drop: number,
  lift: number,
  uvMapped: boolean,
  colour = new Color(1, 1, 1),
  /** How far off the coat the underside sits (a saddle lies on top of its cloth). */
  base = 0,
  /** Rows from front to back: fewer for a plain cloth, with no painting to show. */
  rows = 12,
): BufferGeometry {
  const cols = 24;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  // Two layers (top and underside) so the cloth has an edge thickness.
  const layer = (offset: number): void => {
    for (let r = 0; r <= rows; r++) {
      const z = P([0, 0, zFront + ((zBack - zFront) * r) / rows])[2];
      for (let c = 0; c <= cols; c++) {
        // Across the back from right (-1) to left (+1), as an arc down to `drop` below the spine.
        const u = (c / cols) * 2 - 1;
        const a = u * 1.45;
        const dir = new Vector3(Math.sin(a), Math.cos(a), 0);
        const centre = P([0, 1.3, 0]);
        const from = new Vector3(centre[0], centre[1], z).addScaledVector(dir, 1);
        const hit = surfacePoint(field, [from.x, from.y, from.z], [-dir.x, -dir.y, 0], 2);
        const n = fieldNormal(field, hit);
        hit.addScaledVector(n, R(0.006) + offset);
        // Cut the sides off at `drop` below the top of the back.
        const topY = P([0, 1.6, 0])[1];
        if (hit.y < topY - P([0, drop, 0])[1]) hit.y = topY - P([0, drop, 0])[1];
        pos.push(hit.x, hit.y, hit.z);
        uv.push(c / cols, 1 - r / rows);
      }
    }
  };
  layer(base + lift);
  layer(base);
  const per = (rows + 1) * (cols + 1);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + cols + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
      index.push(per + a, per + a + 1, per + b, per + a + 1, per + b + 1, per + b);
    }
  }
  // Edges.
  const edge = (i: number, j: number): void => {
    index.push(i, j, per + i, j, per + j, per + i);
  };
  for (let c = 0; c < cols; c++) {
    edge(c + 1, c);
    edge(rows * (cols + 1) + c, rows * (cols + 1) + c + 1);
  }
  for (let r = 0; r < rows; r++) {
    edge(r * (cols + 1), (r + 1) * (cols + 1));
    edge((r + 1) * (cols + 1) + cols, r * (cols + 1) + cols);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uvMapped ? uv : uv.map(() => 0), 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const chest = bones.of('chest');
  const hips = bones.of('hips');
  return finishPart(geo, colour, (p) => {
    const t = smoothstep(P([0, 0, 0.1])[2], P([0, 0, -0.3])[2], p.z);
    return new Map([
      [chest, 1 - t],
      [hips, t],
    ]);
  });
}
