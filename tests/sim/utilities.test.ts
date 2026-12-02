import { POWER_PLANT_TYPES, WATER_PUMP_TYPES } from '../../src/data/utilities';
import { describe, expect, it } from 'vitest';
import { ROAD_ACCESS_RANGE } from '../../src/sim/balance';
import {
  applyCommand,
  canPlaceBuilding,
  canPlacePowerLine,
  isCommand,
  placementProblem,
} from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { powerUse, waterUse } from '../../src/sim/systems/buildings';
import { growBuildings, growthRng } from '../../src/sim/systems/growth';
import { roadDistances, updateUtilities } from '../../src/sim/systems/utilities';
import {
  BuildingKind,
  cloneWorld,
  tileIndex,
  worldsEqual,
  Zone,
  type World,
} from '../../src/sim/world';
import { addLot, addWater, flatWorld } from './helpers';

const at = (world: World, x: number, y: number) => tileIndex(world, x, y);

describe('power network (#28)', () => {
  it('places power lines like roads, sharing tiles with roads but not with water or Buildings', () => {
    const world = flatWorld(10);
    addWater(world, 0, 5, 9, 5);
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 2 }, to: { x: 9, y: 2 } });
    addLot(world, 6, 7, 2, BuildingKind.PowerPlant);
    const patch = applyCommand(world, {
      type: 'placePowerLine',
      from: { x: 3, y: 0 },
      to: { x: 3, y: 9 },
    });
    expect(world.powerLine[at(world, 3, 2)]).toBe(1);
    expect(world.road[at(world, 3, 2)]).toBe(1);
    expect(world.powerLine[at(world, 3, 5)]).toBe(0);
    expect(patch.indices).toHaveLength(9);
    expect(canPlacePowerLine(world, 6, 7)).toBe(false);
    expect(isCommand({ type: 'placePowerLine', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } })).toBe(
      true,
    );
  });

  it('places a 2x2 power plant on open land only, undoably', () => {
    const sim = new Simulation(flatWorld(10));
    addWater(sim.world, 0, 0, 9, 0);
    expect(canPlaceBuilding(sim.world, 'powerPlant', { x: 3, y: 0 })).toBe(false);
    expect(canPlaceBuilding(sim.world, 'powerPlant', { x: 9, y: 4 })).toBe(false); // off the map
    const before = cloneWorld(sim.world);
    const patch = sim.execute({ type: 'placeBuilding', kind: 'powerPlant', at: { x: 3, y: 3 } });
    expect(patch.indices).toHaveLength(4);
    const origin = at(sim.world, 3, 3);
    for (const [x, y] of [
      [3, 3],
      [4, 3],
      [3, 4],
      [4, 4],
    ] as const) {
      expect(sim.world.building[at(sim.world, x, y)]).toBe(BuildingKind.PowerPlant);
      expect(sim.world.lot[at(sim.world, x, y)]).toBe(origin + 1);
    }
    expect(placementProblem(sim.world, 'powerPlant', { x: 4, y: 4 })).toMatch(/already built/);
    sim.undo();
    expect(worldsEqual(sim.world, before)).toBe(true);
  });

  it('conducts from plants through power lines and through adjacent Buildings', () => {
    const world = flatWorld(16);
    addLot(world, 0, 0, 2, BuildingKind.PowerPlant);
    applyCommand(world, { type: 'placePowerLine', from: { x: 2, y: 0 }, to: { x: 6, y: 0 } });
    const a = addLot(world, 7, 0, 1, BuildingKind.Residential); // touches the line
    const b = addLot(world, 8, 0, 2, BuildingKind.Residential); // touches a
    const c = addLot(world, 10, 1, 1, BuildingKind.Industrial); // touches b
    const isolated = addLot(world, 14, 14, 1, BuildingKind.Residential);
    updateUtilities(world);
    expect(world.powered[a]).toBe(1);
    expect(world.powered[b]).toBe(1);
    expect(world.powered[at(world, 9, 1)]).toBe(1); // every tile of the Lot
    expect(world.powered[c]).toBe(1);
    expect(world.powered[isolated]).toBe(0);
    expect(world.powered[at(world, 4, 0)]).toBe(1); // energised line
    // Coverage: an empty tile next to the network could grow a powered Building.
    expect(world.powered[at(world, 7, 1)]).toBe(1);
    expect(world.powered[at(world, 12, 12)]).toBe(0);
  });

  it('a power line not connected to any plant carries no power', () => {
    const world = flatWorld(10);
    applyCommand(world, { type: 'placePowerLine', from: { x: 0, y: 0 }, to: { x: 5, y: 0 } });
    const home = addLot(world, 6, 0, 1, BuildingKind.Residential);
    const stats = updateUtilities(world);
    expect(world.powered[home]).toBe(0);
    expect(world.powered[at(world, 2, 0)]).toBe(0);
    expect(stats.power).toEqual({
      supply: 0,
      demand: powerUse(BuildingKind.Residential, 1),
      unserved: 1,
    });
  });

  it('brownouts: supply versus demand leaves the furthest Buildings unpowered', () => {
    const world = flatWorld(64);
    addLot(world, 0, 0, 2, BuildingKind.PowerPlant);
    applyCommand(world, { type: 'placePowerLine', from: { x: 2, y: 0 }, to: { x: 2, y: 63 } });
    // A column of 3x3 industry next to the line, each using 36 units: 400 powers 11 of them.
    const use = powerUse(BuildingKind.Industrial, 3);
    const lots: number[] = [];
    for (let y = 0; y + 3 <= 63; y += 3) lots.push(addLot(world, 3, y, 3, BuildingKind.Industrial));
    const stats = updateUtilities(world);
    const served = Math.floor(POWER_PLANT_TYPES.powerPlant.capacity / use);
    expect(lots.length).toBeGreaterThan(served);
    const powered = lots.map((o) => world.powered[o]);
    expect(powered.filter((p) => p === 1)).toHaveLength(served);
    // Nearest the plant first.
    expect(powered.slice(0, served).every((p) => p === 1)).toBe(true);
    expect(powered.slice(served).every((p) => p === 0)).toBe(true);
    expect(stats.power.supply).toBe(POWER_PLANT_TYPES.powerPlant.capacity);
    expect(stats.power.demand).toBe(lots.length * use);
    expect(stats.power.unserved).toBe(lots.length - served);

    // A second plant on the same network ends the brownout.
    addLot(world, 0, 40, 2, BuildingKind.PowerPlant);
    updateUtilities(world);
    expect(lots.every((o) => world.powered[o] === 1)).toBe(true);
  });

  it('an unpowered Building does not pass power on to its neighbours', () => {
    const world = flatWorld(40);
    addLot(world, 0, 0, 2, BuildingKind.PowerPlant);
    // A chain of 3x3 industry (36 each) along the plant's row: 11 fit in 400, the 12th does not,
    // and the small home beyond it is reachable only through that dark Building.
    const chain: number[] = [];
    for (let i = 0; i < 12; i++)
      chain.push(addLot(world, 2 + i * 3, 0, 3, BuildingKind.Industrial));
    const beyond = addLot(world, 38, 0, 1, BuildingKind.Residential);
    updateUtilities(world);
    expect(chain.slice(0, 11).every((o) => world.powered[o] === 1)).toBe(true);
    expect(world.powered[chain[11]!]).toBe(0);
    // Enough supply is left for the home (4 units), but power cannot reach it.
    expect(world.powered[beyond]).toBe(0);
    // A power line around the dark Building reconnects it.
    applyCommand(world, { type: 'placePowerLine', from: { x: 34, y: 3 }, to: { x: 38, y: 3 } });
    applyCommand(world, { type: 'placePowerLine', from: { x: 38, y: 1 }, to: { x: 38, y: 3 } });
    updateUtilities(world);
    expect(world.powered[beyond]).toBe(1);
  });

  it('unpowered Buildings do not grow', () => {
    const world = flatWorld(20);
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 5 }, to: { x: 19, y: 5 } });
    applyCommand(world, {
      type: 'paintZone',
      from: { x: 0, y: 6 },
      to: { x: 19, y: 8 },
      zone: Zone.Residential,
    });
    world.watered.fill(1);
    world.demand.residential = 100;
    world.powered.fill(0);
    expect(
      growBuildings(world, growthRng(world, 1), roadDistances(world), new Set())[Zone.Residential],
    ).toBe(0);
  });

  it('reports which tiles changed service, for worker diffs', () => {
    const world = flatWorld(8);
    addLot(world, 0, 0, 2, BuildingKind.PowerPlant);
    const changed = new Set<number>();
    updateUtilities(world, changed);
    expect(changed.has(at(world, 0, 0))).toBe(true);
    const again = new Set<number>();
    updateUtilities(world, again);
    expect(again.size).toBe(0);
  });
});

describe('water network (#29)', () => {
  function shore(): World {
    const world = flatWorld(24);
    addWater(world, 0, 0, 1, 23);
    return world;
  }

  it('validates pump placement: next to water and touching a road', () => {
    const world = shore();
    expect(placementProblem(world, 'waterPump', { x: 2, y: 5 })).toBe(
      'Water pumps must touch a road or a water pipe',
    );
    applyCommand(world, { type: 'placeRoad', from: { x: 3, y: 0 }, to: { x: 3, y: 23 } });
    expect(placementProblem(world, 'waterPump', { x: 2, y: 5 })).toBeNull();
    expect(placementProblem(world, 'waterPump', { x: 4, y: 5 })).toBe(
      'Water pumps must be next to water',
    );
    expect(placementProblem(world, 'waterPump', { x: 1, y: 5 })).toBe('Cannot build on water');
    // Invalid placements change nothing.
    expect(
      applyCommand(world, { type: 'placeBuilding', kind: 'waterPump', at: { x: 4, y: 5 } }).indices,
    ).toHaveLength(0);
    expect(
      applyCommand(world, { type: 'placeBuilding', kind: 'waterPump', at: { x: 2, y: 5 } }).indices,
    ).toHaveLength(1);
    expect(world.building[at(world, 2, 5)]).toBe(BuildingKind.WaterPump);
    expect(isCommand({ type: 'placeBuilding', kind: 'waterPump', at: { x: 2, y: 5 } })).toBe(true);
    expect(isCommand({ type: 'placeBuilding', kind: 'castle', at: { x: 2, y: 5 } })).toBe(false);
  });

  it('coverage follows the connected road network, with no pipes', () => {
    const world = shore();
    applyCommand(world, { type: 'placeRoad', from: { x: 3, y: 0 }, to: { x: 3, y: 10 } });
    applyCommand(world, { type: 'placeRoad', from: { x: 3, y: 10 }, to: { x: 20, y: 10 } });
    applyCommand(world, { type: 'placeRoad', from: { x: 3, y: 20 }, to: { x: 20, y: 20 } }); // separate
    applyCommand(world, { type: 'placeBuilding', kind: 'waterPump', at: { x: 2, y: 5 } });
    updateUtilities(world);
    expect(world.watered[at(world, 18, 10)]).toBe(1); // a connected road
    expect(world.watered[at(world, 18, 10 + ROAD_ACCESS_RANGE)]).toBe(1); // within range of it
    expect(world.watered[at(world, 18, 10 + ROAD_ACCESS_RANGE + 1)]).toBe(0); // out of range
    expect(world.watered[at(world, 18, 20)]).toBe(0); // a road not connected to the pump
    expect(world.watered[at(world, 18, 21)]).toBe(0);

    // Joining the second road to the network brings water to it.
    applyCommand(world, { type: 'placeRoad', from: { x: 20, y: 10 }, to: { x: 20, y: 20 } });
    updateUtilities(world);
    expect(world.watered[at(world, 18, 21)]).toBe(1);
  });

  it('a pump that no longer touches a road supplies nothing', () => {
    const world = shore();
    applyCommand(world, { type: 'placeRoad', from: { x: 3, y: 0 }, to: { x: 3, y: 10 } });
    applyCommand(world, { type: 'placeBuilding', kind: 'waterPump', at: { x: 2, y: 5 } });
    applyCommand(world, { type: 'bulldoze', from: { x: 3, y: 5 }, to: { x: 3, y: 5 } });
    applyCommand(world, { type: 'bulldoze', from: { x: 3, y: 0 }, to: { x: 3, y: 4 } });
    updateUtilities(world);
    expect(world.watered[at(world, 3, 8)]).toBe(0);
  });

  it('capacity is enforced, as for power', () => {
    const world = shore();
    applyCommand(world, { type: 'placeRoad', from: { x: 3, y: 0 }, to: { x: 3, y: 23 } });
    applyCommand(world, { type: 'placeBuilding', kind: 'waterPump', at: { x: 2, y: 5 } });
    applyCommand(world, { type: 'placeRoad', from: { x: 3, y: 12 }, to: { x: 23, y: 12 } });
    const use = waterUse(BuildingKind.Residential, 3);
    const lots: number[] = [];
    for (const y of [0, 3, 6]) lots.push(addLot(world, 4, y, 3, BuildingKind.Residential));
    for (const x of [4, 7, 10, 13, 16, 19]) {
      lots.push(addLot(world, x, 9, 3, BuildingKind.Residential));
      lots.push(addLot(world, x, 13, 3, BuildingKind.Residential));
    }
    expect(lots.length * use).toBeGreaterThan(WATER_PUMP_TYPES.waterPump.capacity);
    const stats = updateUtilities(world);
    const served = lots.filter((o) => world.watered[o] === 1).length;
    expect(served).toBe(Math.floor(WATER_PUMP_TYPES.waterPump.capacity / use));
    expect(stats.water.unserved).toBe(lots.length - served);
    // Only a little spare capacity is left over for new growth.
    expect(WATER_PUMP_TYPES.waterPump.capacity - served * use).toBeLessThan(use);

    // A second pump doubles the supply.
    applyCommand(world, { type: 'placeBuilding', kind: 'waterPump', at: { x: 2, y: 15 } });
    const more = updateUtilities(world);
    expect(more.water.supply).toBe(2 * WATER_PUMP_TYPES.waterPump.capacity);
    expect(lots.every((o) => world.watered[o] === 1)).toBe(true);
  });

  it('Buildings without water do not grow', () => {
    const world = flatWorld(20);
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 5 }, to: { x: 19, y: 5 } });
    applyCommand(world, {
      type: 'paintZone',
      from: { x: 0, y: 6 },
      to: { x: 19, y: 8 },
      zone: Zone.Commercial,
    });
    world.powered.fill(1);
    world.watered.fill(0);
    world.demand.commercial = 100;
    expect(
      growBuildings(world, growthRng(world, 1), roadDistances(world), new Set())[Zone.Commercial],
    ).toBe(0);
  });

  it('a pump touching two road networks joins them', () => {
    const world = shore();
    // Two separate roads that both touch the pump at (2, 5).
    applyCommand(world, { type: 'placeRoad', from: { x: 2, y: 4 }, to: { x: 20, y: 4 } });
    applyCommand(world, { type: 'placeRoad', from: { x: 2, y: 6 }, to: { x: 20, y: 6 } });
    applyCommand(world, { type: 'placeBuilding', kind: 'waterPump', at: { x: 2, y: 5 } });
    updateUtilities(world);
    expect(world.watered[at(world, 20, 4)]).toBe(1);
    expect(world.watered[at(world, 20, 6)]).toBe(1);
  });
});

describe('coverage needs spare capacity', () => {
  it('a fully used network offers no Coverage for new growth', () => {
    const world = flatWorld(40);
    addLot(world, 0, 0, 2, BuildingKind.PowerPlant);
    applyCommand(world, { type: 'placePowerLine', from: { x: 2, y: 0 }, to: { x: 39, y: 0 } });
    // 3x3 industry uses 36; residential 1x1 uses 2. 11 x 36 + 2 x 2 = 400 exactly.
    for (let i = 0; i < 11; i++) addLot(world, 3 + i * 3, 1, 3, BuildingKind.Industrial);
    addLot(world, 36, 1, 1, BuildingKind.Residential);
    addLot(world, 37, 1, 1, BuildingKind.Residential);
    const stats = updateUtilities(world);
    expect(stats.power.demand).toBe(POWER_PLANT_TYPES.powerPlant.capacity);
    expect(stats.power.unserved).toBe(0);
    expect(world.powered[at(world, 39, 1)]).toBe(0); // next to the line, but nothing to spare
  });
});
