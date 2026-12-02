/** Pedestrians' 3D bodies: one skinned, indexed mesh each, colours baked, posed like the Explorer. */
import { readFileSync } from 'node:fs';
import {
  BoxGeometry,
  BufferAttribute,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { Vector3 } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { resolveLook, type ExplorerLook } from '../../src/explore/look';
import { parseManifest } from '../../src/explore/manifest';
import { colourScale, ExplorerFigure, jointOf } from '../../src/explore/scene/figure';
import {
  prepareModel,
  type ModelLibrary,
  type PreparedModel,
} from '../../src/explore/scene/models';
import {
  BONES,
  createPedestrianMaterials,
  PedestrianBody,
} from '../../src/explore/scene/pedestrians';

const art = parseManifest(
  JSON.parse(readFileSync('public/explore/manifest.json', 'utf8')) as unknown,
).explorer;

/** A small indexed box with the baked attributes `models.ts` gives, all of surface class `cls`. */
function box(cls: number, colour = 0.5): BufferGeometry {
  const g = new BoxGeometry(0.02, 0.02, 0.02);
  const n = g.attributes['position']!.count;
  g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).fill(colour), 3));
  const s = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) s.set([0.6, 0, 0, cls], i * 4);
  g.setAttribute('surface', new BufferAttribute(s, 4));
  return g;
}

const SEGMENTS = [
  'pelvis',
  'torso',
  'head',
  'upperarm_l',
  'forearm_l',
  'hand_l',
  'upperarm_r',
  'forearm_r',
  'hand_r',
  'hand_grip_r',
  'hand_hold_r',
  'thigh_l',
  'shin_l',
  'foot_l',
  'thigh_r',
  'shin_r',
  'foot_r',
];

/** Every Explorer file as a model of small boxes: skin on the Figure, cloth on garments. */
const library = {
  get(file: string): PreparedModel {
    const figure = file.includes('/figure_');
    const hair = file.includes('/hair-');
    const held = file.includes('/held-');
    const names = figure
      ? [...SEGMENTS, 'face-eyes-round']
      : hair
        ? ['hair', 'hair_hat']
        : held
          ? []
          : ['torso', 'pelvis', 'foot_l', 'foot_r', 'head'];
    const cls = figure ? 22 : hair ? 25 : 20;
    return {
      url: file,
      body: { solid: box(cls), clear: null, textured: [] },
      nodes: new Map(
        names.map((n) => [
          n,
          { part: { solid: box(cls), clear: null, textured: [] }, origin: new Vector3(0, 1, 0) },
        ]),
      ),
      min: new Vector3(),
      max: new Vector3(),
      triangles: 12,
    };
  },
} as unknown as ModelLibrary;

const LOOK: ExplorerLook = {
  figure: art.figures[2]!.id,
  skin: '#7a4a30',
  hair: '#c0c0c0',
  eyeColour: null,
  hairStyle: null,
  face: {},
  held: null,
  slots: {
    top: { style: 'tshirt', colour: '#d33b2c', trim: '#f2f2ee' },
    bottom: { style: 'jeans', colour: '#3d4f6b', trim: '#d2a645' },
    shoes: { style: 'trainers', colour: '#f2f2ee', trim: '#d33b2c' },
    headwear: { style: null, colour: '#d33b2c', trim: '#f2f2ee' },
    neckwear: { style: null, colour: '#c9963d', trim: '#f3f1ea' },
    bag: { style: null, colour: '#8e5a3c', trim: '#2a2c30' },
    wrist: { style: null, colour: '#2a2c30', trim: '#c9963d' },
    gloves: { style: null, colour: '#2a2c30', trim: '#b8432f' },
  },
};

describe('pedestrian bodies', () => {
  const materials = createPedestrianMaterials();

  it('are one skinned, indexed mesh with a bone per vertex, in the shared material', () => {
    const look = resolveLook(LOOK, art);
    const a = PedestrianBody.create(art, look, library, materials)!;
    const b = PedestrianBody.create(art, look, library, materials)!;
    expect(a.meshes).toHaveLength(1);
    const mesh = a.meshes[0]!;
    expect(mesh.isSkinnedMesh).toBe(true);
    expect(mesh.material).toBe(materials.solid);
    expect(b.meshes[0]!.material).toBe(materials.solid);
    const g = mesh.geometry;
    expect(g.index).not.toBeNull();
    // A box is 24 vertices indexed (36 as a triangle list).
    expect(g.attributes['position']!.count % 24).toBe(0);
    const bones = new Set(Array.from(g.attributes['skinIndex']!.array as Uint8Array));
    expect(bones.has(BONES.indexOf('neck'))).toBe(true);
    expect(bones.has(BONES.indexOf('ankle_l'))).toBe(true);
    expect(g.attributes['skinWeight']!.normalized).toBe(true);
    expect(mesh.skeleton.bones.map((x) => x.name)).toEqual(BONES);
    // A fixed bound: culling never recomputes skinned bounds.
    expect(mesh.boundingSphere!.radius).toBeGreaterThan(1);
    a.dispose();
    b.dispose();
  });

  it('bake the look: clothes in their colours, skin and hair recoloured', () => {
    const look = resolveLook(LOOK, art);
    const body = PedestrianBody.create(art, look, library, materials)!;
    const g = body.meshes[0]!.geometry;
    const col = g.attributes['color']!;
    const sur = g.attributes['surface']!;
    const figure = art.figures[2]!;
    const red = new Color('#d33b2c').convertSRGBToLinear();
    const skin = colourScale(figure.skinTone, '#7a4a30');
    const hair = colourScale(figure.hairColour, '#c0c0c0');
    const seen = new Set<number>();
    for (let i = 0; i < col.count; i++) {
      const cls = sur.getW(i);
      seen.add(cls);
      const expected = cls === 22 ? skin : cls === 25 ? hair : null;
      if (expected) expect(col.getX(i)).toBeCloseTo(0.5 * expected.r, 5);
    }
    expect([...seen].sort()).toEqual([20, 22, 25]);
    // The top's torso piece is red.
    const reds = Array.from({ length: col.count }, (_, i) => i).filter(
      (i) => sur.getW(i) === 20 && Math.abs(col.getX(i) - 0.5 * red.r) < 1e-5,
    );
    expect(reds.length).toBeGreaterThan(0);
    body.dispose();
  });

  it('walk exactly as the Explorer does', () => {
    const look = resolveLook(LOOK, art);
    const body = PedestrianBody.create(art, look, library, materials, 0)!;
    const explorer = new ExplorerFigure();
    explorer.dress(art, look, library);
    for (let k = 0; k < 20; k++) {
      body.animate(0.07, 1.4);
      explorer.animate(0.07, 1.4);
    }
    const joint = (name: string): Object3D | undefined =>
      explorer.root.getObjectByName(`joint-${name}`);
    for (const name of ['hip_l', 'knee_r', 'shoulder_l', 'elbow_r', 'spine']) {
      expect(body.bone(name)!.rotation.x).toBeCloseTo(joint(name)!.rotation.x, 6);
    }
    expect(Math.abs(body.bone('hip_l')!.rotation.x)).toBeGreaterThan(0.05);
    expect(body.bone('pelvis')!.position.y).toBeCloseTo(joint('pelvis')!.position.y, 6);
    body.dispose();
    explorer.dispose();
  });

  it('carry a held item in the right hand, hung from the wrist', () => {
    const look = resolveLook({ ...LOOK, held: 'coffee' }, art);
    const body = PedestrianBody.create(art, look, library, materials)!;
    const skin = body.meshes[0]!.geometry.attributes['skinIndex']!.array as Uint8Array;
    expect(Array.from(skin).includes(BONES.indexOf('wrist_r'))).toBe(true);
    body.dispose();
  });

  it('none without the Figure art', () => {
    const empty = { get: () => undefined } as unknown as ModelLibrary;
    expect(PedestrianBody.create(art, resolveLook(LOOK, art), empty, materials)).toBeNull();
  });

  it('every body part turns about a bone', () => {
    for (const s of SEGMENTS) expect(BONES).toContain(jointOf(s));
  });
});

describe('indexed models', () => {
  function gltf(): GLTF {
    const scene = new Group();
    const m = new MeshStandardMaterial({ color: 0xffffff });
    m.name = 'skin';
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), m);
    mesh.name = 'torso';
    scene.add(mesh);
    return { scene } as unknown as GLTF;
  }

  it('keep each vertex once when asked (the Explorer pieces), a triangle list otherwise', () => {
    const keep = (n: string): boolean => n === 'torso';
    const indexed = prepareModel(gltf(), 'a', keep, true).nodes.get('torso')!.part.solid!;
    const plain = prepareModel(gltf(), 'b', keep).nodes.get('torso')!.part.solid!;
    expect(indexed.index!.count).toBe(36);
    expect(indexed.attributes['position']!.count).toBe(24);
    expect(plain.index).toBeNull();
    expect(plain.attributes['position']!.count).toBe(36);
  });
});
