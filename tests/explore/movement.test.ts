/**
 * Walking in Explore (#108): collision and height-following on small hand-built maps (a Building,
 * a tree, a Rock face, a ramp, a Bridge, water depth and the map's edge), and the same speed at
 * any frame rate.
 */
import { describe, expect, it } from 'vitest';
import { City3D, waterDepthOver } from '../../src/explore/city';
import {
  createWalker,
  FixedStep,
  freeSpotNear,
  stepWalker,
  WALKER,
  type MoveWorld,
  type WalkInput,
  type WalkerState,
} from '../../src/explore/walker';
import {
  DECK_METRES,
  ROCK_DEPTH,
  RUN_SPEED,
  STEP_METRES,
  WADE_DEPTH,
  WALK_SPEED,
} from '../../src/explore/units';
import { bridgeCode } from '../../src/sim/networks';
import { tileIndex, Terrain } from '../../src/sim/world';
import { addLot, addWater } from '../sim/helpers';
import { BuildingKind } from '../../src/sim/world';
import { boxFootprint, centre, cityOf, col, flat, M, paint, row, type TestCity } from './helpers';

/** Walks with a fixed input for `seconds`, at `fps` frames a second. */
function walk(
  t: TestCity,
  w: WalkerState,
  input: WalkInput,
  seconds: number,
  fps = 60,
): WalkerState {
  const clock = new FixedStep();
  const frames = Math.round(seconds * fps);
  for (let f = 0; f < frames; f++) clock.advance(1 / fps, (dt) => stepWalker(w, input, t.move, dt));
  return w;
}

/** Facing +x: yaw pi/2. */
const EAST: WalkInput = { forward: 1, right: 0, run: false, yaw: Math.PI / 2 };
const EAST_RUN: WalkInput = { ...EAST, run: true };
const SOUTH: WalkInput = { forward: 1, right: 0, run: false, yaw: 0 };

describe('walking speed', () => {
  it('walks at 1.4 m/s and runs at 5 m/s', () => {
    const t = cityOf(flat(16));
    const a = createWalker(2 * M, 8 * M, t.move);
    walk(t, a, EAST, 10);
    // About 0.1 s is spent getting up to speed.
    expect(a.x - 2 * M).toBeGreaterThan(WALK_SPEED * 9.8);
    expect(a.x - 2 * M).toBeLessThanOrEqual(WALK_SPEED * 10 + 1e-6);
    const b = createWalker(2 * M, 8 * M, t.move);
    walk(t, b, EAST_RUN, 10);
    expect(b.x - 2 * M).toBeGreaterThan(RUN_SPEED * 9.5);
  });

  it('covers the same ground at any frame rate', () => {
    const t = cityOf(flat(16));
    const ends = [24, 30, 60, 75, 144, 240].map((fps) => {
      const w = createWalker(2 * M, 8 * M, t.move);
      return walk(t, w, EAST_RUN, 5, fps).x;
    });
    for (const x of ends) expect(x).toBeCloseTo(ends[0]!, 1);
  });

  it('moving diagonally is no faster', () => {
    const t = cityOf(flat(16));
    const w = createWalker(4 * M, 4 * M, t.move);
    walk(t, w, { forward: 1, right: 1, run: false, yaw: 0 }, 5);
    const d = Math.hypot(w.x - 4 * M, w.z - 4 * M);
    expect(d).toBeLessThanOrEqual(WALK_SPEED * 5 + 1e-6);
  });
});

describe('collisions', () => {
  it('a Building blocks; the Explorer slides along its wall', () => {
    const world = flat(8);
    addLot(world, 4, 2, 2, BuildingKind.Library);
    const t = cityOf(world);
    t.obstacles.addFootprint({
      footprint: boxFootprint(2 * M, 2 * M, 9, 1),
      x: 4 * M,
      z: 2 * M,
      ground: 0,
      yaw: 0,
    });
    const w = createWalker(2.5 * M, 3 * M, t.move);
    walk(t, w, EAST, 20);
    // Stopped at the wall (inset 1 m into the Lot), never inside it.
    expect(w.x).toBeLessThan(4 * M + 1);
    expect(w.x).toBeGreaterThan(4 * M + 1 - WALKER.radius - 0.6);
    // Walking into it at an angle slides along it.
    const s = createWalker(3.5 * M, 2.5 * M, t.move);
    walk(t, s, { forward: 1, right: 0, run: false, yaw: Math.PI / 4 }, 10);
    expect(s.x).toBeLessThan(4 * M + 1);
    expect(s.z).toBeGreaterThan(2.5 * M + 5);
  });

  it('walks over low things (a kerb) and under high ones (a canopy)', () => {
    const t = cityOf(flat(8));
    // A 0.3 m kerb and a canopy from 2.5 m up.
    t.obstacles.addFootprint({
      footprint: boxFootprint(M, M, 0.3),
      x: 3 * M,
      z: 3 * M,
      ground: 0,
      yaw: 0,
    });
    const canopy = boxFootprint(M, M, 3.5);
    canopy.blocks.fill(0);
    t.obstacles.addFootprint({ footprint: canopy, x: 4 * M, z: 3 * M, ground: 0, yaw: 0 });
    const w = createWalker(2.5 * M, 3.5 * M, t.move);
    walk(t, w, EAST_RUN, 15);
    expect(w.x).toBeGreaterThan(5 * M);
  });

  it('a tree trunk blocks', () => {
    const t = cityOf(flat(8));
    const c = centre(4, 4);
    t.obstacles.addPost({ x: c.x, z: c.z, r: 0.4, ground: 0, height: 9 });
    const w = createWalker(2.5 * M, c.z, t.move);
    walk(t, w, EAST, 30);
    expect(w.x).toBeLessThan(c.x - 0.4 - WALKER.radius + 0.05);
    expect(Math.hypot(w.x - c.x, w.z - c.z)).toBeGreaterThanOrEqual(0.4 + WALKER.radius - 1e-6);
  });

  it('the map edge stops the Explorer', () => {
    const t = cityOf(flat(4));
    const w = createWalker(3.5 * M, 2 * M, t.move);
    walk(t, w, EAST_RUN, 20);
    expect(w.x).toBeLessThanOrEqual(4 * M - WALKER.radius);
    expect(w.x).toBeGreaterThan(4 * M - WALKER.radius - 0.2);
  });
});

describe('height', () => {
  it('a Rock face blocks from below and above; a single step can be dropped down', () => {
    const world = flat(8);
    // A wall three steps high on column 4, and a one-step terrace from column 6.
    for (let y = 0; y < 8; y++) {
      world.elevation[tileIndex(world, 4, y)] = 3;
      world.elevation[tileIndex(world, 6, y)] = 1;
      world.elevation[tileIndex(world, 7, y)] = 1;
    }
    const t = cityOf(world);
    const below = createWalker(2.5 * M, 4 * M, t.move);
    walk(t, below, EAST, 20);
    expect(below.x).toBeLessThan(4 * M);
    // On the terrace, walking west drops a step; walking back east is a wall.
    const terrace = createWalker(6.6 * M, 4 * M, t.move);
    expect(terrace.y).toBeCloseTo(STEP_METRES);
    walk(t, terrace, { ...EAST, yaw: -Math.PI / 2 }, 8);
    expect(terrace.x).toBeLessThan(6 * M);
    expect(terrace.y).toBeCloseTo(0);
    walk(t, terrace, EAST, 6);
    expect(terrace.x).toBeLessThan(6 * M);
    // From the top of the rock face, the drop of three steps is a wall too.
    const top = createWalker(4.5 * M, 4 * M, t.move);
    expect(top.y).toBeCloseTo(3 * STEP_METRES);
    walk(t, top, EAST, 10);
    expect(top.x).toBeLessThan(5 * M);
  });

  it('climbs a ramp and follows its slope', () => {
    const world = flat(8);
    paint(world, 'road', row(0, 7, 4));
    for (let x = 4; x < 8; x++)
      for (let y = 0; y < 8; y++) world.elevation[tileIndex(world, x, y)] = 1;
    const t = cityOf(world);
    // Tile (3, 4) is the ramp: it rises east towards the higher road.
    expect(t.city.ramp(tileIndex(world, 3, 4))?.dir).toBe(1);
    expect(t.city.groundHeight(3.5 * M, 4.5 * M)).toBeCloseTo(STEP_METRES / 2);
    const w = createWalker(1.5 * M, 4.5 * M, t.move);
    walk(t, w, EAST_RUN, 12);
    expect(w.x).toBeGreaterThan(5 * M);
    expect(w.y).toBeCloseTo(STEP_METRES);
    // Off the road, the same step is a wall.
    const off = createWalker(1.5 * M, 2.5 * M, t.move);
    walk(t, off, EAST, 25);
    expect(off.x).toBeLessThan(4 * M);
  });

  it('walks round a corner at the foot of a hill and up the Cutting beyond it', () => {
    const world = flat(8);
    paint(world, 'road', [...col(3, 4, 7), ...row(3, 7, 4)]);
    for (let x = 4; x < 8; x++)
      for (let y = 0; y < 8; y++) world.elevation[tileIndex(world, x, y)] = 1;
    const t = cityOf(world);
    const w = createWalker(3.5 * M, 4.5 * M, t.move);
    walk(t, w, EAST_RUN, 6);
    expect(w.x).toBeGreaterThan(5.5 * M);
    expect(w.y).toBeCloseTo(STEP_METRES);
  });

  it('keeps out of a Rock face: the body stops short of the rock standing out from it', () => {
    const world = flat(8);
    for (let y = 0; y < 8; y++) world.elevation[tileIndex(world, 4, y)] = 1;
    const t = cityOf(world);
    const w = createWalker(2.5 * M, 4.5 * M, t.move);
    walk(t, w, EAST, 15);
    expect(w.x).toBeLessThanOrEqual(4 * M - WALKER.radius - ROCK_DEPTH + 1e-6);
    expect(w.x).toBeGreaterThan(4 * M - WALKER.radius - ROCK_DEPTH - 0.1);
  });

  it('crosses a Bridge on its deck, and walks on the ground under it', () => {
    const world = flat(10);
    addWater(world, 3, 0, 6, 9);
    paint(world, 'road', row(0, 9, 5));
    for (let x = 3; x <= 6; x++) world.bridge[tileIndex(world, x, 5)] = bridgeCode('beam');
    const t = cityOf(world);
    // The approaches climb to the deck.
    expect(t.city.approach(tileIndex(world, 2, 5))).not.toBeNull();
    const w = createWalker(0.5 * M, 5.5 * M, t.move);
    walk(t, w, EAST_RUN, 30);
    expect(w.x).toBeGreaterThan(8 * M);
    // Half way across it was on the deck, now down again on the far side.
    expect(w.y).toBeCloseTo(0, 1);
    const mid = createWalker(1.5 * M, 5.5 * M, t.move);
    walk(t, mid, EAST_RUN, 5.5);
    expect(mid.surface).toBe('deck');
    expect(mid.y).toBeCloseTo(DECK_METRES);
    // The parapets hold the Explorer on the deck.
    walk(t, mid, SOUTH, 10);
    expect(mid.surface).toBe('deck');
    expect(mid.z).toBeLessThan(6 * M);
  });

  it('wades into water to waist depth and no further', () => {
    const world = flat(12);
    addWater(world, 6, 0, 11, 11);
    const t = cityOf(world);
    const w = createWalker(4.5 * M, 6 * M, t.move);
    walk(t, w, EAST, 60);
    expect(w.x).toBeGreaterThan(6 * M);
    expect(w.surface).toBe('water');
    const depth = waterDepthOver(w.y);
    expect(depth).toBeLessThanOrEqual(WADE_DEPTH + 1e-6);
    expect(depth).toBeGreaterThan(WADE_DEPTH - 0.15);
    expect(world.terrain[tileIndex(world, 7, 6)]).toBe(Terrain.Water);
  });
});

describe('tunnels', () => {
  /** A rock wall on column 4, three steps high, with a road tunnel through it. */
  function tunnelCity(): TestCity {
    const world = flat(9);
    for (let y = 0; y < 9; y++) world.elevation[tileIndex(world, 4, y)] = 3;
    paint(world, 'road', [...row(0, 3, 4), ...row(5, 8, 4)]);
    paint(world, 'roadTunnel', [[4, 4]]);
    // Entrances face the rock: the west one's rock is to its east (bit 1), the east one's west.
    world.tunnelPortal[tileIndex(world, 3, 4)] = 2;
    world.tunnelPortal[tileIndex(world, 5, 4)] = 4;
    return cityOf(world);
  }

  it('walks through a road Tunnel from one entrance to the other', () => {
    const t = tunnelCity();
    const tile = t.city.tunnels.get(tileIndex(t.city.tiles as never, 4, 4));
    expect(tile?.mask).toBe(0b1010);
    const w = createWalker(2.5 * M, 4.5 * M, t.move);
    walk(t, w, EAST_RUN, 12);
    expect(w.x).toBeGreaterThan(5.5 * M);
    expect(w.y).toBeCloseTo(0);
  });

  it('the Tunnel walls hold the Explorer in, and the rock face is solid beside the entrance', () => {
    const t = tunnelCity();
    const inside = createWalker(4.5 * M, 4.5 * M, t.move);
    expect(inside.surface).toBe('ground');
    // Placed in the tunnel at floor height.
    const w = { ...createWalker(3.5 * M, 4.5 * M, t.move) };
    walk(t, w, EAST, 7);
    expect(w.surface).toBe('tunnel');
    walk(t, w, SOUTH, 10);
    expect(w.z).toBeLessThan(4.5 * M + 4.6);
    // Beside the entrance, the rock face blocks.
    const side = createWalker(3.5 * M, 2.5 * M, t.move);
    walk(t, side, EAST, 10);
    expect(side.x).toBeLessThan(4 * M);
    // Unused: the tunnel's surfaces from the city directly.
    expect(t.city.tunnelFloorAt(4.5 * M, 2 * M + 4.5 * M - 8)).toBeNull();
  });
});

it('City3D reads the level of every tile', () => {
  const world = flat(4);
  world.elevation[tileIndex(world, 1, 1)] = 2;
  const c = new City3D(world);
  expect(c.level(tileIndex(world, 1, 1))).toBeCloseTo(2 * STEP_METRES);
  expect(c.groundHeight(1.5 * M, 1.5 * M)).toBeCloseTo(2 * STEP_METRES);
});

describe('put where a body cannot be', () => {
  // Flat ground with a rail along z = 10 (a racecourse's, by the stables).
  const railed: MoveWorld = {
    sizeX: 40,
    sizeZ: 40,
    surfaceAt: () => ({ kind: 'ground', y: 0, network: null }),
    hits: (_x, z, _y, r) => Math.abs(z - 10) < r + 0.05,
  };

  it('is stuck there: up on a horse that stood against a rail, it cannot be ridden away', () => {
    const w: WalkerState = {
      x: 20,
      z: 10.2,
      y: 0,
      vx: 0,
      vz: 0,
      vy: 0,
      facing: 0,
      surface: 'ground',
    };
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const clock = new FixedStep();
      for (let f = 0; f < 60; f++)
        clock.advance(1 / 60, (dt) =>
          stepWalker(w, { forward: 1, right: 0, run: false, yaw, horse: true }, railed, dt),
        );
    }
    expect(w.x).toBe(20);
    expect(w.z).toBe(10.2);
  });

  it('finds the nearest spot clear of it, from where they can go anywhere', () => {
    const free = freeSpotNear(railed, 20, 10.2, 0, 10)!;
    expect(free).not.toBeNull();
    expect(Math.abs(free.z - 10)).toBeGreaterThanOrEqual(WALKER.radius + 0.05);
    expect(Math.hypot(free.x - 20, free.z - 10.2)).toBeLessThan(1.1);
    // Somewhere already clear is left as it is.
    expect(freeSpotNear(railed, 20, 15, 0, 10)).toEqual({ x: 20, z: 15, y: 0 });
    // Ridden away from there, the horse goes.
    const w: WalkerState = { ...free, vx: 0, vz: 0, vy: 0, facing: 0, surface: 'ground' };
    const away = free.z > 10 ? 0 : Math.PI;
    const clock = new FixedStep();
    for (let f = 0; f < 60; f++)
      clock.advance(1 / 60, (dt) =>
        stepWalker(w, { forward: 1, right: 0, run: false, yaw: away, horse: true }, railed, dt),
      );
    expect(Math.abs(w.z - free.z)).toBeGreaterThan(1);
  });
});
