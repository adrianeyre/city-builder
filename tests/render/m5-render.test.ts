/** M5 rendering logic, pure: ramps, effect emitters, bus routes and the new sprites. */
import { describe, expect, it } from 'vitest';
import { applyCommand } from '../../src/sim/commands';
import { BuildingKind, tileIndex } from '../../src/sim/world';
import { findEmitters, findWater } from '../../src/render/effects';
import { allM5Frames, buildingFrame } from '../../src/render/frames';
import { rampDirection } from '../../src/render/ground';
import { cuttingDirection } from '../../src/render/ramps';
import { busLines, planBuses, trainPose } from '../../src/render/vehicles';
import { addLot, addWater, flatWorld } from '../sim/helpers';
import { sprites } from '../helpers/sprites';

describe('ramps (M5: slopes for roads)', () => {
  const has = (set: Set<string>) => (x: number, y: number) => set.has(`${x},${y}`);
  it('a straight piece with one neighbour a step higher along its line rises towards it', () => {
    const road = new Set(['0,0', '1,0', '2,0']);
    const elevation = (x: number) => (x >= 2 ? 1 : 0);
    expect(rampDirection(has(road), elevation, 1, 0)).toBe(1); // east
    expect(rampDirection(has(road), elevation, 0, 0)).toBeNull();
    expect(rampDirection(has(road), elevation, 2, 0)).toBeNull();
  });

  it('a corner or crossing at the foot of a step stays flat', () => {
    const road = new Set(['1,0', '2,0', '1,1']);
    expect(rampDirection(has(road), (x) => (x >= 2 ? 1 : 0), 1, 0)).toBeNull();
  });

  it('the straight piece above a corner at the foot of a step is a Cutting rising away from it', () => {
    const road = new Set(['1,0', '2,0', '3,0', '1,1']);
    const elevation = (x: number) => (x >= 2 ? 1 : 0);
    expect(cuttingDirection(has(road), elevation, 2, 0)).toBe(1); // east
    expect(cuttingDirection(has(road), elevation, 3, 0)).toBeNull();
    expect(cuttingDirection(has(road), elevation, 1, 0)).toBeNull();
    // A corner above the step cannot be one either.
    const bend = new Set(['1,0', '2,0', '2,1']);
    expect(cuttingDirection(has(bend), elevation, 2, 0)).toBeNull();
  });
});

describe('effects (M5)', () => {
  it('puff smoke from powered industry and power plants, and flames from burning tiles', () => {
    const world = flatWorld(16);
    const works = addLot(world, 2, 2, 2, BuildingKind.Industrial);
    world.powered[works] = 1;
    const plant = addLot(world, 8, 2, 2, BuildingKind.PowerPlant);
    addLot(world, 2, 8, 1, BuildingKind.Residential);
    world.fire[tileIndex(world, 2, 8)] = 4;
    const kinds = findEmitters(world).map((e) => e.kind);
    expect(kinds.filter((k) => k === 'smoke')).toHaveLength(2);
    expect(kinds.filter((k) => k === 'fire')).toHaveLength(1);
    world.outage[plant] = 1;
    expect(findEmitters(world).filter((e) => e.kind === 'smoke')).toHaveLength(1);
  });

  it('glint on water and floods', () => {
    const world = flatWorld(8);
    addWater(world, 0, 0, 1, 0);
    world.flood[tileIndex(world, 4, 4)] = 1;
    expect(findWater(world)).toEqual([0, 1, tileIndex(world, 4, 4)]);
  });
});

describe('buses (M5)', () => {
  it('run along each route between its two furthest stops, in proportion to its riders', () => {
    const world = flatWorld(32, 8);
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 4 }, to: { x: 31, y: 4 } });
    addLot(world, 3, 5, 1, BuildingKind.BusStop);
    addLot(world, 28, 5, 1, BuildingKind.BusStop);
    for (let x = 3; x <= 28; x++) world.busRiders[tileIndex(world, x, 4)] = 200;
    const lines = busLines(world);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.path[0]).toBe(tileIndex(world, 3, 4));
    expect(lines[0]!.path.at(-1)).toBe(tileIndex(world, 28, 4));
    expect(planBuses(world).length).toBeGreaterThan(1);
    world.busRiders.fill(0);
    expect(planBuses(world)).toHaveLength(0);
  });

  it('ride up a ramp half a step above the tile', () => {
    const world = flatWorld(8);
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 2 }, to: { x: 7, y: 2 } });
    for (let x = 4; x < 8; x++) world.elevation[tileIndex(world, x, 2)] = 1;
    const path = [0, 1, 2, 3, 4, 5].map((x) => tileIndex(world, x, 2));
    expect(trainPose(world, path, 3, 'road').z).toBe(0.5);
    expect(trainPose(world, path, 5, 'road').z).toBe(1);
  });
});

describe('the M5 sprites', () => {
  it('exist for every new frame the renderer asks for', () => {
    const names = new Set(sprites());
    for (const frame of allM5Frames()) expect(names.has(frame), frame).toBe(true);
    for (const kind of [
      BuildingKind.Rubble,
      BuildingKind.BusStop,
      BuildingKind.SmallPark,
      BuildingKind.Plaza,
      BuildingKind.LargePark,
      BuildingKind.Monument,
      BuildingKind.ClockTower,
      BuildingKind.ObservationWheel,
    ]) {
      const frame = buildingFrame(kind, 1, 0)!;
      expect(names.has(frame), frame).toBe(true);
    }
  });
});
