/** The Explorer's 3D body: face choices, recolouring and held items (#109, #110). */
import { BoxGeometry, Color, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { resolveLook, DEFAULT_LOOK } from '../../src/explore/look';
import { parseManifest } from '../../src/explore/manifest';
import { tintsOf } from '../../src/explore/scene/cityMaterial';
import { colourScale, ExplorerFigure, jointOf, pieceNodes } from '../../src/explore/scene/figure';
import type { ModelLibrary, PreparedModel } from '../../src/explore/scene/models';

function model(url: string, names: readonly string[]): PreparedModel {
  const part = { solid: new BoxGeometry(0.01, 0.01, 0.01), clear: null, textured: [] };
  return {
    url,
    body: part,
    nodes: new Map(names.map((n) => [n, { part, origin: new Vector3() }])),
    min: new Vector3(),
    max: new Vector3(),
    triangles: 12,
  };
}

const FACE_NODES = [
  'face-eyes-round',
  'face-eyes-almond',
  'face-nose-rounded',
  'face-beard-full',
  'face-glasses-round',
];
const art = parseManifest({
  explorer: {
    builds: {
      average: { joints: {}, grips: { grip: [-0.29, 0.78, 0.05], hold: [-0.25, 0.8, 0.05] } },
    },
    figures: [
      {
        id: 'sam',
        build: 'average',
        file: 'sam.glb',
        skinTone: '#b98159',
        hairColour: '#6a3f24',
        eyeColour: '#5a3622',
        face: { eyes: 'round', nose: 'rounded' },
      },
    ],
    face: {
      eyes: [{ id: 'round' }, { id: 'almond' }],
      nose: [{ id: 'rounded' }],
      beard: [{ id: 'full' }],
      glasses: [{ id: 'round' }],
    },
    held: [{ id: 'cup', file: 'cup.glb', carry: 'forward', grip: 'hold' }],
    carry: { forward: { shoulder: 12, elbow: 74 } },
  },
}).explorer;

const library = {
  get: (file: string) =>
    ({
      'sam.glb': model('sam', [
        'head',
        'torso',
        'hand_r',
        'hand_grip_r',
        'hand_hold_r',
        'hair',
        'hair_hat',
        ...FACE_NODES,
      ]),
      'cup.glb': model('cup', []),
    })[file],
} as unknown as ModelLibrary;

/** Node names shown under each joint (from the meshes' parents). */
function shown(figure: ExplorerFigure): Map<string, number> {
  const out = new Map<string, number>();
  figure.root.traverse((o: Object3D) => {
    if ((o as Mesh).isMesh && o.parent) out.set(o.parent.name, (out.get(o.parent.name) ?? 0) + 1);
  });
  return out;
}

describe('the Explorer figure', () => {
  it('turns a baked colour into a chosen one, channel by channel', () => {
    const scale = colourScale('#808080', '#ff4000');
    const back = new Color('#808080').multiply(scale);
    expect(back.getHexString()).toBe('ff4000');
    // Black never divides by zero.
    expect(Number.isFinite(colourScale('#000000', '#ffffff').r)).toBe(true);
  });

  it('hangs face pieces from the neck and closed hands from the wrist', () => {
    expect(jointOf('face-beard-full')).toBe('neck');
    expect(jointOf('hand_grip_r')).toBe('wrist_r');
    expect(jointOf('held')).toBeUndefined();
  });

  it('shows only the chosen face, recolours skin and hair, and holds an item upright', () => {
    const figure = new ExplorerFigure();
    const look = resolveLook(
      {
        ...DEFAULT_LOOK,
        figure: 'sam',
        skin: '#5b3a27',
        hair: '#e2c68f',
        face: { eyes: 'almond', beard: 'full' },
        held: 'cup',
      },
      art,
    );
    expect(figure.dress(art, look, library)).toBe(true);
    expect(shown(figure).get('joint-neck')).toBe(5); // head, hair, almond eyes, nose, beard
    expect(figure.holding).toBe('cup');
    // The cupped hand replaces the open one: the wrist has the hand and the item's group.
    const wrist = figure.root.getObjectByName('joint-wrist_r')!;
    expect(wrist.children.filter((c) => (c as Mesh).isMesh)).toHaveLength(1);
    const held = wrist.getObjectByName('held')!;
    // Upright in the carry pose: the item undoes the shoulder and elbow turn.
    expect(held.rotation.x).toBeCloseTo(((12 + 74) * Math.PI) / 180, 5);
    const world = new Vector3(0, 1, 0).applyQuaternion(held.getWorldQuaternion(new Quaternion()));
    expect(world.y).toBeGreaterThan(0.99);
    const mats = new Set<unknown>();
    figure.root.traverse((o) => (o as Mesh).isMesh && mats.add((o as Mesh).material));
    const tints = [...mats]
      .map((m) => tintsOf(m as never))
      .find((t) => t && t.skinScale.value.r !== 1)!;
    expect(tints.skinScale.value.r).toBeLessThan(1);
    expect(tints.hairScale.value.r).toBeGreaterThan(1);
    figure.dispose();
  });

  it('lets go of the item and opens the hand when nothing is held', () => {
    const figure = new ExplorerFigure();
    figure.dress(art, resolveLook({ ...DEFAULT_LOOK, figure: 'sam' }, art), library);
    expect(figure.holding).toBeNull();
    expect(figure.root.getObjectByName('held')).toBeUndefined();
    figure.dispose();
  });
});

describe('hair styles, covers, variants and gloves', () => {
  const art2 = parseManifest({
    explorer: {
      builds: { average: { joints: {} } },
      figures: [
        {
          id: 'sam',
          build: 'average',
          file: 'sam2.glb',
          hairStyle: 'crop',
          face: { eyes: 'round' },
        },
      ],
      hair: [
        { id: 'crop', files: { sam: 'hair-crop.glb' } },
        { id: 'afro', files: { sam: 'hair-afro.glb' } },
      ],
      face: { eyes: [{ id: 'round' }], earrings: [{ id: 'hoops' }] },
      optionalFace: ['beard', 'glasses', 'details', 'earrings'],
      slots: {
        top: [
          { id: 'tshirt', files: { average: 'tshirt.glb' } },
          { id: 'dress', files: { average: 'dress.glb' }, covers: ['bottom'] },
          { id: 'shirt', files: { average: 'shirt.glb' }, covers: ['wrist'] },
        ],
        bottom: [{ id: 'jeans', files: { average: 'jeans.glb' } }],
        shoes: [{ id: 'trainers', files: { average: 'trainers.glb' } }],
        headwear: [
          { id: 'cap', files: { average: 'cap.glb' } },
          { id: 'hijab', files: { average: 'hijab.glb' }, hair: 'none', covers: ['earrings'] },
        ],
        bag: [{ id: 'backpack', files: { average: 'backpack.glb' } }],
        wrist: [{ id: 'watch', files: { average: 'watch.glb' } }],
        gloves: [{ id: 'knit', files: { average: 'gloves.glb' } }],
      },
      held: [{ id: 'cup', file: 'cup.glb', carry: 'forward', grip: 'hold' }],
    },
  }).explorer;
  const models: Record<string, PreparedModel> = {
    'sam2.glb': model('sam2', [
      'head',
      'torso',
      'pelvis',
      'hand_r',
      'hand_hold_r',
      'face-eyes-round',
      'face-earrings-hoops',
    ]),
    'hair-crop.glb': model('crop', ['hair', 'hair_hat']),
    'hair-afro.glb': model('afro', ['hair', 'hair_hat']),
    'tshirt.glb': model('tshirt', ['torso']),
    'dress.glb': model('dress', ['torso', 'thigh_l']),
    'shirt.glb': model('shirt', ['torso', 'forearm_l']),
    'jeans.glb': model('jeans', ['pelvis', 'thigh_l']),
    'trainers.glb': model('trainers', ['foot_l']),
    'cap.glb': model('cap', ['head']),
    'hijab.glb': model('hijab', ['head', 'head~tshirt', 'head~dress']),
    'backpack.glb': model('backpack', ['torso~tshirt', 'torso~shirt', 'pelvis']),
    'watch.glb': model('watch', ['forearm_l']),
    'gloves.glb': model('gloves', ['hand_l', 'hand_r', 'hand_grip_r', 'hand_hold_r']),
    'cup.glb': model('cup', []),
  };
  const lib = { get: (file: string) => models[file] } as unknown as ModelLibrary;
  const urls = (figure: ExplorerFigure): string[] => {
    const out: string[] = [];
    figure.root.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && o.parent?.name.startsWith('joint-')) out.push(o.parent.name);
    });
    return out;
  };
  const dress = (
    look: Partial<typeof DEFAULT_LOOK>,
    slots: Partial<Record<string, string | null>> = {},
  ): ExplorerFigure => {
    const figure = new ExplorerFigure();
    const all = { ...DEFAULT_LOOK.slots };
    for (const [k, v] of Object.entries(slots))
      all[k as keyof typeof all] = { ...all[k as keyof typeof all], style: v ?? null };
    figure.dress(
      art2,
      resolveLook({ ...DEFAULT_LOOK, figure: 'sam', ...look, slots: all }, art2),
      lib,
    );
    return figure;
  };

  it('picks the nodes of a piece for the top worn and the hand shown', () => {
    const names = ['torso~tshirt', 'torso~shirt', 'torso', 'pelvis', 'hand_r', 'hand_grip_r'];
    expect([...pieceNodes(names, 'tshirt', 'hand_r')].sort()).toEqual(
      ['hand_r', 'pelvis', 'torso~tshirt'].sort(),
    );
    expect([...pieceNodes(names, 'hoodie', 'hand_grip_r')].sort()).toEqual(
      ['hand_grip_r', 'pelvis', 'torso'].sort(),
    );
    expect(jointOf('torso~tshirt')).toBe('spine');
    expect(jointOf('hand_grip_r')).toBe('wrist_r');
  });

  it("wears the hair style's GLB, cropped under headwear and none under a hijab", () => {
    let f = dress({ hairStyle: 'afro', face: { earrings: 'hoops' } });
    // head, eyes, earrings and the afro's full hair hang from the neck.
    expect(urls(f).filter((n) => n === 'joint-neck')).toHaveLength(4);
    f.dispose();
    f = dress({ hairStyle: 'afro', face: { earrings: 'hoops' } }, { headwear: 'cap' });
    // + the cap, with the cropped hair instead of the full one.
    expect(urls(f).filter((n) => n === 'joint-neck')).toHaveLength(5);
    f.dispose();
    f = dress({ face: { earrings: 'hoops' } }, { headwear: 'hijab' });
    // head, eyes and the hijab's variant for the T-shirt (instead of its plain node): no hair
    // and no earrings.
    expect(urls(f).filter((n) => n === 'joint-neck')).toHaveLength(3);
    f.dispose();
  });

  it('a dress hides the bottom, long sleeves hide the wrist, and bags fit the top', () => {
    let f = dress({}, { top: 'dress', bag: 'backpack' });
    // The dress's thigh piece only: no jeans. The backpack has no dress variant: only its pelvis.
    expect(urls(f).filter((n) => n === 'joint-hip_l')).toHaveLength(1);
    expect(urls(f).filter((n) => n === 'joint-spine')).toHaveLength(2); // torso + dress
    f.dispose();
    f = dress({}, { top: 'shirt', wrist: 'watch', bag: 'backpack' });
    expect(urls(f).filter((n) => n === 'joint-elbow_l')).toHaveLength(1); // the sleeve only
    expect(urls(f).filter((n) => n === 'joint-spine')).toHaveLength(3); // torso, shirt, backpack
    f.dispose();
    f = dress({}, { wrist: 'watch' });
    expect(urls(f).filter((n) => n === 'joint-elbow_l')).toHaveLength(1); // the watch
    f.dispose();
  });

  it('gloves follow the hand shown', () => {
    let f = dress({}, { gloves: 'knit' });
    expect(urls(f).filter((n) => n === 'joint-wrist_r')).toHaveLength(2); // hand + glove
    f.dispose();
    f = dress({ held: 'cup' }, { gloves: 'knit' });
    const wrist = f.root.getObjectByName('joint-wrist_r')!;
    // The cupped hand and its glove (and the item's group).
    expect(wrist.children.filter((c) => (c as Mesh).isMesh)).toHaveLength(2);
    f.dispose();
  });
});
