/** The Explorer pin's start tile (#107) and the Explorer's saved look (#110). */
import { describe, expect, it } from 'vitest';
import { nearestWalkableTile, walkableTile } from '../../src/explore/pin';
import {
  DEFAULT_LOOK,
  hiddenParts,
  loadLook,
  LOOK_KEY,
  parseLook,
  randomLook,
  resolveLook,
  saveLook,
  withFigure,
} from '../../src/explore/look';
import {
  OPTIONAL_FEATURES,
  type ExplorerManifest,
  type StyleEntry,
} from '../../src/explore/manifest';
import { BuildingKind, tileIndex } from '../../src/sim/world';
import { addLot, addWater } from '../sim/helpers';
import { flat } from './helpers';

describe('nearest walkable tile', () => {
  it('starts on the dropped tile when it can be walked on', () => {
    expect(nearestWalkableTile(flat(8), 3, 4)).toEqual({ x: 3, y: 4 });
  });

  it('moves off a Building to the nearest open tile', () => {
    const world = flat(9);
    addLot(world, 3, 3, 3, BuildingKind.Library);
    expect(walkableTile(world, 4, 4)).toBe(false);
    // The middle of the 3x3 Lot is two tiles from every side; the first in order is above it.
    expect(nearestWalkableTile(world, 4, 4)).toEqual({ x: 4, y: 2 });
    // From a corner of the Lot, the tile just outside it (the upper one of two on a tie).
    expect(nearestWalkableTile(world, 5, 5)).toEqual({ x: 6, y: 5 });
  });

  it('parks and plazas are open to walk on', () => {
    const world = flat(6);
    addLot(world, 2, 2, 1, BuildingKind.SmallPark);
    expect(nearestWalkableTile(world, 2, 2)).toEqual({ x: 2, y: 2 });
  });

  it('moves out of the water to the nearest shore', () => {
    const world = flat(10);
    addWater(world, 0, 0, 9, 6);
    expect(nearestWalkableTile(world, 4, 2)).toEqual({ x: 4, y: 7 });
  });

  it('moves off the top of a Rock face, but not off a gentle step', () => {
    const world = flat(8);
    world.elevation[tileIndex(world, 4, 4)] = 3;
    world.elevation[tileIndex(world, 1, 1)] = 1;
    expect(walkableTile(world, 4, 4)).toBe(false);
    expect(nearestWalkableTile(world, 4, 4)).toEqual({ x: 4, y: 3 });
    expect(nearestWalkableTile(world, 1, 1)).toEqual({ x: 1, y: 1 });
  });

  it('a drop off the map is brought onto its edge first', () => {
    const world = flat(6);
    expect(nearestWalkableTile(world, -3, 2)).toEqual({ x: 0, y: 2 });
    expect(nearestWalkableTile(world, 9, 9)).toEqual({ x: 5, y: 5 });
    addWater(world, 0, 0, 1, 5);
    expect(nearestWalkableTile(world, -3, 2)).toEqual({ x: 2, y: 2 });
  });

  it('there is nowhere on a map that is all water', () => {
    const world = flat(4);
    addWater(world, 0, 0, 3, 3);
    expect(nearestWalkableTile(world, 1, 1)).toBeNull();
  });
});

const OWN_FACE = {
  eyes: 'round',
  brows: 'natural',
  nose: 'rounded',
  mouth: 'smile',
  beard: null,
  glasses: null,
  details: null,
  earrings: null,
} as const;

const style = (id: string, name: string, extra: Partial<StyleEntry> = {}): StyleEntry => ({
  id,
  name,
  files: {},
  tints: ['tint_a'],
  covers: [],
  hair: 'hat',
  hides: {},
  ...extra,
});

const ART: ExplorerManifest = {
  builds: {},
  figures: [
    {
      id: 'figure_a',
      name: 'A',
      build: 'average',
      file: 'a.glb',
      skinTone: '#b98159',
      hairColour: '#6a3f24',
      eyeColour: '#5a3622',
      face: OWN_FACE,
      hairStyle: 'crop',
    },
    {
      id: 'figure_b',
      name: 'B',
      build: 'slim',
      file: 'b.glb',
      skinTone: '#f3d6c2',
      hairColour: '#1d1716',
      eyeColour: '#2b1a12',
      face: { ...OWN_FACE, beard: 'short' },
      hairStyle: 'bun',
    },
  ],
  hair: [
    { id: 'crop', name: 'Crop', files: { figure_a: 'h1.glb', figure_b: 'h2.glb' } },
    { id: 'bun', name: 'Bun', files: { figure_a: 'h3.glb', figure_b: 'h4.glb' } },
    { id: 'afro', name: 'Afro', files: { figure_a: 'h5.glb' } },
  ],
  slots: {
    top: [
      style('tshirt', 'T-shirt'),
      style('dress', 'Dress', { covers: ['bottom'] }),
      style('shirt', 'Shirt', { covers: ['wrist'] }),
    ],
    bottom: [style('jeans', 'Jeans')],
    shoes: [style('trainers', 'Trainers')],
    headwear: [
      style('cap', 'Cap'),
      style('hijab', 'Hijab', { hair: 'none', covers: ['earrings'] }),
    ],
    neckwear: [style('scarf', 'Scarf')],
    bag: [style('backpack', 'Backpack')],
    wrist: [style('watch', 'Watch')],
    gloves: [style('knit', 'Knitted gloves')],
  },
  palette: ['#112233', '#445566'],
  skinTones: ['#f3d6c2', '#8a5a3c'],
  hairColours: ['#17110e', '#c99a5b'],
  eyeColours: ['#3f6fa8'],
  face: {
    eyes: [
      { id: 'round', name: 'Round' },
      { id: 'almond', name: 'Almond' },
    ],
    brows: [{ id: 'natural', name: 'Natural' }],
    nose: [
      { id: 'rounded', name: 'Rounded' },
      { id: 'button', name: 'Button' },
    ],
    mouth: [{ id: 'smile', name: 'Smile' }],
    beard: [{ id: 'short', name: 'Short beard' }],
    glasses: [{ id: 'round', name: 'Round' }],
    details: [{ id: 'freckles', name: 'Freckles' }],
    earrings: [{ id: 'hoops', name: 'Hoops' }],
  },
  optionalFace: OPTIONAL_FEATURES,
  held: [
    { id: 'coffee', name: 'Takeaway coffee', file: 'c.glb', carry: 'forward', grip: 'hold' },
    { id: 'briefcase', name: 'Briefcase', file: 'b.glb', carry: 'down', grip: 'grip' },
  ],
  carry: { down: { shoulder: 0, elbow: 2 }, forward: { shoulder: 12, elbow: 74 } },
};

/** A fake storage, optionally throwing on every access. */
function memory(initial: string | null = null, broken = false) {
  let value = initial;
  return {
    getItem: (key: string) => {
      if (broken) throw new Error('blocked');
      return key === LOOK_KEY ? value : null;
    },
    setItem: (key: string, v: string) => {
      if (broken) throw new Error('blocked');
      if (key === LOOK_KEY) value = v;
    },
    get raw() {
      return value;
    },
  };
}

describe('the Explorer look', () => {
  it('survives a save and a reload', () => {
    const store = memory();
    const look = {
      ...DEFAULT_LOOK,
      figure: 'figure_b',
      slots: {
        ...DEFAULT_LOOK.slots,
        headwear: { style: 'cap', colour: '#112233', trim: '#445566' },
      },
    };
    saveLook(look, store);
    expect(loadLook(store)).toEqual(look);
  });

  it('falls back to the default Explorer when storage is empty, blocked or holds bad data', () => {
    expect(loadLook(memory())).toEqual(DEFAULT_LOOK);
    expect(loadLook(memory(null, true))).toEqual(DEFAULT_LOOK);
    expect(loadLook(null)).toEqual(DEFAULT_LOOK);
    for (const bad of ['not json', '42', 'null', '[]', '{"figure": 7}'])
      expect(loadLook(memory(bad))).toEqual(DEFAULT_LOOK);
    // Saving into blocked storage does nothing and does not throw.
    expect(() => saveLook(DEFAULT_LOOK, memory(null, true))).not.toThrow();
  });

  it('keeps the good parts of a damaged look', () => {
    const look = parseLook(
      JSON.stringify({ figure: 'figure_b', slots: { top: { style: 'tshirt', colour: 'red' } } }),
    );
    expect(look.figure).toBe('figure_b');
    expect(look.slots.top.style).toBe('tshirt');
    expect(look.slots.top.colour).toBe(DEFAULT_LOOK.slots.top.colour);
    expect(look.slots.bottom).toEqual(DEFAULT_LOOK.slots.bottom);
  });

  it('unknown Figures and styles become ones the art has', () => {
    const look = resolveLook(
      parseLook(
        JSON.stringify({
          figure: 'gone',
          slots: { top: { style: 'gone' }, headwear: { style: 'gone' } },
        }),
      ),
      ART,
    );
    expect(look.figure).toBe('figure_a');
    expect(look.slots.top.style).toBe('tshirt');
    expect(look.slots.headwear.style).toBeNull();
  });

  it("colours and face features not chosen are the Figure's own", () => {
    const look = resolveLook({ ...DEFAULT_LOOK, figure: 'figure_b' }, ART);
    expect(look.skin).toBe('#f3d6c2');
    expect(look.hair).toBe('#1d1716');
    expect(look.eyeColour).toBe('#2b1a12');
    expect(look.face).toEqual({ ...OWN_FACE, beard: 'short' });
    expect(look.held).toBeNull();
  });

  it('keeps chosen skin, hair, eyes, face and held item through a save', () => {
    const store = memory();
    const look = {
      ...DEFAULT_LOOK,
      skin: '#8a5a3c',
      hair: '#c99a5b',
      eyeColour: '#3f6fa8',
      face: { eyes: 'almond', beard: null, glasses: 'round' },
      held: 'coffee',
    };
    saveLook(look, store);
    expect(loadLook(store)).toEqual(look);
    const resolved = resolveLook(loadLook(store), ART);
    expect(resolved.face).toEqual({ ...OWN_FACE, eyes: 'almond', glasses: 'round' });
    expect(resolved.held).toBe('coffee');
    expect(resolved.skin).toBe('#8a5a3c');
  });

  it('drops bad colours, unknown features and items, and nones on features that need one', () => {
    const look = resolveLook(
      parseLook(
        JSON.stringify({
          figure: 'figure_b',
          skin: 'pink',
          hair: '#ABCDEF',
          face: { eyes: 'gone', nose: null, beard: null, glasses: 'monocle', mouth: 7 },
          held: 'jetpack',
        }),
      ),
      ART,
    );
    expect(look.skin).toBe('#f3d6c2');
    expect(look.hair).toBe('#abcdef');
    // An unknown eye shape becomes the Figure's own; a nose cannot be none.
    expect(look.face.eyes).toBe('round');
    expect(look.face.nose).toBe('rounded');
    // Facial hair chosen as none stays none even though Figure B has a beard.
    expect(look.face.beard).toBeNull();
    expect(look.face.glasses).toBeNull();
    expect(look.held).toBeNull();
  });

  it('a new Figure brings its own colours and face, keeping the Outfit and held item', () => {
    const before = {
      ...DEFAULT_LOOK,
      skin: '#8a5a3c',
      face: { eyes: 'almond' },
      held: 'briefcase',
      slots: {
        ...DEFAULT_LOOK.slots,
        top: { style: 'tshirt', colour: '#445566', trim: '#112233' },
      },
    };
    const after = resolveLook(withFigure(before, 'figure_b'), ART);
    expect(after.skin).toBe('#f3d6c2');
    expect(after.face.eyes).toBe('round');
    expect(after.face.beard).toBe('short');
    expect(after.held).toBe('briefcase');
    expect(after.slots.top.colour).toBe('#445566');
  });

  it('a random look uses only the art and its palette', () => {
    let n = 0;
    const random = () => (n += 0.37) % 1;
    for (let k = 0; k < 20; k++) {
      const look = randomLook(ART, random);
      expect(ART.figures.map((f) => f.id)).toContain(look.figure);
      for (const slot of ['top', 'bottom', 'shoes'] as const) {
        expect(look.slots[slot].style).not.toBeNull();
        expect(ART.palette).toContain(look.slots[slot].colour);
      }
      expect(ART.skinTones).toContain(look.skin);
      expect(ART.hairColours).toContain(look.hair);
      if (look.held !== null) expect(ART.held.map((h) => h.id)).toContain(look.held);
      const hairs = ART.hair.filter((h) => look.figure in h.files).map((h) => h.id);
      expect(hairs).toContain(look.hairStyle);
      for (const s of ['neckwear', 'bag', 'wrist', 'gloves'] as const)
        if (look.slots[s].style !== null)
          expect(ART.slots[s].map((x) => x.id)).toContain(look.slots[s].style);
      const face = resolveLook(look, ART).face;
      expect(['round', 'almond']).toContain(face.eyes);
    }
  });
});

describe('the Explorer look: hair and accessories', () => {
  it('loads a look stored before hair styles and accessories', () => {
    const old = JSON.stringify({
      figure: 'figure_b',
      skin: null,
      hair: '#c99a5b',
      eyeColour: null,
      face: { eyes: 'almond', beard: null, glasses: 'round' },
      held: 'coffee',
      slots: {
        top: { style: 'tshirt', colour: '#112233', trim: '#445566' },
        bottom: { style: 'jeans', colour: '#112233', trim: '#445566' },
        shoes: { style: 'trainers', colour: '#112233', trim: '#445566' },
        headwear: { style: null, colour: '#112233', trim: '#445566' },
      },
    });
    const look = parseLook(old);
    expect(look.hairStyle).toBeNull();
    expect(look.slots.bag).toEqual(DEFAULT_LOOK.slots.bag);
    const resolved = resolveLook(look, ART);
    // The Figure's own hair, no accessories, and nothing new on the face.
    expect(resolved.hairStyle).toBe('bun');
    for (const s of ['neckwear', 'bag', 'wrist', 'gloves'] as const)
      expect(resolved.slots[s].style).toBeNull();
    expect(resolved.face.details).toBeNull();
    expect(resolved.face.earrings).toBeNull();
    expect(resolved.face.glasses).toBe('round');
  });

  it('keeps a chosen hair style and accessories, and drops unknown ones', () => {
    const store = memory();
    const look = {
      ...DEFAULT_LOOK,
      figure: 'figure_a',
      hairStyle: 'afro',
      face: { details: 'freckles', earrings: 'hoops' },
      slots: {
        ...DEFAULT_LOOK.slots,
        bag: { style: 'backpack', colour: '#112233', trim: '#445566' },
      },
    };
    saveLook(look, store);
    expect(loadLook(store)).toEqual(look);
    const resolved = resolveLook(loadLook(store), ART);
    expect(resolved.hairStyle).toBe('afro');
    expect(resolved.slots.bag.style).toBe('backpack');
    expect(resolved.face).toMatchObject({ details: 'freckles', earrings: 'hoops' });
    // Figure B has no afro: its own bun instead. Unknown accessories become none.
    const other = resolveLook(
      parseLook(
        JSON.stringify({
          figure: 'figure_b',
          hairStyle: 'afro',
          slots: { bag: { style: 'jetpack' }, wrist: { style: 'watch' } },
          face: { details: 'tattoo' },
        }),
      ),
      ART,
    );
    expect(other.hairStyle).toBe('bun');
    expect(other.slots.bag.style).toBeNull();
    expect(other.slots.wrist.style).toBe('watch');
    expect(other.face.details).toBeNull();
    // An unknown hair style becomes the Figure's own.
    expect(resolveLook({ ...DEFAULT_LOOK, hairStyle: 'gone' }, ART).hairStyle).toBe('crop');
  });

  it('a new Figure starts from its own hair style', () => {
    const after = resolveLook(withFigure({ ...DEFAULT_LOOK, hairStyle: 'afro' }, 'figure_b'), ART);
    expect(after.hairStyle).toBe('bun');
  });

  it('works out what the worn styles cover', () => {
    const wear = (top: string, headwear: string | null) =>
      hiddenParts(
        {
          ...DEFAULT_LOOK,
          slots: {
            ...DEFAULT_LOOK.slots,
            top: { ...DEFAULT_LOOK.slots.top, style: top },
            headwear: { ...DEFAULT_LOOK.slots.headwear, style: headwear },
          },
        },
        ART,
      );
    expect([...wear('tshirt', null)]).toEqual([]);
    expect(wear('dress', null).has('bottom')).toBe(true);
    expect(wear('shirt', null).has('wrist')).toBe(true);
    expect(wear('tshirt', 'hijab').has('earrings')).toBe(true);
  });
});

describe('colour names', () => {
  it('names swatches plainly', async () => {
    const { colourName } = await import('../../src/explore/look');
    expect(colourName('#d33b2c')).toBe('red');
    expect(colourName('#2f6fb5')).toBe('blue');
    expect(colourName('#1a2a4a')).toBe('dark blue');
    expect(colourName('#f2f2ee')).toBe('white');
    expect(colourName('#8b9198')).toBe('grey');
    expect(colourName('#111111')).toBe('black');
    expect(colourName('#3e9a52')).toBe('green');
  });
});
