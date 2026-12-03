/**
 * The animals (`wildlife.ts`): placed where the art modelled them, wandering about their homes
 * without leaving their enclosures, ducks swimming their ponds, butterflies fluttering round their
 * flowers and a fish now and then jumping out of the duck pond.
 */
import { describe, expect, it } from 'vitest';
import type { BakedAnimal } from '../../src/explore/bakedPeople';
import type { Placement } from '../../src/explore/placements';
import { randomFrom } from '../../src/explore/swimming';
import { placeWaters, waterAt, type ModelWater } from '../../src/explore/waters';
import { JUMP, placeCreatures, stepCreatures } from '../../src/explore/wildlife';

function building(frame: string, x: number, z: number): Placement {
  return {
    kind: 'building',
    frame,
    x,
    y: 0,
    z,
    yaw: 0,
    pivot: [10, 10],
    scale: 1,
    sy: 1,
    tile: 3,
  } as unknown as Placement;
}

function animal(
  species: BakedAnimal['species'],
  x: number,
  z: number,
  ridden = false,
): BakedAnimal {
  return { species, x, y: 0, z, yaw: 0, length: 1, ridden, coat: null } as BakedAnimal;
}

const pond: ModelWater = {
  material: 'water',
  tris: Float32Array.from([0, 0, 8, 0, 8, 8, 0, 0, 8, 8, 0, 8]),
  y: 0.2,
};

describe('placing the animals', () => {
  it('places each where it was modelled, leaving the racehorses to race', () => {
    const creatures = placeCreatures(
      [building('buildings/cityfarm_l1_3x3_a', 100, 100)],
      () => ({
        animals: [animal('sheep', 12, 12), animal('horse', 15, 15, true), animal('pony', 5, 5)],
        butterflies: [{ x: 10, y: 1, z: 10, colour: 'orange' }],
      }),
      [],
      1,
    );
    expect(creatures.map((c) => c.species).sort()).toEqual(['butterfly', 'pony', 'sheep']);
    const sheep = creatures.find((c) => c.species === 'sheep')!;
    expect(sheep.x).toBeCloseTo(102);
    expect(sheep.z).toBeCloseTo(102);
  });

  it('floats the ducks on their pond, and stocks the duck pond with fish', () => {
    const p = building('buildings/duckpond_l1_2x2_a', 0, 0);
    const waters = placeWaters([p], () => [pond]);
    const creatures = placeCreatures(
      [p],
      () => ({ animals: [animal('duck', 4, 4)], butterflies: [] }),
      waters,
      2,
    );
    const duck = creatures.find((c) => c.species === 'duck')!;
    expect(duck.motion).toBe('swim');
    expect(duck.y).toBeCloseTo(0.2);
    expect(creatures.filter((c) => c.species === 'fish').length).toBeGreaterThan(0);
  });
});

describe('living', () => {
  it('wanders round its home, never through a fence', () => {
    const creatures = placeCreatures(
      [building('buildings/zoo_l1_5x5_a', 0, 0)],
      () => ({ animals: [animal('giraffe', 10, 10), animal('sheep', 10, 10)], butterflies: [] }),
      [],
      3,
    );
    // A fence round the home, 8 metres out.
    const inside = (x: number, z: number) => Math.hypot(x, z) < 8;
    const rand = randomFrom(4);
    let moved = 0;
    for (let t = 0; t < 240; t += 0.1) {
      const before = creatures.map((c) => [c.x, c.z]);
      stepCreatures(creatures, 0.1, rand, (x, z) => inside(x, z), t);
      creatures.forEach((c, k) => {
        moved += Math.hypot(c.x - before[k]![0]!, c.z - before[k]![1]!);
        expect(inside(c.x, c.z)).toBe(true);
      });
    }
    expect(moved).toBeGreaterThan(15);
  });

  it('swims the ducks about their pond, keeping to the water', () => {
    const p = building('buildings/arboretum_l1_3x3_a', 0, 0);
    const waters = placeWaters([p], () => [pond]);
    const creatures = placeCreatures(
      [p],
      () => ({ animals: [animal('duck', 4, 4)], butterflies: [] }),
      waters,
      5,
    );
    const duck = creatures[0]!;
    const rand = randomFrom(6);
    let moved = 0;
    for (let t = 0; t < 120; t += 0.1) {
      const [x, z] = [duck.x, duck.z];
      stepCreatures(creatures, 0.1, rand, () => true, t);
      moved += Math.hypot(duck.x - x, duck.z - z);
      if (duck.motion === 'swim') expect(waterAt(waters, duck.x, duck.z, 0.2)).not.toBeNull();
    }
    expect(moved).toBeGreaterThan(3);
  });

  it('flutters a butterfly round its flower, up off the ground', () => {
    const creatures = placeCreatures(
      [building('buildings/butterflyhouse_l1_2x2_a', 0, 0)],
      () => ({ animals: [], butterflies: [{ x: 10, y: 0.5, z: 10, colour: 'blue' }] }),
      [],
      7,
    );
    const b = creatures[0]!;
    const seen = new Set<string>();
    for (let t = 0; t < 30; t += 0.1) {
      stepCreatures(creatures, 0.1, randomFrom(1), () => true, t);
      expect(b.y).toBeGreaterThan(0.5);
      expect(Math.hypot(b.x - b.home.x, b.z - b.home.z)).toBeLessThan(b.range * 1.6);
      seen.add(`${Math.round(b.x)},${Math.round(b.z)}`);
    }
    expect(seen.size).toBeGreaterThan(3);
  });

  it('jumps a fish out of the duck pond now and then, arcing back in', () => {
    const p = building('buildings/duckpond_l1_2x2_a', 0, 0);
    const waters = placeWaters([p], () => [pond]);
    const fish = placeCreatures([p], () => ({ animals: [], butterflies: [] }), waters, 8).filter(
      (c) => c.species === 'fish',
    );
    let jumps = 0;
    let highest = -Infinity;
    for (let t = 0; t < 60; t += 1 / 30) {
      const was = fish.map((f) => f.jump !== null);
      stepCreatures(fish, 1 / 30, randomFrom(Math.floor(t * 30)), () => true, t);
      fish.forEach((f, k) => {
        if (f.jump && !was[k]) jumps += 1;
        if (f.jump) highest = Math.max(highest, f.y);
      });
    }
    expect(jumps).toBeGreaterThan(2);
    expect(highest).toBeGreaterThan(0.2 + JUMP.height * 0.8);
  });
});
