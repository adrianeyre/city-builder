import { describe, expect, it } from 'vitest';
import { roadFrame, roadMask } from '../../src/render/autotile';
import {
  chunkBounds,
  chunkGrid,
  chunkIndexOfTile,
  CHUNK_SIZE,
  dirtyChunksForTiles,
} from '../../src/render/chunks';
import { resolutionForZoom, variantFor } from '../../src/render/ground';
import { applyCommand } from '../../src/sim/commands';
import { createWorld } from '../../src/sim/world';
import { encodeFullWorld } from '../../src/worker/diff';
import { TileMirror } from '../../src/worker/mirror';

function mirrorWithRoads(draw: (world: ReturnType<typeof createWorld>) => void): TileMirror {
  const world = createWorld(8, 8, 0);
  draw(world);
  const mirror = new TileMirror(8, 8, 0);
  mirror.applyDiff(encodeFullWorld(world));
  return mirror;
}

describe('road auto-tiling', () => {
  it('uses a 4-bit neighbour mask (N=1, E=2, S=4, W=8)', () => {
    const m = mirrorWithRoads((w) => {
      applyCommand(w, { type: 'placeRoad', from: { x: 1, y: 3 }, to: { x: 5, y: 3 } }); // east-west
      applyCommand(w, { type: 'placeRoad', from: { x: 3, y: 1 }, to: { x: 3, y: 5 } }); // north-south
    });
    expect(roadMask(m, 3, 3)).toBe(15); // crossroads
    expect(roadMask(m, 1, 3)).toBe(2); // dead end, road to the east
    expect(roadMask(m, 2, 3)).toBe(2 | 8); // straight east-west
    expect(roadMask(m, 3, 2)).toBe(1 | 4); // straight north-south
    expect(roadMask(m, 3, 1)).toBe(4);
  });

  it('auto-tiles corners and T-junctions', () => {
    const m = mirrorWithRoads((w) => {
      applyCommand(w, { type: 'placeRoad', from: { x: 1, y: 1 }, to: { x: 4, y: 1 } });
      applyCommand(w, { type: 'placeRoad', from: { x: 1, y: 1 }, to: { x: 1, y: 4 } });
      applyCommand(w, { type: 'placeRoad', from: { x: 3, y: 1 }, to: { x: 3, y: 3 } });
    });
    expect(roadMask(m, 1, 1)).toBe(2 | 4); // corner
    expect(roadMask(m, 3, 1)).toBe(2 | 4 | 8); // T-junction
    expect(roadMask(m, 0, 0)).toBe(0);
  });

  it('names one atlas frame per mask', () => {
    const frames = new Set(Array.from({ length: 16 }, (_, m) => roadFrame(m)));
    expect(frames.size).toBe(16);
    expect(roadFrame(5)).toBe('roads/road_l1_1x1_m05');
  });
});

describe('chunks', () => {
  it('splits the map into 16x16-tile chunks', () => {
    const grid = chunkGrid(128, 128);
    expect(grid).toEqual({ columns: 8, rows: 8 });
    expect(chunkIndexOfTile(grid, 17, 33)).toBe(2 * 8 + 1);
    const b = chunkBounds(grid, 0, 128, 128);
    expect(b.width).toBe(CHUNK_SIZE * 128);
    expect(b.height).toBe(CHUNK_SIZE * 64);
  });

  it('marks only the affected chunks dirty, including road neighbours across a chunk edge', () => {
    const grid = chunkGrid(64, 64);
    expect([...dirtyChunksForTiles(grid, 64, 64, [5 * 64 + 5])]).toEqual([0]);
    const edge = 5 * 64 + 15; // x = 15, the east neighbour is in the next chunk
    expect([...dirtyChunksForTiles(grid, 64, 64, [edge])].sort()).toEqual([0, 1]);
  });

  it('picks texture resolution from the zoom bucket and tile variants deterministically', () => {
    expect(resolutionForZoom(0.2)).toBe(0.25);
    expect(resolutionForZoom(0.3)).toBe(0.5);
    expect(resolutionForZoom(0.5)).toBe(0.5);
    expect(resolutionForZoom(0.9)).toBe(1);
    expect(variantFor(3, 4, 3)).toBe(variantFor(3, 4, 3));
  });
});
