/**
 * Water in Explore (`waters.ts`, `swimming.ts`): which materials are water to swim or wade in, the
 * sheets placed in the city with their Buildings, finding the water under a point, and the
 * swimmers keeping to their pools.
 */
import { describe, expect, it } from 'vitest';
import type { Placement } from '../../src/explore/placements';
import {
  advanceStroke,
  crawlPose,
  placeSwimmers,
  randomFrom,
  stepSwimmers,
  swimBody,
} from '../../src/explore/swimming';
import {
  edgeDistance,
  inTriangles,
  placeWaters,
  pointOn,
  trianglesArea,
  waterAt,
  waterKindOf,
  type ModelWater,
} from '../../src/explore/waters';
import { SWIM_SPEED } from '../../src/explore/walker';

/** A square sheet of water `size` across with its corner at the model's origin, `y` up. */
function square(material: string, size: number, y: number): ModelWater {
  return {
    material,
    tris: Float32Array.from([0, 0, size, 0, size, size, 0, 0, size, size, 0, size]),
    y,
  };
}

function building(frame: string, x: number, z: number, yaw = 0): Placement {
  return {
    kind: 'building',
    frame,
    x,
    y: 0,
    z,
    yaw,
    pivot: [10, 10],
    scale: 1,
    sy: 1,
    tile: 7,
  } as unknown as Placement;
}

describe('water materials', () => {
  it('swims in pools and wades through ponds, lakes and streams', () => {
    expect(waterKindOf('lido', 'custom_vn_lido_water')).toBe('swim');
    expect(waterKindOf('waterpark', 'custom_lp_wp_deep')).toBe('swim');
    expect(waterKindOf('waterpark', 'custom_lp_wp_shallow')).toBe('wade');
    expect(waterKindOf('duckpond', 'water')).toBe('wade');
    expect(waterKindOf('duckpond', 'water_deep')).toBe('wade');
    expect(waterKindOf('japanesegarden', 'custom_lp_koi_water')).toBe('wade');
    expect(waterKindOf('boatinglake', 'custom_lp_lake_deep')).toBe('wade');
  });

  it('is no water to be in when it is a map, a fountain or a treatment tank', () => {
    expect(waterKindOf('arboretum', 'custom_plm_map_water')).toBeNull();
    expect(waterKindOf('fountain', 'custom_lp_fount_water')).toBeNull();
    expect(waterKindOf('treatmentworks', 'custom_wm_filter_water')).toBeNull();
    expect(waterKindOf('hydro', 'custom_pr_white_water')).toBeNull();
    expect(waterKindOf('lido', 'custom_pool_tile')).toBeNull();
  });
});

describe('placed water', () => {
  const sheets = new Map([['buildings/lido_l1_3x3_a', [square('custom_vn_lido_water', 20, 0.3)]]]);
  const waters = placeWaters([building('buildings/lido_l1_3x3_a', 100, 200)], (f) => sheets.get(f));

  it('puts each sheet where its Building stands, at its height', () => {
    expect(waters).toHaveLength(1);
    const w = waters[0]!;
    expect(w.kind).toBe('swim');
    expect(w.family).toBe('lido');
    expect(w.y).toBeCloseTo(0.3);
    expect(w.x0).toBeCloseTo(90);
    expect(w.x1).toBeCloseTo(110);
    expect(w.area).toBeCloseTo(400);
  });

  it('finds the water under a point near its surface, and none beside it or far below', () => {
    expect(waterAt(waters, 100, 200, 0.3)).toBe(waters[0]);
    expect(waterAt(waters, 115, 200, 0.3)).toBeNull();
    expect(waterAt(waters, 100, 200, 9)).toBeNull();
  });

  it('measures the distance to the edge, and picks points away from it', () => {
    const w = waters[0]!;
    expect(edgeDistance(w, 100, 200, 5)).toBeGreaterThanOrEqual(5);
    expect(edgeDistance(w, 109.5, 200, 5)).toBeLessThan(1);
    const rand = randomFrom(4);
    for (let k = 0; k < 20; k++) {
      const p = pointOn(w, rand, 1)!;
      expect(edgeDistance(w, p.x, p.z, 1.01)).toBeGreaterThanOrEqual(1);
    }
  });

  it('works out triangles’ areas and what is inside them', () => {
    const tris = [0, 0, 4, 0, 0, 4];
    expect(trianglesArea(tris)).toBeCloseTo(8);
    expect(inTriangles(tris, 1, 1)).toBe(true);
    expect(inTriangles(tris, 3, 3)).toBe(false);
  });
});

describe('swimming', () => {
  it('swims the crawl lying on the water, arms half a stroke apart', () => {
    const b = swimBody('crawl', 0.1);
    expect(b.pitch).toBeGreaterThan(1.2);
    const p = crawlPose(0.1);
    const q = crawlPose(0.6);
    expect(p.shoulderL).toBeCloseTo(q.shoulderR);
    // Treading water and floating in a ring are upright.
    expect(swimBody('tread', 0).pitch).toBeLessThan(0.3);
    expect(swimBody('ring', 0).pitch).toBeLessThan(0.3);
  });

  it('strokes on with the distance swum, and by time while treading water', () => {
    expect(advanceStroke(0, 1.1, 0.01, 'crawl')).toBeCloseTo(0.5, 1);
    expect(advanceStroke(0, 0, 1, 'tread')).toBeGreaterThan(0.3);
  });

  it('swims slower than running, and faster flat out', () => {
    expect(SWIM_SPEED.swim).toBeLessThan(SWIM_SPEED.sprint);
    expect(SWIM_SPEED.ring).toBeLessThan(SWIM_SPEED.swim);
  });

  it('keeps the swimmers in their pool as they swim about it', () => {
    const sheets = new Map([
      ['buildings/lido_l1_3x3_a', [square('custom_vn_lido_water', 20, 0.3)]],
    ]);
    const placements = [building('buildings/lido_l1_3x3_a', 100, 200)];
    const waters = placeWaters(placements, (f) => sheets.get(f));
    const swimmers = placeSwimmers(
      placements,
      () => [
        { x: 10, y: 0, z: 10, yaw: 0, ring: false },
        { x: 5, y: 0.3, z: 14, yaw: 1, ring: true },
        // Out of the water: not a swimmer.
        { x: 40, y: 0, z: 40, yaw: 0, ring: false },
      ],
      waters,
      1,
    );
    expect(swimmers).toHaveLength(2);
    expect(swimmers[1]!.style).toBe('ring');
    const rand = randomFrom(2);
    let moved = 0;
    for (let t = 0; t < 120; t += 0.1) {
      const before = swimmers.map((s) => [s.x, s.z]);
      stepSwimmers(swimmers, 0.1, rand);
      swimmers.forEach((s, k) => {
        moved += Math.hypot(s.x - before[k]![0]!, s.z - before[k]![1]!);
        expect(waterAt(waters, s.x, s.z, 0.3)).not.toBeNull();
      });
    }
    expect(moved).toBeGreaterThan(20);
  });
});
