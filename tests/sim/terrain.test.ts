import { describe, expect, it } from 'vitest';
import { ELEVATION, MAP_SIZES, type MapSize } from '../../src/sim/balance';
import { generateWorld, renderAscii, valueNoise } from '../../src/sim/systems/terrain';
import { hashWorld, Terrain } from '../../src/sim/world';

function share(world: ReturnType<typeof generateWorld>, terrain: number): number {
  return world.terrain.filter((t) => t === terrain).length / world.terrain.length;
}

describe('seeded terrain generator', () => {
  it('always produces the same map for the same seed (snapshot)', () => {
    expect(renderAscii(generateWorld(1234, 64))).toMatchSnapshot();
    expect(MAP_SIZES.map((size) => hashWorld(generateWorld(1234, size)))).toMatchSnapshot();
  });

  it('is repeatable within a run', () => {
    expect(hashWorld(generateWorld(55, 128))).toBe(hashWorld(generateWorld(55, 128)));
  });

  it('produces visibly different water and tree layouts for different seeds', () => {
    const a = generateWorld(1, 128);
    const b = generateWorld(2, 128);
    let waterDiff = 0;
    let treeDiff = 0;
    for (let i = 0; i < a.terrain.length; i++) {
      if ((a.terrain[i] === Terrain.Water) !== (b.terrain[i] === Terrain.Water)) waterDiff++;
      if ((a.terrain[i] === Terrain.Trees) !== (b.terrain[i] === Terrain.Trees)) treeDiff++;
    }
    expect(waterDiff / a.terrain.length).toBeGreaterThan(0.05);
    expect(treeDiff / a.terrain.length).toBeGreaterThan(0.05);
  });

  it.each(MAP_SIZES)('generates a %i map with grass, water and trees', (size: MapSize) => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const world = generateWorld(seed, size);
      expect(world.width).toBe(size);
      expect(world.height).toBe(size);
      expect(share(world, Terrain.Grass)).toBeGreaterThan(0.4);
      expect(share(world, Terrain.Water)).toBeLessThan(0.45);
      expect(share(world, Terrain.Trees)).toBeGreaterThan(0.01);
    }
  });

  it('usually has some water', () => {
    const seedsWithWater = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(
      (seed) => share(generateWorld(seed, 128), Terrain.Water) > 0.01,
    );
    expect(seedsWithWater.length).toBeGreaterThanOrEqual(7);
  });

  it('has stepped hills in the Elevation layer, with water and the shore at water level', () => {
    const world = generateWorld(9, 128);
    expect(world.elevation).toBeInstanceOf(Int16Array);
    expect(world.elevation.length).toBe(128 * 128);
    const levels = new Set(world.elevation);
    expect(levels.size).toBeGreaterThan(1);
    expect(Math.max(...levels)).toBeLessThanOrEqual(ELEVATION.maxSteps);
    for (let i = 0; i < world.terrain.length; i++)
      if (world.terrain[i] === Terrain.Water) expect(world.elevation[i]).toBe(0);
  });

  it('never puts neighbouring tiles more than one step apart, so every hill can be climbed', () => {
    for (const seed of [1, 9, 20261126]) {
      const world = generateWorld(seed, 64);
      for (let y = 0; y < 64; y++)
        for (let x = 0; x < 64; x++) {
          const z = world.elevation[y * 64 + x]!;
          if (x < 63) expect(Math.abs(z - world.elevation[y * 64 + x + 1]!)).toBeLessThanOrEqual(1);
          if (y < 63)
            expect(Math.abs(z - world.elevation[(y + 1) * 64 + x]!)).toBeLessThanOrEqual(1);
        }
    }
  });

  it('starts with no roads', () => {
    expect(generateWorld(9, 64).road.every((r) => r === 0)).toBe(true);
  });

  it('rejects unsupported sizes', () => {
    expect(() => generateWorld(1, 100 as MapSize)).toThrow(RangeError);
  });

  it('value noise stays in [0, 255] and is smooth between neighbours', () => {
    const noise = valueNoise(64, 64, 16, 3);
    let maxStep = 0;
    for (let y = 0; y < 64; y++) {
      for (let x = 1; x < 64; x++) {
        maxStep = Math.max(maxStep, Math.abs(noise[y * 64 + x]! - noise[y * 64 + x - 1]!));
      }
    }
    expect(Math.min(...noise)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...noise)).toBeLessThanOrEqual(255);
    expect(maxStep).toBeLessThan(40);
  });
});
