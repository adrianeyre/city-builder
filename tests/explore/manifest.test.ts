/** The Explorer's part of the GLB manifest: hair styles, accessories and their extras. */
import { describe, expect, it } from 'vitest';
import { OPTIONAL_FEATURES, parseManifest } from '../../src/explore/manifest';

describe('the Explorer manifest', () => {
  it('reads hair styles, accessory slots, covers and hides, skipping bad entries', () => {
    const art = parseManifest({
      explorer: {
        figures: [{ id: 'a', build: 'slim', file: 'a.glb', hairStyle: 'bob' }],
        hair: [{ id: 'bob', name: 'Bob', files: { a: 'h.glb', b: 7 } }, { name: 'no id' }],
        slots: {
          top: [
            {
              id: 'dress',
              files: { slim: 'd.glb' },
              tints: ['tint_a'],
              covers: ['bottom', 3],
              hides: { slim: ['pelvis', 'torso'], fat: 'nope' },
            },
          ],
          headwear: [
            { id: 'hijab', files: {}, hair: 'none' },
            { id: 'cap', files: {} },
          ],
          bag: [{ id: 'backpack', files: { slim: 'b.glb' } }, { files: {} }],
        },
        face: { details: [{ id: 'freckles', name: 'Freckles' }], earrings: [{ id: 'hoops' }] },
        optionalFace: ['glasses', 'earrings', 'nonsense'],
      },
    }).explorer;
    expect(art.figures[0]!.hairStyle).toBe('bob');
    expect(art.hair).toEqual([{ id: 'bob', name: 'Bob', files: { a: 'h.glb' } }]);
    const dress = art.slots.top[0]!;
    expect(dress.covers).toEqual(['bottom']);
    expect(dress.hides).toEqual({ slim: ['pelvis', 'torso'] });
    expect(art.slots.headwear.map((h) => h.hair)).toEqual(['none', 'hat']);
    expect(art.slots.bag.map((b) => b.id)).toEqual(['backpack']);
    expect(art.slots.gloves).toEqual([]);
    expect(art.face.details).toEqual([{ id: 'freckles', name: 'Freckles' }]);
    expect(art.face.earrings).toEqual([{ id: 'hoops', name: 'hoops' }]);
    expect([...art.optionalFace].sort()).toEqual(['earrings', 'glasses']);
  });

  it('older art has no hair list, accessories or optional face list', () => {
    const art = parseManifest({
      explorer: { figures: [{ id: 'a', build: 'slim', file: 'a.glb' }] },
    }).explorer;
    expect(art.hair).toEqual([]);
    expect(art.figures[0]!.hairStyle).toBeNull();
    expect(art.slots.neckwear).toEqual([]);
    expect(art.optionalFace).toBe(OPTIONAL_FEATURES);
  });
});
