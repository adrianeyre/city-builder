/**
 * The Explore fauna: every species and variant builds, is about the size it claims, stands on the
 * ground, animates every motion without producing NaNs, stays within its triangle budget, shares
 * and frees its geometry, and falls back to plain colours where there is no canvas (as here, in
 * node, where `document` is undefined).
 */
import { Box3, type Mesh, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  createAnimal,
  riddenVariant,
  SPECIES_INFO,
  VARIANTS,
  type Motion,
  type Species,
} from '../../src/explore/scene/fauna';
import { cacheSize } from '../../src/explore/scene/fauna/rig';

const SPECIES = Object.keys(SPECIES_INFO) as Species[];
const ALL_MOTIONS: Motion[] = ['idle', 'walk', 'run', 'swim', 'fly', 'graze', 'jump'];
/** Animals whose origin is the body centre rather than the ground. */
const CENTRED = new Set<Species>(['koi', 'fish', 'tropical', 'butterfly']);

/** Triangle budgets: big animals (with tack), small birds, fish and insects. */
function budget(species: Species): number {
  if (CENTRED.has(species)) return 2500;
  if (species === 'duck' || species === 'hen' || species === 'penguin') return 10000;
  return 18000;
}

function triangles(root: Object3D): number {
  let n = 0;
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return n;
}

function bounds(root: Object3D): Box3 {
  root.updateMatrixWorld(true);
  return new Box3().setFromObject(root, true);
}

function finite(root: Object3D): boolean {
  let ok = true;
  root.traverse((o) => {
    o.updateMatrixWorld(true);
    for (const x of o.matrixWorld.elements) if (!Number.isFinite(x)) ok = false;
  });
  return ok;
}

describe('fauna', () => {
  it('has no canvas in node, so textures fall back to plain colours', () => {
    expect(typeof document).toBe('undefined');
    const a = createAnimal('dog', 3, 'dalmatian');
    let maps = 0;
    a.root.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) if ((mat as { map?: unknown }).map) maps++;
    });
    expect(maps).toBe(0);
    a.dispose();
  });

  for (const species of SPECIES) {
    describe(species, () => {
      for (const variant of VARIANTS[species]) {
        it(`${variant}: builds to size, on the ground and within budget`, () => {
          const a = createAnimal(species, 11, variant);
          expect(a.species).toBe(species);
          if (variant !== 'police') expect(a.variant).toBe(variant);
          // The measured size is near the species' typical size (fish and butterflies vary too
          // much by kind, and a butterfly at rest has its wings flat).
          const info = SPECIES_INFO[species];
          if (!CENTRED.has(species)) {
            expect(a.length / info.length).toBeGreaterThan(0.75);
            expect(a.length / info.length).toBeLessThan(1.3);
            expect(a.height / info.height).toBeGreaterThan(0.75);
            expect(a.height / info.height).toBeLessThan(1.3);
          }
          a.update(0.016, 'idle', 0, 0);
          const box = bounds(a.root);
          const size = box.getSize(new Vector3());
          // Idle barely changes the rest pose (but closes a butterfly's wings).
          if (species !== 'butterfly') {
            expect(size.y).toBeGreaterThan(a.height * 0.8);
            expect(size.y).toBeLessThan(a.height * 1.2);
          }
          expect(size.z).toBeGreaterThan(a.length * 0.8);
          expect(size.z).toBeLessThan(a.length * 1.2);
          if (!CENTRED.has(species)) {
            // Feet on the ground: nothing sinks into it, and something touches it.
            expect(box.min.y).toBeGreaterThan(-0.05 * a.height - 0.01);
            expect(box.min.y).toBeLessThan(0.03 * a.height + 0.01);
          } else {
            expect(Math.abs(box.min.y + box.max.y) / 2).toBeLessThan(
              Math.max(a.height, a.length) * 0.5,
            );
          }
          expect(triangles(a.root)).toBeLessThanOrEqual(budget(species));
          let shadows = 0;
          a.root.traverse((o) => {
            if ((o as Mesh).isMesh && o.castShadow) shadows++;
          });
          expect(shadows).toBeGreaterThan(0);
          a.dispose();
        });
      }

      it('animates every motion without NaNs', () => {
        const a = createAnimal(species, 5);
        const info = SPECIES_INFO[species];
        let time = 0;
        for (const motion of [...info.motions, ...ALL_MOTIONS]) {
          const speed = motion === 'run' ? info.run : motion === 'idle' ? 0 : info.walk;
          for (let i = 0; i < 90; i++) {
            time += 1 / 30;
            a.update(1 / 30, motion, speed, time);
          }
          expect(finite(a.root)).toBe(true);
        }
        // A long idle exercises the occasional behaviours (sitting, dabbling, scratching).
        for (let i = 0; i < 900; i++) {
          time += 1 / 30;
          a.update(1 / 30, info.motions.includes('swim') ? 'swim' : 'idle', 0, time);
        }
        expect(finite(a.root)).toBe(true);
        // Bad input is tolerated.
        a.update(Number.NaN, 'walk', Number.NaN, time);
        a.update(-1, 'walk', -5, time);
        a.update(5, 'run', 100, time);
        expect(finite(a.root)).toBe(true);
        a.dispose();
      });
    });
  }

  it('is deterministic for a seed', () => {
    const a = createAnimal('horse', 42);
    const b = createAnimal('horse', 42);
    expect(a.variant).toBe(b.variant);
    expect(a.length).toBe(b.length);
    for (let i = 0; i < 30; i++) {
      a.update(1 / 30, 'walk', 1.6, i / 30);
      b.update(1 / 30, 'walk', 1.6, i / 30);
    }
    expect(bounds(a.root).equals(bounds(b.root))).toBe(true);
    a.dispose();
    b.dispose();
  });

  it('varies size by no more than 8%', () => {
    for (let seed = 0; seed < 40; seed++) {
      const a = createAnimal('sheep', seed);
      expect(a.length / SPECIES_INFO.sheep.length).toBeGreaterThanOrEqual(0.92 - 1e-9);
      expect(a.length / SPECIES_INFO.sheep.length).toBeLessThanOrEqual(1.08 + 1e-9);
      a.dispose();
    }
  });

  it('understands horse tack in the variant', () => {
    const a = createAnimal('horse', 1, 'grey saddled');
    const b = createAnimal('horse', 2, 'police');
    expect(a.variant).toBe('grey-saddled');
    expect(b.variant.endsWith('-police')).toBe(true);
    const plain = createAnimal('horse', 1, 'grey');
    expect(triangles(a.root)).toBeGreaterThan(triangles(plain.root));
    plain.dispose();
    a.dispose();
    b.dispose();
  });

  it('floats swimmers down to their waterline', () => {
    const duck = createAnimal('duck', 1, 'drake');
    duck.update(0.016, 'idle', 0, 0);
    const dry = bounds(duck.root).min.y;
    for (let i = 0; i < 120; i++) duck.update(1 / 30, 'swim', 0.3, i / 30);
    expect(bounds(duck.root).min.y).toBeLessThan(dry - 0.08);
    duck.dispose();
  });

  it('shares geometry between animals and frees it with the last one', () => {
    const before = cacheSize();
    const a = createAnimal('cow', 1, 'holstein');
    const b = createAnimal('cow', 2, 'holstein');
    expect(cacheSize()).toBe(before + 1);
    let ga: unknown;
    let gb: unknown;
    a.root.traverse((o) => {
      if ((o as Mesh).isMesh && !ga) ga = (o as Mesh).geometry;
    });
    b.root.traverse((o) => {
      if ((o as Mesh).isMesh && !gb) gb = (o as Mesh).geometry;
    });
    expect(ga).toBe(gb);
    a.dispose();
    expect(cacheSize()).toBe(before + 1);
    b.dispose();
    b.dispose();
    expect(cacheSize()).toBe(before);
    expect(b.root.parent).toBeNull();
  });
});

describe('a horse saddled to ride', () => {
  it('keeps its own coat, saddled and bridled, whatever it was', () => {
    expect(riddenVariant('horse', 'grey', 1)).toBe('grey-tacked');
    expect(riddenVariant('pony', 'bay', 1)).toBe('bay-tacked');
    // Already in a race or police saddle: kept.
    expect(riddenVariant('horse', 'black-saddled', 1)).toBe('black-saddled');
    expect(riddenVariant('horse', 'police', 4)).toMatch(/police$/);
    // A horse whose coat its seed picks gets the same coat saddled.
    for (let seed = 0; seed < 12; seed++) {
      const own = createAnimal('horse', seed);
      const ridden = riddenVariant('horse', undefined, seed);
      if (!/saddled|police/.test(own.variant)) expect(ridden).toBe(`${own.variant}-tacked`);
      own.dispose();
    }
    // Not a horse: as it was.
    expect(riddenVariant('cow', 'hereford', 1)).toBe('hereford');
  });

  for (const species of ['horse', 'pony'] as const) {
    it(`${species}: builds saddled, the same size, within budget`, () => {
      const plain = createAnimal(species, 3, 'chestnut');
      const tacked = createAnimal(species, 3, 'chestnut-tacked');
      expect(tacked.variant).toBe('chestnut-tacked');
      expect(tacked.height).toBeCloseTo(plain.height, 1);
      expect(triangles(tacked.root)).toBeGreaterThan(triangles(plain.root));
      expect(triangles(tacked.root)).toBeLessThan(budget(species));
      for (let i = 0; i < 30; i++) tacked.update(1 / 30, 'run', 8, i / 30);
      expect(finite(tacked.root)).toBe(true);
      plain.dispose();
      tacked.dispose();
    });
  }
});
