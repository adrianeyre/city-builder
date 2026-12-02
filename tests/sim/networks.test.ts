/**
 * Rail (#45), motorways (#48) and junctions (#49): placement, auto-tiling inputs, crossing rules,
 * access, bulldoze, undo and save round-trips.
 */
import { describe, expect, it } from 'vitest';
import { applyCommand, canZone, type Command } from '../../src/sim/commands';
import {
  isLevelCrossing,
  junctionProblem,
  networkRows,
  onGround,
  planNetwork,
} from '../../src/sim/networks';
import { Simulation } from '../../src/sim/simulation';
import { nearestRoads, roadCapacity } from '../../src/sim/systems/traffic';
import { hasRoadAccess, roadDistances } from '../../src/sim/systems/utilities';
import { cloneWorld, hashWorld, tileIndex, worldsEqual, Zone } from '../../src/sim/world';
import { deserialiseSave, serialiseSave } from '../../src/save/snapshot';
import { roadMask } from '../../src/render/autotile';
import { NETWORK_TYPES } from '../../src/data/transport';
import { flatWorld, runMonths } from './helpers';

const at = (x: number, y: number) => ({ x, y });

describe('rail network (#45)', () => {
  it('lays straight track along the drag, clearing trees and zones', () => {
    const world = flatWorld(12);
    world.zone[tileIndex(world, 4, 3)] = Zone.Residential;
    world.terrain[tileIndex(world, 5, 3)] = 2;
    const patch = applyCommand(world, { type: 'placeRail', from: at(2, 3), to: at(8, 4) });
    expect(patch.indices).toHaveLength(7);
    for (let x = 2; x <= 8; x++) expect(world.rail[tileIndex(world, x, 3)]).toBe(1);
    expect(world.zone[tileIndex(world, 4, 3)]).toBe(Zone.None);
    expect(world.terrain[tileIndex(world, 5, 3)]).toBe(0);
    expect(world.road.every((v) => v === 0)).toBe(true);
  });

  it('auto-tiles on the 4-bit neighbour mask like roads', () => {
    const world = flatWorld(12);
    applyCommand(world, { type: 'placeRail', from: at(2, 5), to: at(8, 5) });
    applyCommand(world, { type: 'placeRail', from: at(5, 2), to: at(5, 9) });
    const rails = { roadAt: (x: number, y: number) => world.rail[tileIndex(world, x, y)] === 1 };
    expect(roadMask(rails, 3, 5)).toBe(0b1010); // straight east-west
    expect(roadMask(rails, 5, 3)).toBe(0b0101); // straight north-south
    expect(roadMask(rails, 5, 5)).toBe(0b1111); // crossing of two lines
    expect(roadMask(rails, 2, 5)).toBe(0b0010); // dead end
  });

  it('makes a Level crossing where it meets a road, which lowers the road capacity', () => {
    const world = flatWorld(12);
    applyCommand(world, { type: 'placeRoad', from: at(1, 5), to: at(10, 5) });
    applyCommand(world, { type: 'placeRail', from: at(5, 1), to: at(5, 10) });
    const crossing = tileIndex(world, 5, 5);
    const plain = tileIndex(world, 4, 5);
    expect(isLevelCrossing(world, crossing)).toBe(true);
    expect(isLevelCrossing(world, plain)).toBe(false);
    expect(world.bridge[crossing]).toBe(0);
    expect(roadCapacity(world, plain)).toBe(NETWORK_TYPES.road.capacity);
    expect(roadCapacity(world, crossing)).toBeLessThan(roadCapacity(world, plain));
    expect(roadCapacity(world, crossing)).toBe(NETWORK_TYPES.road.capacity / 2);
  });

  it('cannot cross a motorway at the same level, and the preview says why', () => {
    const world = flatWorld(16);
    applyCommand(world, { type: 'placeMotorway', from: at(0, 6), to: at(15, 6) });
    // Starting on the motorway leaves no land at one end, so no flyover is possible either.
    const plan = planNetwork(world, 'rail', at(5, 6), at(5, 12));
    expect(plan.problem).toBe(
      'Rail cannot cross a motorway at the same level: a flyover needs land at both ends',
    );
    expect(plan.tiles.filter((t) => !t.valid).map((t) => t.y)).toEqual([6, 7]);
    applyCommand(world, { type: 'placeRail', from: at(5, 6), to: at(5, 12) });
    expect(world.rail[tileIndex(world, 5, 6)]).toBe(0);
    expect(world.rail[tileIndex(world, 5, 7)]).toBe(0);
    expect(world.motorway[tileIndex(world, 5, 6)]).toBe(1);
    // With land on both sides it becomes a flyover instead, never a crossing at the same level.
    applyCommand(world, { type: 'placeRail', from: at(9, 2), to: at(9, 12) });
    const over = tileIndex(world, 9, 6);
    expect(world.rail[over]).toBe(1);
    expect(world.bridge[over]).not.toBe(0);
    expect(onGround(world, 'rail', over)).toBe(false);
    expect(onGround(world, 'motorway', over)).toBe(true);
  });

  it('bulldozes, undoes and round-trips through a save', () => {
    const sim = new Simulation(flatWorld(12));
    sim.execute({ type: 'placeRoad', from: at(1, 5), to: at(10, 5) });
    const before = cloneWorld(sim.world);
    sim.execute({ type: 'placeRail', from: at(5, 1), to: at(5, 10) });
    const withRail = cloneWorld(sim.world);
    expect(worldsEqual(deserialiseSave(serialiseSave(sim.world)), sim.world)).toBe(true);
    sim.execute({ type: 'bulldoze', from: at(5, 1), to: at(5, 4) });
    expect(sim.world.rail[tileIndex(sim.world, 5, 2)]).toBe(0);
    expect(sim.world.rail[tileIndex(sim.world, 5, 6)]).toBe(1);
    sim.undo();
    expect(worldsEqual(sim.world, withRail)).toBe(true);
    sim.undo();
    expect(worldsEqual(sim.world, before)).toBe(true);
  });
});

describe('motorway network (#48)', () => {
  it('is two tiles wide along the drag', () => {
    expect(networkRows('motorway', at(2, 4), at(6, 5))).toEqual([
      [at(2, 4), at(3, 4), at(4, 4), at(5, 4), at(6, 4)],
      [at(2, 5), at(3, 5), at(4, 5), at(5, 5), at(6, 5)],
    ]);
    expect(networkRows('motorway', at(3, 1), at(3, 3))).toEqual([
      [at(3, 1), at(3, 2), at(3, 3)],
      [at(4, 1), at(4, 2), at(4, 3)],
    ]);
    const world = flatWorld(12);
    applyCommand(world, { type: 'placeMotorway', from: at(1, 4), to: at(10, 4) });
    applyCommand(world, { type: 'placeMotorway', from: at(9, 4), to: at(9, 10) });
    const count = world.motorway.reduce((sum, v) => sum + v, 0);
    expect(count).toBe(20 + 14 - 4); // the corner's 2x2 block is shared
    // Two-tile auto-tiling: the north row has no motorway to its north, the south row none south.
    const lookup = {
      roadAt: (x: number, y: number) =>
        x >= 0 && y >= 0 && x < 12 && y < 12 && world.motorway[tileIndex(world, x, y)] === 1,
    };
    expect(roadMask(lookup, 4, 4)).toBe(0b1110);
    expect(roadMask(lookup, 4, 5)).toBe(0b1011);
  });

  it('never gives Lots access: zones beside only a motorway do not grow', () => {
    const world = flatWorld(16);
    applyCommand(world, { type: 'placeMotorway', from: at(0, 6), to: at(15, 6) });
    applyCommand(world, {
      type: 'paintZone',
      from: at(2, 8),
      to: at(12, 9),
      zone: Zone.Residential,
    });
    expect(roadDistances(world).every((d) => d === 255)).toBe(true);
    const nearest = nearestRoads(world);
    expect(nearest[tileIndex(world, 4, 8)]).toBe(-1);
    expect(hasRoadAccess(roadDistances(world), tileIndex(world, 4, 8))).toBe(false);
    // Motorway tiles cannot be zoned either.
    expect(canZone(world, 4, 6)).toBe(false);
  });

  it('refuses to cross a road or rail at the same level, with a reason', () => {
    const world = flatWorld(16);
    applyCommand(world, { type: 'placeRoad', from: at(6, 0), to: at(6, 15) });
    applyCommand(world, { type: 'placeRail', from: at(9, 0), to: at(9, 15) });
    const fromRoad = planNetwork(world, 'motorway', at(6, 4), at(14, 4));
    expect(fromRoad.problem).toBe(
      'Motorways cannot cross a road at the same level: a flyover needs land at both ends',
    );
    const fromRail = planNetwork(world, 'motorway', at(9, 4), at(1, 4));
    expect(fromRail.problem).toBe(
      'Motorways cannot cross a railway at the same level: a flyover needs land at both ends',
    );
    // Across both, with land at the ends: two flyovers, and the road and rail stay underneath.
    applyCommand(world, { type: 'placeMotorway', from: at(1, 4), to: at(14, 4) });
    for (const [x, y] of [
      [6, 4],
      [6, 5],
      [9, 4],
      [9, 5],
    ] as const) {
      const i = tileIndex(world, x, y);
      expect(world.motorway[i]).toBe(1);
      expect(world.bridge[i]).not.toBe(0);
    }
    expect(world.road[tileIndex(world, 6, 4)]).toBe(1);
    expect(world.rail[tileIndex(world, 9, 4)]).toBe(1);
    // Roads cannot be laid on a motorway at ground level either.
    const road = planNetwork(world, 'road', at(3, 4), at(3, 9));
    expect(road.problem).toBe(
      'Roads cannot cross a motorway at the same level: a flyover needs land at both ends',
    );
  });

  it('carries traffic with a higher capacity than a road', () => {
    expect(NETWORK_TYPES.motorway.capacity).toBeGreaterThan(NETWORK_TYPES.road.capacity * 4);
  });

  it('bulldozes, undoes and round-trips through a save, and its Junctions go with it', () => {
    const sim = new Simulation(flatWorld(16));
    sim.execute({ type: 'placeMotorway', from: at(0, 6), to: at(15, 6) });
    sim.execute({ type: 'placeRoad', from: at(4, 0), to: at(4, 5) });
    sim.execute({ type: 'placeJunction', at: at(4, 5) });
    const built = cloneWorld(sim.world);
    expect(hashWorld(deserialiseSave(serialiseSave(sim.world)))).toBe(hashWorld(sim.world));
    sim.execute({ type: 'bulldoze', from: at(3, 6), to: at(5, 7) });
    expect(sim.world.junction[tileIndex(sim.world, 4, 5)]).toBe(0);
    expect(sim.world.road[tileIndex(sim.world, 4, 5)]).toBe(1);
    sim.undo();
    expect(worldsEqual(sim.world, built)).toBe(true);
  });
});

describe('junctions (#49)', () => {
  it('go on a plain road tile beside a ground-level motorway', () => {
    const world = flatWorld(16);
    applyCommand(world, { type: 'placeMotorway', from: at(0, 6), to: at(15, 6) });
    applyCommand(world, { type: 'placeRoad', from: at(4, 0), to: at(4, 5) });
    applyCommand(world, { type: 'placeRoad', from: at(10, 0), to: at(10, 3) });
    expect(junctionProblem(world, 4, 5)).toBeNull();
    expect(junctionProblem(world, 4, 4)).toBe('Junctions go on a road beside a motorway');
    expect(junctionProblem(world, 10, 3)).toBe('Junctions go on a road beside a motorway');
    expect(junctionProblem(world, 7, 3)).toBe('Junctions go on a road beside a motorway');
    const patch = applyCommand(world, { type: 'placeJunction', at: at(4, 5) });
    expect(patch.indices).toEqual([tileIndex(world, 4, 5)]);
    expect(junctionProblem(world, 4, 5)).toBe('There is already a junction here');
    // A Junction tile cannot become a Level crossing.
    expect(planNetwork(world, 'rail', at(2, 5), at(4, 5)).tiles.at(-1)?.valid).toBe(false);
  });

  it('are refused by the sim when the rules fail', () => {
    const world = flatWorld(8);
    const command: Command = { type: 'placeJunction', at: at(3, 3) };
    expect(applyCommand(world, command).indices).toHaveLength(0);
  });

  it('let a city grow normally beside a motorway through its roads', () => {
    const sim = new Simulation(flatWorld(16));
    sim.execute({ type: 'placeMotorway', from: at(0, 12), to: at(15, 12) });
    runMonths(sim, 1);
    expect(sim.world.traffic.every((v) => v === 0)).toBe(true);
  });
});
