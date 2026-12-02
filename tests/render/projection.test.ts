import { describe, expect, it } from 'vitest';
import {
  HEIGHT_STEP,
  project,
  rectsIntersect,
  TILE_H,
  TILE_W,
  tileBlockBounds,
  tileCenter,
  unproject,
  unprojectAt,
  type PickTerrain,
} from '../../src/render/projection';

function terrain(
  width: number,
  height: number,
  elevation: (x: number, y: number) => number,
): PickTerrain {
  let max = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) max = Math.max(max, elevation(x, y));
  return { width, height, elevationAt: elevation, maxElevation: max };
}

describe('project', () => {
  it('implements the 2:1 isometric formula', () => {
    expect(project(0, 0)).toEqual({ sx: 0, sy: 0 });
    expect(project(1, 0)).toEqual({ sx: TILE_W / 2, sy: TILE_H / 2 });
    expect(project(0, 1)).toEqual({ sx: -TILE_W / 2, sy: TILE_H / 2 });
    expect(project(2, 3, 1)).toEqual({ sx: -TILE_W / 2, sy: (5 * TILE_H) / 2 - HEIGHT_STEP });
  });

  it('has an exact inverse for a known elevation', () => {
    for (const [x, y, z] of [
      [3.25, 7.5, 0],
      [0.1, 0.9, 2],
      [12, 4, 5],
    ] as const) {
      const p = project(x, y, z);
      const back = unprojectAt(p.sx, p.sy, z);
      expect(back.x).toBeCloseTo(x, 9);
      expect(back.y).toBeCloseTo(y, 9);
    }
  });
});

describe('unproject (picking)', () => {
  it('round-trips every tile of a flat test map', () => {
    const map = terrain(64, 64, () => 0);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const c = tileCenter(x, y);
        expect(unproject(c.sx, c.sy, map)).toEqual({ x, y });
      }
    }
  });

  it('round-trips every tile of a test map with elevated tiles', () => {
    // A hill and a terrace: neighbouring tiles differ by at most one step, so every tile top is visible.
    const elevation = (x: number, y: number): number =>
      Math.max(0, 4 - Math.max(Math.abs(x - 12), Math.abs(y - 12))) + (x > 20 && y < 8 ? 1 : 0);
    const map = terrain(32, 32, elevation);
    expect(map.maxElevation).toBeGreaterThan(3);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const c = tileCenter(x, y, elevation(x, y));
        expect(unproject(c.sx, c.sy, map), `tile ${x},${y}`).toEqual({ x, y });
      }
    }
  });

  it('round-trips points near (not only at) the tile centre', () => {
    const map = terrain(16, 16, () => 0);
    for (const [fx, fy] of [
      [0.05, 0.05],
      [0.95, 0.05],
      [0.05, 0.95],
      [0.95, 0.95],
    ] as const) {
      const p = project(5 + fx, 9 + fy);
      expect(unproject(p.sx, p.sy, map)).toEqual({ x: 5, y: 9 });
    }
  });

  it('picks the raised tile that is drawn over the flat one behind it', () => {
    const map = terrain(8, 8, (x, y) => (x === 4 && y === 4 ? 4 : 0));
    // The raised tile's centre lies over the ground position of a tile behind it.
    const c = tileCenter(4, 4, 4);
    expect(unproject(c.sx, c.sy, map)).toEqual({ x: 4, y: 4 });
    const flatBehind = unprojectAt(c.sx, c.sy, 0);
    expect(Math.floor(flatBehind.x) + Math.floor(flatBehind.y)).toBeLessThan(8);
  });

  it('returns null off the map', () => {
    const map = terrain(8, 8, () => 0);
    expect(unproject(-1000, -1000, map)).toBeNull();
    const c = tileCenter(8, 3);
    expect(unproject(c.sx, c.sy, map)).toBeNull();
  });
});

describe('screen rectangles', () => {
  it('bounds a block of tiles and tests intersections', () => {
    const b = tileBlockBounds(0, 0, 2, 2);
    expect(b).toEqual({ x: -TILE_W, y: 0, width: 2 * TILE_W, height: 2 * TILE_H });
    expect(rectsIntersect(b, { x: 0, y: 0, width: 1, height: 1 })).toBe(true);
    expect(rectsIntersect(b, { x: 500, y: 0, width: 1, height: 1 })).toBe(false);
  });
});
