/**
 * A general builder for four-legged animals, used by the farm animals, the dog and the zoo's
 * giraffe and elephant (the horse has its own, older builder in `equids.ts`). A species gives its
 * skeleton landmarks, the sculpted primitives of its body (one side; the other is mirrored), the
 * profile of its lower legs, its feet, ears, eyes and tail, its colouring and its gaits, plus any
 * extras (horns, an udder, a trunk). This turns that into a shared blueprint and an animator.
 */
import { type Color, type Material, Vector3 } from 'three';
import { PartSet, sculpt, type Built } from './build';
import { loft, type SkinAlong, type Station } from './loft';
import {
  catchlightMaterial,
  coatMaterial,
  eyeMaterial,
  hornMaterial,
  type CoatPattern,
} from './materials';
import { clovenHoof, ear, eye, hoof, limb } from './parts';
import { QuadAnimator, type QuadSpec } from './quadMotion';
import { BoneList } from './rig';
import { withMirrors, type Field, type Prim, type Vec3, type VertexInfo } from './sdf';

/** Half-widths of a lower-leg section: across, to the front, to the back. */
export type Section = readonly [number, number, number];

export interface LegProfile {
  /** The top of the lofted part, tucked into the sculpted upper leg. */
  readonly top: Section;
  readonly knee: Section;
  readonly cannon: Section;
  readonly fetlock: Section;
  readonly pastern: Section;
}

export type FootKind = 'hoof' | 'cloven' | 'paw' | 'pad';

export interface QuadDef {
  readonly cell: number;
  readonly soft?: number;
  readonly hips: Vec3;
  readonly chest: Vec3;
  readonly neck: readonly Vec3[];
  readonly head: Vec3;
  readonly jaw?: Vec3;
  readonly ears?: Vec3;
  readonly tail: readonly Vec3[];
  /** Extra bones: name, parent, position. */
  readonly bones?: ReadonlyArray<readonly [string, string, Vec3]>;
  /** Left legs, top to toe: hip or shoulder, stifle or elbow, hock or knee, fetlock, toe. */
  readonly fore: readonly [Vec3, Vec3, Vec3, Vec3, Vec3];
  readonly hind: readonly [Vec3, Vec3, Vec3, Vec3, Vec3];
  readonly foreLeg: LegProfile;
  readonly hindLeg: LegProfile;
  /** Sculpted body, left side and midline (mirrored). Leg bones are fl0L..fl3L, hl0L..hl3L. */
  readonly prims: readonly Prim[];
  readonly coat: (v: VertexInfo) => Color;
  readonly legColour: (p: Vector3) => Color;
  readonly pattern?: { readonly coat: CoatPattern; readonly amount: (v: VertexInfo) => number };
  /** How strongly the coat pattern shows on the lofted lower legs (default none). */
  readonly limbPattern?: number;
  readonly roughness: number;
  readonly foot: {
    readonly kind: FootKind;
    readonly radius: number;
    readonly height: number;
    readonly colour: Color;
  };
  readonly ear?: {
    readonly base: Vec3;
    readonly tip: Vec3;
    readonly width: number;
    readonly thickness: number;
    readonly cup: number;
    readonly facing: Vec3;
    readonly colour: (along: number, around: number) => Color;
    readonly shape?: readonly number[];
  };
  readonly eye: {
    readonly outside: Vec3;
    readonly inside: Vec3;
    readonly radius: number;
    readonly colour: Color;
    readonly lid: Color;
  };
  /** Tail stations (midline) and where each tail bone takes over along it. */
  readonly tail_?: {
    readonly stations: readonly Station[];
    readonly at: readonly number[];
    readonly colour: (along: number, around: number) => Color;
    readonly radial?: number;
  };
  readonly extras?: (ctx: ExtraContext) => void;
  readonly spec: Omit<QuadSpec, 'legs'>;
}

export interface ExtraContext {
  readonly field: Field;
  readonly bones: BoneList;
  readonly set: PartSet;
  readonly fur: Material;
  readonly horn: Material;
  /** Skin along a chain of named bones. */
  chain(names: readonly string[], at: readonly number[], blend?: number): SkinAlong;
}

const mirror = (p: Vec3): Vec3 => [-p[0], p[1], p[2]];

function legStations(j: readonly Vec3[], profile: LegProfile, footTop: Vec3): Station[] {
  const [, , j2, j3] = j as [Vec3, Vec3, Vec3, Vec3, Vec3];
  const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  const up = (j2[1] - j3[1]) * 0.14;
  const s = (p: Vec3, sec: Section): Station => ({ p, w: sec[0], h: sec[1], hb: sec[2] });
  return [
    s([j2[0], j2[1] + up, j2[2]], profile.top),
    s(j2, profile.knee),
    s(lerp(j2, j3, 0.3), profile.cannon),
    s(lerp(j2, j3, 0.72), profile.cannon),
    s(j3, profile.fetlock),
    s(lerp(j3, footTop, 0.55), profile.pastern),
    s(footTop, [profile.pastern[0] * 1.08, profile.pastern[1] * 1.08, profile.pastern[2] * 1.05]),
  ];
}

export function buildQuadruped(def: QuadDef): Built {
  const bones = new BoneList();
  bones.add('hips', null, def.hips);
  bones.add('chest', 'hips', def.chest);
  const neckNames = def.neck.map((_, i) => `neck${i}`);
  def.neck.forEach((p, i) => bones.add(`neck${i}`, i === 0 ? 'chest' : `neck${i - 1}`, p));
  const lastNeck = neckNames[neckNames.length - 1] ?? 'chest';
  bones.add('head', lastNeck, def.head);
  if (def.jaw) bones.add('jaw', 'head', def.jaw);
  if (def.ears) {
    bones.add('earL', 'head', def.ears);
    bones.add('earR', 'head', mirror(def.ears));
  }
  const tailNames = def.tail.map((_, i) => `tail${i}`);
  def.tail.forEach((p, i) => bones.add(`tail${i}`, i === 0 ? 'hips' : `tail${i - 1}`, p));
  for (const [side, m] of [
    ['L', (p: Vec3): Vec3 => p],
    ['R', mirror],
  ] as const) {
    def.fore
      .slice(0, 4)
      .forEach((p, i) => bones.add(`fl${i}${side}`, i === 0 ? 'chest' : `fl${i - 1}${side}`, m(p)));
    def.hind
      .slice(0, 4)
      .forEach((p, i) => bones.add(`hl${i}${side}`, i === 0 ? 'hips' : `hl${i - 1}${side}`, m(p)));
  }
  for (const [name, parent, pos] of def.bones ?? []) bones.add(name, parent, pos);

  const { field, geometry: body } = sculpt(withMirrors(def.prims), bones, {
    cell: def.cell,
    soft: def.soft ?? def.cell * 1.4,
    colour: def.coat,
    ...(def.pattern ? { pattern: def.pattern.amount } : {}),
  });
  const fur = coatMaterial(def.roughness, def.pattern?.coat);
  const horn = hornMaterial(0.42);
  const eyeMat = eyeMaterial();
  const glint = catchlightMaterial();
  const set = new PartSet();
  set.add(fur, body);

  // Lower legs and feet.
  const f = def.foot;
  for (const [side, m] of [
    ['L', (p: Vec3): Vec3 => p],
    ['R', mirror],
  ] as const) {
    for (const [prefix, joints, profile] of [
      ['fl', def.fore, def.foreLeg],
      ['hl', def.hind, def.hindLeg],
    ] as const) {
      const j = joints.map(m);
      const toe = j[4]!;
      const footTop: Vec3 =
        f.kind === 'paw' || f.kind === 'pad'
          ? [toe[0], f.height, toe[2] - f.radius * 0.3]
          : [toe[0], f.height * 0.92, toe[2] - f.height * 0.35];
      const stations = legStations(j, profile, footTop);
      const b2 = bones.of(`${prefix}2${side}`);
      const b3 = bones.of(`${prefix}3${side}`);
      set.add(
        fur,
        limb(stations, [b2, b3], [4], (_a, _r, p) => def.legColour(p), 12, def.limbPattern ?? 0),
      );
      if (f.kind === 'hoof') set.add(horn, hoof(toe, f.radius, f.height, b3, f.colour));
      else if (f.kind === 'cloven')
        set.add(horn, ...clovenHoof(toe, f.radius, f.height, b3, f.colour));
      else if (f.kind === 'paw') {
        set.add(fur, paw(toe, f.radius, f.height, b3, def.legColour(new Vector3(...toe))));
        set.add(horn, ...claws(toe, f.radius, b3, f.colour));
      } else {
        set.add(fur, pad(toe, f.radius, f.height, b3, def.legColour(new Vector3(...toe))));
        set.add(horn, ...nails(toe, f.radius, b3, f.colour));
      }
    }
  }

  if (def.ear) {
    const e = def.ear;
    for (const [side, s] of [
      [1, 'L'],
      [-1, 'R'],
    ] as const) {
      const m = (p: Vec3): Vec3 => [p[0] * side, p[1], p[2]];
      set.add(
        fur,
        ear(
          m(e.base),
          m(e.tip),
          e.width,
          e.thickness,
          e.cup,
          bones.of(`ear${s}`),
          e.colour,
          m(e.facing),
          e.shape,
        ),
      );
    }
  }
  for (const side of [1, -1]) {
    const m = (p: Vec3): Vec3 => [p[0] * side, p[1], p[2]];
    const ey = eye(
      field,
      m(def.eye.outside),
      m(def.eye.inside),
      def.eye.radius,
      bones.of('head'),
      def.eye.colour,
      [0, 0.3, 1],
      def.eye.lid,
    );
    set.add(eyeMat, ey.eye);
    set.add(glint, ey.glint);
    set.add(fur, ey.lid);
  }
  set.noShadow(glint);
  if (def.tail_) {
    const t = def.tail_;
    set.add(
      fur,
      loft(t.stations, {
        radial: t.radial ?? 10,
        steps: 3,
        capStart: true,
        capEnd: true,
        colour: (a, r) => t.colour(a, r),
        skin: { bones: tailNames.map((n) => bones.of(n)), at: t.at, blend: 0.1 },
      }),
    );
  }
  def.extras?.({
    field,
    bones,
    set,
    fur,
    horn,
    chain: (names, at, blend = 0.1) => ({ bones: names.map((n) => bones.of(n)), at, blend }),
  });

  const blueprint = set.blueprint(bones);
  const owned: Array<{ dispose(): void }> = [...set.materials];
  if (def.pattern?.coat.mask) owned.push(def.pattern.coat.mask);
  const spec: QuadSpec = {
    ...def.spec,
    legs: [
      { bones: ['fl0L', 'fl1L', 'fl2L', 'fl3L'], toe: def.fore[4], front: true, left: true },
      {
        bones: ['fl0R', 'fl1R', 'fl2R', 'fl3R'],
        toe: mirror(def.fore[4]),
        front: true,
        left: false,
      },
      { bones: ['hl0L', 'hl1L', 'hl2L', 'hl3L'], toe: def.hind[4], front: false, left: true },
      {
        bones: ['hl0R', 'hl1R', 'hl2R', 'hl3R'],
        toe: mirror(def.hind[4]),
        front: false,
        left: false,
      },
    ],
  };
  return { blueprint, owned, animate: (rig, seed) => new QuadAnimator(rig, spec, seed) };
}

/** A dog's paw: a rounded pad with the toes as gentle lobes. */
function paw(toe: Vec3, r: number, h: number, bone: number, colour: Color) {
  const [x, , z] = toe;
  return loft(
    [
      { p: [x, h * 0.05, z - r * 0.75], w: r * 0.5, h: r * 0.3 },
      { p: [x, h * 0.35, z - r * 0.55], w: r * 0.85, h: r * 0.75 },
      { p: [x, h * 0.45, z], w: r * 0.95, h: r * 0.55, hb: r * 0.45, sq: 2.4 },
      { p: [x, h * 0.3, z + r * 0.5], w: r * 0.85, h: r * 0.35, hb: r * 0.3, sq: 2.4 },
      { p: [x, h * 0.25, z + r * 0.75], w: r * 0.4, h: r * 0.15 },
    ],
    { radial: 12, steps: 3, capStart: true, capEnd: true, side: [1, 0, 0], colour, skin: bone },
  );
}

function claws(toe: Vec3, r: number, bone: number, colour: Color) {
  return [-0.55, -0.18, 0.18, 0.55].map((o) => {
    const x = toe[0] + o * r;
    const z = toe[2] + r * 0.78;
    return loft(
      [
        { p: [x, r * 0.22, z - r * 0.08], w: r * 0.09, h: r * 0.07 },
        { p: [x, r * 0.16, z + r * 0.06], w: r * 0.06, h: r * 0.05 },
        { p: [x, r * 0.06, z + r * 0.13], w: r * 0.015, h: r * 0.015 },
      ],
      { radial: 6, steps: 2, capStart: true, capEnd: true, colour, skin: bone },
    );
  });
}

/** An elephant's foot: a broad cylindrical pad. */
function pad(toe: Vec3, r: number, h: number, bone: number, colour: Color) {
  const [x, , z] = toe;
  return loft(
    [
      { p: [x, 0, z], w: r * 0.92, h: r * 1.0, hb: r * 0.92, sq: 2.2 },
      { p: [x, h * 0.12, z], w: r, h: r * 1.06, hb: r, sq: 2.2 },
      { p: [x, h * 0.5, z - r * 0.05], w: r * 0.98, h: r * 1.02, hb: r * 0.96, sq: 2.2 },
      { p: [x, h, z - r * 0.15], w: r * 0.92, h: r * 0.92, hb: r * 0.9 },
    ],
    { radial: 16, steps: 2, capStart: true, capEnd: true, side: [1, 0, 0], colour, skin: bone },
  );
}

function nails(toe: Vec3, r: number, bone: number, colour: Color) {
  return [-0.5, 0, 0.5].map((o) => {
    const a = o * 0.9;
    const x = toe[0] + Math.sin(a) * r * 0.98;
    const z = toe[2] + Math.cos(a) * r * 1.02;
    return loft(
      [
        { p: [x, 0.005, z], w: r * 0.2, h: r * 0.07 },
        { p: [x, r * 0.16, z], w: r * 0.22, h: r * 0.08 },
        { p: [x, r * 0.3, z - r * 0.03], w: r * 0.16, h: r * 0.05 },
      ],
      {
        radial: 8,
        steps: 2,
        capStart: true,
        capEnd: true,
        side: [Math.cos(a), 0, -Math.sin(a)],
        colour,
        skin: bone,
      },
    );
  });
}
