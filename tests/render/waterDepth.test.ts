import { describe, expect, it } from 'vitest';
import { WATER_DEPTH_TILES, waterDistances, waterTintTexels } from '../../src/render/waterDepth';

/** A map from rows of '~' (water) and '.' (land). */
function map(rows: string[]) {
  const width = rows[0]!.length;
  const height = rows.length;
  const isWater = (x: number, y: number) => rows[y]![x] === '~';
  return { width, height, isWater };
}

describe('water depth', () => {
  it('measures each water tile from the nearest land, diagonals counting as one', () => {
    const { width, height, isWater } = map(['.~~~', '~~~~', '~~~~']);
    const d = waterDistances(width, height, isWater);
    expect(Array.from(d)).toEqual([0, 1, 2, 3, 1, 1, 2, 3, 2, 2, 2, 3]);
  });

  it('stops deepening at the cap, and a map of water is all deep', () => {
    const { width, height, isWater } = map(['~~~~~~~~~~']);
    expect(Array.from(waterDistances(width, height, isWater))).toEqual(
      new Array(10).fill(WATER_DEPTH_TILES),
    );
  });

  it('puts the shallows on the waterline and leaves land away from water clear', () => {
    const { width, height, isWater } = map(['..~~~~~~']);
    const texels = waterTintTexels(width, height, isWater);
    const alpha = (x: number) => texels[x * 4 + 3]!;
    expect(alpha(0)).toBe(0);
    // Land on the waterline is the strongest shallows, so the blend peaks at the shore.
    expect(alpha(1)).toBeGreaterThan(alpha(2));
    // Offshore the deep tint grows again, darker (less red) than the shallows.
    expect(alpha(7)).toBeGreaterThan(alpha(3));
    expect(texels[7 * 4]! / alpha(7)).toBeLessThan(texels[2 * 4]! / alpha(2));
  });
});
