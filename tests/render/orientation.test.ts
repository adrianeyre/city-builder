import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { roadMask } from '../../src/render/autotile';
import { footprintSlices, ObjectLayer, type Footprint } from '../../src/render/depth';
import { incorrectOverlaps, type Piece } from './depthCheck';
import { ROTATIONS, turned, ViewTransform, type Rotation } from '../../src/render/orientation';
import { NEIGHBOURS } from '../../src/sim/world';

const W = 7;
const H = 4;
const views = ROTATIONS.map((r) => new ViewTransform(r, W, H));

describe('turning the map', () => {
  it('goes all the way round in four quarter turns, either way', () => {
    expect(turned(0, 1)).toBe(1);
    expect(turned(3, 1)).toBe(0);
    expect(turned(0, -1)).toBe(3);
    expect(turned(2, 4)).toBe(2);
    expect(turned(1, -6)).toBe(3);
  });

  it('swaps the map size on a quarter turn', () => {
    expect(views.map((v) => [v.width, v.height])).toEqual([
      [W, H],
      [H, W],
      [W, H],
      [H, W],
    ]);
  });

  it('turns clockwise on screen: down-right (x + 1) becomes down-left (view y + 1)', () => {
    const v = views[1]!;
    const a = v.point(2, 2);
    const b = v.point(3, 2);
    expect([b.x - a.x, b.y - a.y]).toEqual([0, 1]);
  });

  it('maps every tile onto exactly one view tile, and back', () => {
    for (const v of views) {
      const seen = new Set<string>();
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const c = v.cell(x, y);
          expect(c.x >= 0 && c.y >= 0 && c.x < v.width && c.y < v.height).toBe(true);
          seen.add(`${c.x},${c.y}`);
          expect(v.logicalCell(c.x, c.y)).toEqual({ x, y });
          expect(v.logicalIndex(c.x, c.y)).toBe(y * W + x);
          expect(v.viewIndex(y * W + x)).toBe(c.y * v.width + c.x);
        }
      }
      expect(seen.size).toBe(W * H);
    }
  });

  it('puts a tile where its square lands: the view cell holds the tile centre', () => {
    for (const v of views) {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const p = v.point(x + 0.5, y + 0.5);
          expect({ x: Math.floor(p.x), y: Math.floor(p.y) }).toEqual(v.cell(x, y));
        }
      }
    }
  });

  it('inverts points', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ROTATIONS),
        fc.double({ min: 0, max: W, noNaN: true }),
        fc.double({ min: 0, max: H, noNaN: true }),
        (r, x, y) => {
          const v = new ViewTransform(r, W, H);
          const p = v.point(x, y);
          const back = v.logicalPoint(p.x, p.y);
          expect(back.x).toBeCloseTo(x, 9);
          expect(back.y).toBeCloseTo(y, 9);
        },
      ),
    );
  });

  it('rotates neighbour masks and directions with the tiles', () => {
    for (const v of views) {
      NEIGHBOURS.forEach((n, bit) => {
        // The neighbour in direction `bit` lands in view direction `direction(bit)`.
        const c = v.cell(3, 2);
        const m = v.cell(3 + n.x, 2 + n.y);
        const d = v.direction(bit as 0 | 1 | 2 | 3);
        expect([m.x - c.x, m.y - c.y]).toEqual([NEIGHBOURS[d]!.x, NEIGHBOURS[d]!.y]);
        expect(v.mask(1 << bit)).toBe(1 << d);
      });
    }
  });

  it('gives the variant a road would have if it were built in the view', () => {
    const roads = new Set(['3,1', '4,2', '2,2']);
    for (const v of views) {
      const logical = roadMask({ roadAt: (x, y) => roads.has(`${x},${y}`) }, 3, 2);
      const inView = roadMask(
        {
          roadAt: (vx, vy) => {
            const { x, y } = v.logicalCell(vx, vy);
            return roads.has(`${x},${y}`);
          },
        },
        v.cell(3, 2).x,
        v.cell(3, 2).y,
      );
      expect(v.mask(logical)).toBe(inView);
    }
  });

  it('swaps axes on quarter turns and knows when a step along one points back', () => {
    expect(views.map((v) => v.axis('x'))).toEqual(['x', 'y', 'x', 'y']);
    expect(views.map((v) => v.reverses('x'))).toEqual([false, false, true, true]);
    expect(views.map((v) => v.reverses('y'))).toEqual([false, true, true, false]);
  });

  it('turns footprints into view rectangles', () => {
    expect(views[0]!.rect(1, 1, 3, 2)).toEqual({ x: 1, y: 1, w: 3, h: 2 });
    for (const v of views) {
      const r = v.rect(1, 1, 3, 2);
      const tiles = new Set<string>();
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 3; dx++) {
          const c = v.cell(1 + dx, 1 + dy);
          tiles.add(`${c.x},${c.y}`);
        }
      const inRect = new Set<string>();
      for (let y = r.y; y < r.y + r.h; y++)
        for (let x = r.x; x < r.x + r.w; x++) inRect.add(`${x},${y}`);
      expect(inRect).toEqual(tiles);
    }
  });

  it('places a Building with the cursor at its back corner on screen', () => {
    for (const v of views) {
      const origin = v.placementOrigin({ x: 3, y: 1 }, 3, 2);
      const r = v.rect(origin.x, origin.y, 3, 2);
      expect({ x: r.x, y: r.y }).toEqual(v.cell(3, 1));
    }
  });

  it('names the frames rendered from each side', () => {
    expect(views.map((v) => v.frame('buildings/house_l1_2x2_a'))).toEqual([
      'buildings/house_l1_2x2_a',
      'buildings/house_l1_2x2_a_r1',
      'buildings/house_l1_2x2_a_r2',
      'buildings/house_l1_2x2_a_r3',
    ]);
  });

  it('keeps every rotation consistent with turning one quarter at a time', () => {
    for (const r of [1, 2, 3] as Rotation[]) {
      const v = new ViewTransform(r, W, H);
      const prev = new ViewTransform((r - 1) as Rotation, W, H);
      const step = new ViewTransform(1, prev.width, prev.height);
      const p = prev.point(2.25, 1.5);
      expect(step.point(p.x, p.y)).toEqual(v.point(2.25, 1.5));
    }
  });

  it('depth-sorts turned Buildings without a wrong overlap in any view', () => {
    // A tight cluster of Lots of mixed sizes, as a city would have them.
    const lots = [
      [0, 0, 2, 2],
      [2, 0, 3, 3],
      [5, 0, 1, 1],
      [0, 2, 1, 2],
      [1, 2, 1, 1],
      [5, 1, 2, 3],
      [1, 3, 4, 1],
      [0, 4, 6, 3],
    ] as const;
    for (const r of ROTATIONS) {
      const v = new ViewTransform(r, 8, 8);
      const footprints: Footprint[] = lots.map(([x, y, w, h]) => ({
        ...v.rect(x, y, w, h),
        z: 0,
        layer: ObjectLayer.Building,
      }));
      const pieces: Piece[] = footprints.flatMap((fp, building) =>
        footprintSlices(fp).map((s) => ({ building, column: s.column, key: s.key })),
      );
      expect(incorrectOverlaps(pieces, footprints), `view ${r}`).toEqual([]);
    }
  });
});
