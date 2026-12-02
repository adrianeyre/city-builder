/**
 * What stands in the Explorer's way: a fence, a railing or a bollard below the walker's band
 * blocks (it is not a floor to climb over), a platform is still climbed onto, soft planting is
 * walked through, and a railway's obstacles stop people but not cars.
 */
import { describe, expect, it } from 'vitest';
import {
  BLOCK_VEHICLE,
  BLOCK_WALKER,
  cellAt,
  Obstacles,
  rasterizeFootprint,
  STEP_OVER,
} from '../../src/explore/occupancy';
import { isSoftPlanting } from '../../src/explore/scene/surfaces';
import {
  moveWorldOf,
  createWalker,
  stepWalker,
  FixedStep,
  type WalkInput,
} from '../../src/explore/walker';
import { boxTriangles, cityOf, flat, M } from './helpers';

const EAST: WalkInput = { forward: 1, right: 0, run: false, yaw: Math.PI / 2 };

/** A model of boxes (x0, z0, x1, z1, height), each standing on the ground. */
function model(boxes: [number, number, number, number, number][], soft: boolean[] = []) {
  const positions: number[] = [];
  const flags: number[] = [];
  boxes.forEach(([x0, z0, x1, z1, h], i) => {
    const tris = boxTriangles(x0, z0, x1, z1, h);
    positions.push(...tris);
    for (let k = 0; k < tris.length / 9; k++) flags.push(soft[i] ? 1 : 0);
  });
  return rasterizeFootprint(positions, null, M, M, flags);
}

function walkEast(fp: ReturnType<typeof model>, seconds = 20) {
  const t = cityOf(flat(8));
  t.obstacles.addFootprint({
    footprint: fp,
    x: 3 * M,
    z: 3 * M,
    ground: 0,
    yaw: 0,
  });
  const w = createWalker(2.5 * M, 3.5 * M, t.move);
  const clock = new FixedStep();
  for (let f = 0; f < 60 * seconds; f++)
    clock.advance(1 / 60, (dt) => stepWalker(w, { ...EAST, run: true }, t.move, dt));
  return { w, t };
}

describe('low obstacles', () => {
  it('a 1 m fence (thin, below the walker band) blocks and is no floor', () => {
    const fp = model([[6, 0, 6.06, M, 1]]);
    const { w } = walkEast(fp);
    expect(w.x).toBeLessThan(3 * M + 6);
    expect(w.y).toBeLessThan(0.2);
  });

  it('a bollard blocks', () => {
    const fp = model([[6, 6, 6.2, 6.2, 0.9]]);
    const cell = cellAt({ footprint: fp, x: 0, z: 0, ground: 0, yaw: 0 }, 6.1, 6.1);
    expect(fp.blocks[cell]! & BLOCK_WALKER).toBeTruthy();
  });

  it('a kerb or a rail, up to a stride high, is stepped over', () => {
    const fp = model([[6, 0, 6.1, M, STEP_OVER - 0.05]]);
    const { w } = walkEast(fp);
    expect(w.x).toBeGreaterThan(4 * M);
  });

  it('a platform a metre high is still climbed onto, from any point along its edge', () => {
    // Its edge falls just inside a cell, so the cell is mostly ground.
    const fp = model([[6.45, 0, M, M, 1]]);
    // From 6.5 m short of the tile, running at 5 m/s for 3.5 s: on the platform.
    const { w } = walkEast(fp, 3.5);
    expect(w.x).toBeGreaterThan(3 * M + 7);
    expect(w.y).toBeCloseTo(1, 1);
  });

  it('tall meadow grass and flowers are walked through, a hedge is not', () => {
    const grass = model([[5, 0, 8, M, 1.6]], [true]);
    expect(walkEast(grass).w.x).toBeGreaterThan(4 * M);
    const hedge = model([[5, 0, 6, M, 1.6]], [false]);
    expect(walkEast(hedge).w.x).toBeLessThan(3 * M + 5);
    expect(isSoftPlanting('custom_plm_longgrass')).toBe(true);
    expect(isSoftPlanting('flowers_red')).toBe(true);
    expect(isSoftPlanting('hedge')).toBe(false);
    expect(isSoftPlanting('custom_maze_hedge')).toBe(false);
  });

  it('a walker-only footprint (a railway) stops people but not cars', () => {
    const fp = model([[6, 0, 6.1, M, 1.5]]);
    const o = new Obstacles(8, 8, M);
    o.addFootprint({ footprint: fp, x: 3 * M, z: 3 * M, ground: 0, yaw: 0, mask: BLOCK_WALKER });
    const at = { x: 3 * M + 6.05, z: 3.5 * M };
    expect(o.hits(at.x, at.z, 0, 0.3, 'walker')).toBe(true);
    expect(o.hits(at.x, at.z, 0, 0.3, 'vehicle')).toBe(false);
    expect(
      fp.blocks[cellAt({ footprint: fp, x: 0, z: 0, ground: 0, yaw: 0 }, 6.05, 3)]! & BLOCK_VEHICLE,
    ).toBeTruthy();
  });

  it('a footprint without floors is not stood on', () => {
    const fp = model([[0, 0, M, M, 0.5]]);
    const o = new Obstacles(8, 8, M);
    o.addFootprint({ footprint: fp, x: 3 * M, z: 3 * M, ground: 0, yaw: 0, floors: false });
    expect(o.floorAt(3.5 * M, 3.5 * M, 0, 1)).toBeNull();
    const t = cityOf(flat(8));
    expect(moveWorldOf(t.city, o, M).surfaceAt(3.5 * M, 3.5 * M, 0, 0.55)?.y).toBe(0);
  });
});

/** Triangles of a thin slab following `h(x)` from x0 to x1 across z0..z1 (a deck), with sides. */
function deckTriangles(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  h: (x: number) => number,
  thick = 0.15,
  n = 40,
): number[] {
  const out: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) =>
    out.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let k = 0; k < n; k++) {
    const xa = x0 + ((x1 - x0) * k) / n;
    const xb = x0 + ((x1 - x0) * (k + 1)) / n;
    const ya = h(xa);
    const yb = h(xb);
    quad([xa, ya, z0], [xb, yb, z0], [xb, yb, z1], [xa, ya, z1]);
    quad([xa, ya - thick, z0], [xb, yb - thick, z0], [xb, yb - thick, z1], [xa, ya - thick, z1]);
    for (const z of [z0, z1])
      quad([xa, ya - thick, z], [xb, yb - thick, z], [xb, yb, z], [xa, ya, z]);
  }
  return out;
}

describe('raised decks', () => {
  // Walkers start at local z = 0.5 * M (6.5 m) and walk along +x.
  const arch = (x: number) =>
    x < 2 || x > 11 ? 0.2 : 0.2 + 2.3 * Math.sin((Math.PI * (x - 2)) / 9);

  it('an arched bridge with railings is walked over, and its railings keep the walker on it', () => {
    const tris = deckTriangles(1.5, 11.5, 5.6, 7.4, arch);
    // Railings 1.1 m above the deck along both edges.
    for (const z of [5.6, 7.35])
      tris.push(...deckTriangles(1.5, 11.5, z, z + 0.05, (x) => arch(x) + 1.1, 1.1));
    const fp = rasterizeFootprint(tris, null, M, M);
    expect(fp.hasDeck).toBe(true);
    const t = cityOf(flat(8));
    t.obstacles.addFootprint({ footprint: fp, x: 3 * M, z: 3 * M, ground: 0, yaw: 0 });
    const w = createWalker(2.5 * M, 3.5 * M, t.move);
    const clock = new FixedStep();
    let highest = 0;
    for (let f = 0; f < 60 * 18; f++) {
      clock.advance(1 / 60, (dt) => stepWalker(w, EAST, t.move, dt));
      highest = Math.max(highest, w.y);
    }
    // Over the top and down the far side.
    expect(highest).toBeGreaterThan(2.2);
    expect(w.x).toBeGreaterThan(3 * M + 11.5);
    expect(w.y).toBeLessThan(0.5);
    // Walking sideways at the top meets the railing.
    const top = createWalker(3 * M + 6.5, 3.5 * M, t.move);
    top.y = arch(6.5);
    const SOUTH: WalkInput = { forward: 1, right: 0, run: false, yaw: 0 };
    for (let f = 0; f < 60 * 3; f++)
      clock.advance(1 / 60, (dt) => stepWalker(top, SOUTH, t.move, dt));
    expect(top.z).toBeLessThan(3 * M + 7.35);
    expect(top.y).toBeGreaterThan(2);
  });

  it('a stair climbs to a 2 m platform, but a sheer 2 m wall is not climbed', () => {
    const stair: [number, number, number, number, number][] = [];
    for (let k = 1; k <= 10; k++) stair.push([1 + k * 0.3, 5.5, 1.3 + k * 0.3, 7.5, k * 0.2]);
    stair.push([4.3, 5.5, 7, 7.5, 2]);
    const { w } = walkEast(model(stair), 8);
    expect(w.y).toBeGreaterThan(1.9);
    const { w: blocked } = walkEast(model([[4.3, 5.5, 7, 7.5, 2]]), 8);
    expect(blocked.x).toBeLessThan(3 * M + 4.3);
    expect(blocked.y).toBeLessThan(0.2);
  });
});
