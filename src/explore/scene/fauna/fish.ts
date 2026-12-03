/**
 * Fish: a pond fish (a silvery roach or a bronze-olive carp), koi (kohaku, sanke, showa, ogon) and
 * reef fish (clownfish, blue tang, yellow tang, angelfish). A fish is a lofted body, laterally
 * flattened, on a five-bone spine, with membrane fins painted with rays, glassy eyes and, on a
 * koi, barbels. Its origin is the centre of its body, facing +z.
 *
 * Swimming sends a wave down the spine whose beat is driven by distance (a fish moves about seven
 * tenths of its length per tail beat), growing towards the tail; idling, it hangs in the water
 * sculling with its pectoral fins. 'jump' is a leaping pose: the body arched and the tail beating
 * hard; the caller moves the fish along its arc.
 */
import { BufferGeometry, type Color, Float32BufferAttribute, type Material, Vector3 } from 'three';
import { PartSet, type Built } from './build';
import { blob, chainWeights, finishPart, loft, type SkinAlong, type Station } from './loft';
import {
  catchlightMaterial,
  eyeMaterial,
  fishMaterial,
  membraneMaterial,
  mix,
  srgb,
} from './materials';
import { approach, clamp, type Animator, type Motion, TAU } from './motion';
import { BoneList, type RigInstance } from './rig';
import { makeRng } from './rng';
import {
  finMap,
  koiMap,
  scaleMask,
  tropicalMap,
  type KoiPattern,
  type TropicalKind,
} from './textures';

export type FishKind = 'roach' | 'carp' | KoiPattern | TropicalKind;

interface Shape {
  /** Body length (m). */
  length: number;
  /** Sections from nose (z = +0.5) to tail (z = -0.5), unit length: [z, half-width, up, down]. */
  body: ReadonlyArray<readonly [number, number, number, number]>;
  /** Fin outlines in the side plane (z, y), unit length. */
  dorsal: ReadonlyArray<readonly [number, number]>;
  anal: ReadonlyArray<readonly [number, number]>;
  caudal: ReadonlyArray<readonly [number, number]>;
  pectoral: number;
  eye: readonly [number, number, number];
}

const FUSIFORM: Shape['body'] = [
  [0.5, 0.004, 0.004, 0.004],
  [0.47, 0.04, 0.05, 0.045],
  [0.4, 0.075, 0.095, 0.08],
  [0.28, 0.095, 0.13, 0.11],
  [0.08, 0.09, 0.125, 0.105],
  [-0.12, 0.068, 0.095, 0.08],
  [-0.28, 0.04, 0.055, 0.045],
  [-0.37, 0.022, 0.032, 0.028],
  [-0.42, 0.012, 0.03, 0.026],
];

const FORKED: Shape['caudal'] = [
  [-0.39, 0.02],
  [-0.5, 0.15],
  [-0.6, 0.2],
  [-0.53, 0.06],
  [-0.5, 0.0],
  [-0.53, -0.06],
  [-0.6, -0.19],
  [-0.5, -0.14],
  [-0.39, -0.02],
];

function shapeOf(kind: FishKind): Shape {
  switch (kind) {
    case 'clownfish':
      return {
        length: 0.1,
        body: [
          [0.5, 0.01, 0.01, 0.01],
          [0.45, 0.07, 0.1, 0.09],
          [0.3, 0.12, 0.18, 0.15],
          [0.05, 0.12, 0.18, 0.15],
          [-0.2, 0.08, 0.12, 0.1],
          [-0.33, 0.04, 0.07, 0.06],
          [-0.38, 0.02, 0.06, 0.05],
        ],
        dorsal: [
          [0.25, 0.15],
          [0.15, 0.26],
          [0.0, 0.27],
          [-0.15, 0.25],
          [-0.3, 0.16],
          [-0.32, 0.06],
        ],
        anal: [
          [-0.05, -0.12],
          [-0.15, -0.22],
          [-0.28, -0.2],
          [-0.32, -0.06],
        ],
        caudal: [
          [-0.36, 0.04],
          [-0.48, 0.14],
          [-0.56, 0.12],
          [-0.58, 0],
          [-0.56, -0.12],
          [-0.48, -0.14],
          [-0.36, -0.04],
        ],
        pectoral: 0.16,
        eye: [0.36, 0.05, 0.045],
      };
    case 'bluetang':
    case 'yellowtang':
    case 'angelfish': {
      const tall = kind === 'angelfish' ? 1.25 : kind === 'yellowtang' ? 1.15 : 1;
      return {
        length: kind === 'bluetang' ? 0.22 : 0.18,
        body: [
          [0.5, 0.008, 0.01, 0.01],
          [0.44, 0.04, 0.12 * tall, 0.1 * tall],
          [0.3, 0.07, 0.25 * tall, 0.22 * tall],
          [0.05, 0.075, 0.3 * tall, 0.27 * tall],
          [-0.2, 0.05, 0.2 * tall, 0.18 * tall],
          [-0.33, 0.025, 0.07, 0.065],
          [-0.38, 0.015, 0.05, 0.045],
        ],
        dorsal: [
          [0.25, 0.22 * tall],
          [0.05, 0.36 * tall * (kind === 'angelfish' ? 1.5 : 1)],
          [kind === 'angelfish' ? -0.35 : -0.2, kind === 'angelfish' ? 0.6 : 0.3 * tall],
          [-0.33, 0.07],
        ],
        anal: [
          [0.05, -0.27 * tall],
          [-0.1, -0.33 * tall * (kind === 'angelfish' ? 1.5 : 1)],
          [kind === 'angelfish' ? -0.35 : -0.25, kind === 'angelfish' ? -0.55 : -0.25 * tall],
          [-0.33, -0.065],
        ],
        caudal:
          kind === 'angelfish'
            ? [
                [-0.36, 0.04],
                [-0.5, 0.16],
                [-0.62, 0.22],
                [-0.56, 0],
                [-0.62, -0.22],
                [-0.5, -0.16],
                [-0.36, -0.04],
              ]
            : [
                [-0.36, 0.04],
                [-0.5, 0.15],
                [-0.56, 0.16],
                [-0.53, 0],
                [-0.56, -0.16],
                [-0.5, -0.15],
                [-0.36, -0.04],
              ],
        pectoral: 0.12,
        eye: [0.33, 0.09, 0.05],
      };
    }
    default: {
      const koi = kind !== 'roach' && kind !== 'carp';
      return {
        length: koi ? 0.5 : kind === 'carp' ? 0.34 : 0.26,
        body: koi
          ? FUSIFORM.map(([z, w, h, hb]) => [z, w * 1.15, h * 1.0, hb * 0.95] as const)
          : kind === 'carp'
            ? FUSIFORM.map(([z, w, h, hb]) => [z, w * 1.05, h * 1.1, hb] as const)
            : FUSIFORM,
        dorsal: [
          [0.12, 0.12],
          [0.06, 0.22],
          [-0.02, 0.2],
          [koi ? -0.2 : -0.1, 0.12],
          [koi ? -0.22 : -0.12, 0.09],
        ],
        anal: [
          [-0.15, -0.09],
          [-0.2, -0.16],
          [-0.26, -0.13],
          [-0.29, -0.05],
        ],
        caudal: FORKED,
        pectoral: 0.11,
        eye: [0.38, 0.035, 0.065],
      };
    }
  }
}

const SPINE = ['spine0', 'spine1', 'spine2', 'spine3', 'spine4'];

/** A flat fin in the side plane, as two faces (so lighting works on both). */
function finSheet(
  outline: ReadonlyArray<readonly [number, number]>,
  base: readonly [number, number],
  L: number,
  colour: Color,
  skin: (p: Vector3) => Map<number, number>,
  frame?: { origin: Vector3; u: Vector3; v: Vector3 },
): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // Fan from the base point; u runs from the base outwards, v along the outline.
  const n = outline.length;
  const map = (z: number, y: number): Vector3 =>
    frame
      ? frame.origin
          .clone()
          .addScaledVector(frame.u, z * L)
          .addScaledVector(frame.v, y * L)
      : new Vector3(0, y * L, z * L);
  const c = map(base[0], base[1]);
  pos.push(c.x, c.y, c.z);
  uv.push(0, 0.5);
  outline.forEach(([z, y], i) => {
    const p = map(z, y);
    pos.push(p.x, p.y, p.z);
    uv.push(1, i / Math.max(1, n - 1));
  });
  for (let i = 1; i < n; i++) idx.push(0, i, i + 1, 0, i + 1, i);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return finishPart(g, colour, (p) => skin(p));
}

interface FishColours {
  body: Color;
  belly: Color;
  fin: string;
  finEdge: string;
  iridescence: number;
  metalness: number;
}

function coloursOf(kind: FishKind): FishColours {
  switch (kind) {
    case 'roach':
      return {
        body: srgb(0x8c9592),
        belly: srgb(0xd9dcd6),
        fin: '#c4492e',
        finEdge: '#e07050',
        iridescence: 0.6,
        metalness: 0.45,
      };
    case 'carp':
      return {
        body: srgb(0x6b5f36),
        belly: srgb(0xc8b378),
        fin: '#5a4a2a',
        finEdge: '#8a7040',
        iridescence: 0.35,
        metalness: 0.3,
      };
    case 'clownfish':
      return {
        body: srgb(0xffffff),
        belly: srgb(0xffffff),
        fin: '#f07020',
        finEdge: '#151515',
        iridescence: 0.1,
        metalness: 0,
      };
    case 'bluetang':
      return {
        body: srgb(0xffffff),
        belly: srgb(0xffffff),
        fin: '#1f4fd0',
        finEdge: '#0c0f24',
        iridescence: 0.25,
        metalness: 0,
      };
    case 'yellowtang':
      return {
        body: srgb(0xffffff),
        belly: srgb(0xffffff),
        fin: '#ffd41a',
        finEdge: '#ffe870',
        iridescence: 0.15,
        metalness: 0,
      };
    case 'angelfish':
      return {
        body: srgb(0xffffff),
        belly: srgb(0xffffff),
        fin: '#d8d8cc',
        finEdge: '#1a1a1a',
        iridescence: 0.4,
        metalness: 0.1,
      };
    default:
      return {
        body: srgb(0xffffff),
        belly: srgb(0xffffff),
        fin: kind === 'ogon' ? '#f0c060' : '#f3eee4',
        finEdge: kind === 'ogon' ? '#ffe0a0' : '#ffffff',
        iridescence: 0.3,
        metalness: kind === 'ogon' ? 0.55 : 0.05,
      };
  }
}

export function buildFish(kind: FishKind, seed: number): Built {
  const s = shapeOf(kind);
  const L = s.length;
  const col = coloursOf(kind);
  const bones = new BoneList();
  const zs = [0.32, 0.12, -0.08, -0.25, -0.4];
  SPINE.forEach((name, i) => bones.add(name, i === 0 ? null : SPINE[i - 1]!, [0, 0, zs[i]! * L]));
  bones.add('finL', 'spine0', [0.07 * L, -0.04 * L, 0.27 * L]);
  bones.add('finR', 'spine0', [-0.07 * L, -0.04 * L, 0.27 * L]);
  const at = [0, 0.22, 0.42, 0.62, 0.86];
  const spineIdx = SPINE.map((n) => bones.of(n));
  const skinAlong: SkinAlong = { bones: spineIdx, at, blend: 0.12 };
  // Skin by position along the body (z), for fins.
  const zToT = (z: number): number => clamp((0.5 - z / L) / 0.92, 0, 1);
  const skinZ = (p: Vector3): Map<number, number> => chainWeights(skinAlong, zToT(p.z));

  const map =
    kind === 'roach' || kind === 'carp'
      ? null
      : kind === 'clownfish' || kind === 'bluetang' || kind === 'yellowtang' || kind === 'angelfish'
        ? tropicalMap(kind)
        : koiMap(kind, seed);
  const scales = kind === 'roach' || kind === 'carp' ? scaleMask() : null;
  const bodyMat: Material = fishMaterial(map ?? scales, col.iridescence, col.metalness);
  const fins = finMap(col.fin, col.finEdge);
  const finMat = membraneMaterial(fins, 1, 0.5);
  const eyeMat = eyeMaterial();
  const glint = catchlightMaterial();
  const set = new PartSet();

  const stations: Station[] = s.body.map(([z, w, h, hb]) => ({
    p: [0, 0, z * L],
    w: w * L,
    h: h * L,
    hb: hb * L,
  }));
  // Reversed so the loft runs nose → tail with along = 0 at the nose (matching the uv maps).
  const body = loft(stations, {
    radial: 16,
    steps: 3,
    capStart: true,
    capEnd: true,
    // Facing +z the loft runs backwards, so the side is -x for the section's up to be +y.
    side: [-1, 0, 0],
    colour: (_a, r) => {
      // Dark back, pale belly (around: 0 = top, 0.5 = belly).
      const belly = Math.cos(r * TAU) * -0.5 + 0.5;
      return mix(col.body, col.belly, belly);
    },
    skin: skinAlong,
    uvScale: map ? [1, 1] : [3, 2],
  });
  set.add(bodyMat, body);
  set.add(finMat, finSheet(s.dorsal, [s.dorsal[0]![0], 0.05], L, srgb(0xffffff), skinZ));
  set.add(finMat, finSheet(s.anal, [s.anal[0]![0], -0.05], L, srgb(0xffffff), skinZ));
  set.add(
    finMat,
    finSheet(s.caudal, [-0.38, 0], L, srgb(0xffffff), () => new Map([[spineIdx[4]!, 1]])),
  );
  for (const side of [1, -1]) {
    const origin = new Vector3(side * 0.07 * L, -0.04 * L, 0.27 * L);
    const u = new Vector3(side * 0.5, -0.25, -1).normalize();
    const v = new Vector3(side * 0.6, 1, 0).normalize();
    const pl = s.pectoral;
    set.add(
      finMat,
      finSheet(
        [
          [0, 0.02],
          [pl * 0.6, 0.05],
          [pl, 0.02],
          [pl * 0.9, -0.03],
          [pl * 0.4, -0.04],
          [0, -0.02],
        ],
        [0, 0],
        L,
        srgb(0xffffff),
        () => new Map([[bones.of(side > 0 ? 'finL' : 'finR'), 1]]),
        { origin, u, v },
      ),
    );
    const [ez, ey, ex] = s.eye;
    const r = L * 0.035;
    set.add(
      eyeMat,
      blob([side * ex * L, ey * L, ez * L], [r, r, r * 0.7], srgb(0x101010), spineIdx[0]!, 10, [
        side,
        0,
        0,
      ]),
    );
    set.add(
      glint,
      blob(
        [side * (ex * L + r * 0.6), ey * L + r * 0.4, ez * L + r * 0.3],
        [r * 0.25, r * 0.25, r * 0.1],
        srgb(0xffffff),
        spineIdx[0]!,
        6,
        [side, 0, 0],
      ),
    );
    if (kind === 'kohaku' || kind === 'sanke' || kind === 'showa' || kind === 'ogon') {
      // Barbels at the corners of the mouth.
      set.add(
        bodyMat,
        loft(
          [
            { p: [side * 0.025 * L, -0.02 * L, 0.47 * L], w: 0.006 * L, h: 0.006 * L },
            { p: [side * 0.05 * L, -0.04 * L, 0.48 * L], w: 0.004 * L, h: 0.004 * L },
            { p: [side * 0.07 * L, -0.05 * L, 0.46 * L], w: 0.001 * L, h: 0.001 * L },
          ],
          { radial: 5, steps: 2, colour: col.belly, skin: spineIdx[0]! },
        ),
      );
    }
  }
  set.noShadow(glint);
  set.noShadow(finMat);
  const blueprint = set.blueprint(bones);
  const owned: Array<{ dispose(): void }> = [...set.materials];
  for (const t of [map, scales, fins]) if (t) owned.push(t);
  return { blueprint, owned, animate: (rig, sd) => new FishAnimator(rig, L, sd) };
}

class FishAnimator implements Animator {
  private readonly rig: RigInstance;
  private readonly length: number;
  private phase: number;
  private swim = 0;
  private jump = 0;
  private readonly seed: number;

  constructor(rig: RigInstance, length: number, seed: number) {
    this.rig = rig;
    this.length = length;
    this.seed = seed;
    this.phase = makeRng(seed)();
  }

  update(dt: number, motion: Motion, speed: number, time: number): void {
    const moving = motion === 'swim' || motion === 'walk' || motion === 'run';
    this.swim = approach(this.swim, moving ? 1 : 0, 3, dt);
    this.jump = approach(this.jump, motion === 'jump' ? 1 : 0, 8, dt);
    // Tail beats per metre travelled, with a slow beat when hanging still.
    const beat = Math.max(0, speed) / (0.7 * this.length);
    const idleBeat = 0.6 + 0.2 * Math.sin(time * 0.3 + this.seed);
    this.phase += dt * (moving ? Math.max(beat, 1.2) : idleBeat) + dt * this.jump * 6;
    const amp =
      0.06 + 0.22 * this.swim * clamp(speed / (this.length * 3), 0.4, 1.4) + this.jump * 0.3;
    SPINE.forEach((name, i) => {
      const b = this.rig.bones.get(name)!;
      const k = i / (SPINE.length - 1);
      const a = amp * (0.15 + k * k * 0.85) * (i === 0 ? 0.4 : 1);
      b.rotation.y = a * Math.sin(TAU * this.phase - i * 0.9);
      // Leaping: the body arches, head and tail down.
      b.rotation.x = this.jump * (i === 0 ? -0.25 : 0.12);
    });
    // Idle hover: a gentle bob and pitch.
    const spine0 = this.rig.bones.get('spine0')!;
    spine0.position.y =
      (1 - this.swim) * (1 - this.jump) * Math.sin(time * 1.1 + this.seed) * this.length * 0.02;
    for (const [n, side] of [
      ['finL', 1],
      ['finR', -1],
    ] as const) {
      const f = this.rig.bones.get(n)!;
      const scull = Math.sin(time * 5 + (side > 0 ? 0 : Math.PI)) * 0.45 * (1 - this.swim * 0.7);
      f.rotation.y = side * (scull - this.swim * 0.5);
    }
  }
}
