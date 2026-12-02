import { describe, expect, it } from 'vitest';
import {
  DEPTH_SCENE,
  DEPTH_SCENE_BUILDINGS,
  DEPTH_SCENE_SIZE,
} from '../../src/render/debug/depthScene';
import {
  compareDepth,
  DepthSortedList,
  firstColumn,
  footprintKey,
  footprintSlices,
  ObjectLayer,
  type DepthKey,
  type Footprint,
} from '../../src/render/depth';
import { incorrectOverlaps, sumsInColumn } from './depthCheck';

const footprints = DEPTH_SCENE_BUILDINGS.map((b) => b.footprint);

describe('depth-sorting test scene', () => {
  it('fits on the scene map without overlapping footprints', () => {
    const used = new Set<string>();
    for (const fp of footprints) {
      for (let y = fp.y; y < fp.y + fp.h; y++) {
        for (let x = fp.x; x < fp.x + fp.w; x++) {
          expect(x).toBeLessThan(DEPTH_SCENE_SIZE);
          expect(y).toBeLessThan(DEPTH_SCENE_SIZE);
          expect(used.has(`${x},${y}`), `${x},${y}`).toBe(false);
          used.add(`${x},${y}`);
        }
      }
    }
    expect(DEPTH_SCENE.length).toBeGreaterThanOrEqual(3);
    expect(new Set(footprints.map((f) => f.w))).toEqual(new Set([1, 2, 3]));
  });

  it('has no incorrect overlaps with sliced buildings', () => {
    const pieces = footprints.flatMap((fp, building) =>
      footprintSlices(fp).map((s) => ({ building, column: s.column, key: s.key })),
    );
    expect(incorrectOverlaps(pieces, footprints)).toEqual([]);
  });

  it('is genuinely tricky: one whole-building key per building would overlap incorrectly', () => {
    const pieces = footprints.flatMap((fp, building) =>
      Array.from({ length: fp.w + fp.h }, (_, i) => ({
        building,
        column: firstColumn(fp) + i,
        key: footprintKey(fp),
      })),
    );
    expect(incorrectOverlaps(pieces, footprints).length).toBeGreaterThan(0);
  });
});

describe('footprintSlices', () => {
  it('splits an n x n building into 2n half-columns keyed by the front-most tile in each', () => {
    const fp: Footprint = { x: 2, y: 3, w: 3, h: 3, z: 0, layer: ObjectLayer.Building };
    const slices = footprintSlices(fp);
    expect(slices).toHaveLength(6);
    expect(slices.map((s) => s.column)).toEqual([-4, -3, -2, -1, 0, 1]);
    for (const s of slices) expect(s.key.depth).toBe(Math.max(...sumsInColumn(fp, s.column)));
    // The middle slices hold the front corner tile (4, 5).
    expect(Math.max(...slices.map((s) => s.key.depth))).toBe(9);
  });

  it('gives a 1x1 the same key in both of its half-columns', () => {
    const slices = footprintSlices({ x: 5, y: 1, w: 1, h: 1, z: 0, layer: ObjectLayer.Building });
    expect(slices.map((s) => s.key.depth)).toEqual([6, 6]);
  });
});

describe('DepthSortedList', () => {
  it('keeps items sorted by x + y, then elevation, then layer, without re-sorting', () => {
    const list = new DepthSortedList<string>();
    const key = (depth: number, elevation = 0, layer = 0, column = 0): DepthKey => ({
      depth,
      elevation,
      layer,
      column,
    });
    expect(list.insert(key(5), 'c')).toBe(0);
    expect(list.insert(key(1), 'a')).toBe(0);
    expect(list.insert(key(5, 0, 1), 'd')).toBe(2);
    expect(list.insert(key(5, 1), 'e')).toBe(3);
    expect(list.insert(key(3), 'b')).toBe(1);
    expect(list.values()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(list.remove('c')).toBe(2);
    expect(list.remove('zzz')).toBe(-1);
    expect(list.values()).toEqual(['a', 'b', 'd', 'e']);
    expect(compareDepth(key(1), key(1))).toBe(0);
  });
});
