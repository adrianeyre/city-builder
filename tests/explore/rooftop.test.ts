/** Aircraft on roofs: the Building's grounds they are reached from, and the way back down. */
import { describe, expect, it } from 'vitest';
import type { ModelEntry } from '../../src/explore/manifest';
import type { Placement } from '../../src/explore/placements';
import {
  buildingSite,
  groundBeside,
  onRoof,
  siteAt,
  siteGap,
  type Site,
} from '../../src/explore/rooftop';
import { standAt } from '../../src/explore/walker';
import { boxFootprint, cityOf, flat, M } from './helpers';

const entry = (lo: [number, number, number], hi: [number, number, number]): ModelEntry =>
  ({ file: 'b.glb', yaw: 0, bounds: [lo, hi], bytes: 0, triangles: 0 }) as ModelEntry;

const placement = (over: Partial<Placement>): Placement =>
  ({
    frame: 'buildings/policehq_l1_3x3_a',
    kind: 'building',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    sx: 1,
    sz: 1,
    sy: 1,
    scale: 1,
    pivot: [0, 0],
    tile: 0,
    solid: true,
    walkerOnly: false,
    ...over,
  }) as Placement;

describe('Building sites', () => {
  it('covers the model bounds where the Building is placed', () => {
    const site = buildingSite(
      placement({ x: 100, z: 200 }),
      entry([0.1, 0, 0.2], [38.8, 29, 38.8]),
    );
    expect(site.x0).toBeCloseTo(100.1);
    expect(site.z0).toBeCloseTo(200.2);
    expect(site.x1).toBeCloseTo(138.8);
    expect(site.z1).toBeCloseTo(238.8);
  });

  it('turns with the Building about its pivot', () => {
    const site = buildingSite(
      placement({ x: 50, z: 50, yaw: Math.PI / 2, pivot: [10, 10] }),
      entry([0, 0, 0], [20, 10, 30]),
    );
    // A quarter turn swaps the extents: 20 m along x becomes 20 m along z.
    expect(site.x1 - site.x0).toBeCloseTo(30);
    expect(site.z1 - site.z0).toBeCloseTo(20);
  });

  it('finds the plot a point is in, the smaller where two overlap, and how far away one is', () => {
    const big: Site = { x0: 0, z0: 0, x1: 50, z1: 50 };
    const small: Site = { x0: 10, z0: 10, x1: 20, z1: 20 };
    expect(siteAt([big, small], 15, 15)).toBe(small);
    expect(siteAt([big, small], 30, 30)).toBe(big);
    expect(siteAt([big, small], 60, 60)).toBeNull();
    expect(siteGap(small, 15, 15)).toBe(0);
    expect(siteGap(small, 22, 15)).toBeCloseTo(2);
    expect(siteGap(small, 23, 24)).toBeCloseTo(5);
  });
});

describe('aircraft on roofs', () => {
  function tower() {
    const t = cityOf(flat(30));
    t.obstacles.addFootprint({
      footprint: boxFootprint(3 * M, 3 * M, 30),
      x: 14 * M,
      z: 14 * M,
      ground: 0,
      yaw: 0,
    });
    return t;
  }

  it('knows an aircraft is on a roof when it stands well above the ground', () => {
    const t = tower();
    const x = 15.5 * M;
    expect(onRoof(t.move, x, 30, x)).toBe(true);
    expect(onRoof(t.move, x, 0.3, x)).toBe(false);
  });

  it('brings the Explorer down to open ground beside the Building, never inside it', () => {
    const t = tower();
    const x = 15.5 * M;
    // Nobody can stand up on the roof itself.
    expect(standAt(t.move, x, x, 30.5)).toBeNull();
    const down = groundBeside(t.move, (px, pz) => t.obstacles.heightAt(px, pz), x, x);
    expect(down).not.toBeNull();
    const d = down!;
    const inside = d.x > 14 * M && d.x < 17 * M && d.z > 14 * M && d.z < 17 * M;
    expect(inside).toBe(false);
    expect(d.y).toBeCloseTo(0, 0);
    expect(standAt(t.move, d.x, d.z, d.y + 0.3)).not.toBeNull();
    // The nearest such spot: just outside a wall, not across the map.
    expect(Math.hypot(d.x - x, d.z - x)).toBeLessThan(1.5 * M + 3);
  });
});
