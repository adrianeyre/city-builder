import { POWER_PLANT_TYPES } from '../../src/data/utilities';
import { describe, expect, it } from 'vitest';
import { COSTS, MAINTENANCE } from '../../src/sim/balance';
import {
  applyCommand,
  commandCost,
  isCommand,
  placementProblem,
  undergroundProblem,
} from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { networkCosts } from '../../src/sim/systems/buildings';
import { updateUtilities } from '../../src/sim/systems/utilities';
import { migrateSave, loadWorld, saveWorld } from '../../src/save/snapshot';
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

describe('underground water pipes (ADR-0011)', () => {
  it('lays pipes under anything, charges per new tile and undoes exactly', () => {
    const sim = new Simulation(flatWorld(12));
    const world = sim.world;
    addWater(world, 0, 4, 11, 4);
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 2 }, to: { x: 11, y: 2 } });
    addLot(world, 5, 6, 1, BuildingKind.Residential);
    const before = cloneWorld(world);
    const command = { type: 'placeWaterPipe', from: { x: 5, y: 0 }, to: { x: 5, y: 11 } } as const;
    expect(commandCost(world, command)).toBe(12 * COSTS.waterPipePerTile);
    const funds = world.funds;
    sim.execute(command);
    expect(world.funds).toBe(funds - 12 * COSTS.waterPipePerTile);
    // Under a road, under water and under a Building, leaving each as it was.
    expect(world.waterPipe[at(world, 5, 2)]).toBe(1);
    expect(world.road[at(world, 5, 2)]).toBe(1);
    expect(world.waterPipe[at(world, 5, 4)]).toBe(1);
    expect(world.waterPipe[at(world, 5, 6)]).toBe(1);
    expect(world.building[at(world, 5, 6)]).toBe(BuildingKind.Residential);
    // A second pass costs nothing more.
    expect(commandCost(world, command)).toBe(0);
    expect(undergroundProblem(world, 'placeWaterPipe', 5, 3)).toBe('A water pipe is already here');
    sim.undo();
    expect(worldsEqual(world, before)).toBe(true);
  });

  it('feeds water from a pump to a road network that does not touch it', () => {
    const world = flatWorld(24);
    addWater(world, 0, 0, 1, 23);
    // A pump on the shore with only a pipe beside it, and a town road far inland.
    applyCommand(world, { type: 'placeWaterPipe', from: { x: 3, y: 5 }, to: { x: 15, y: 5 } });
    expect(placementProblem(world, 'waterPump', { x: 2, y: 5 })).toBeNull();
    applyCommand(world, { type: 'placeBuilding', kind: 'waterPump', at: { x: 2, y: 5 } });
    applyCommand(world, { type: 'placeRoad', from: { x: 16, y: 0 }, to: { x: 16, y: 23 } });
    const home = addLot(world, 18, 20, 1, BuildingKind.Residential);
    updateUtilities(world);
    expect(world.watered[home]).toBe(1);

    // Without the pipe, the town is dry.
    applyCommand(world, {
      type: 'bulldoze',
      from: { x: 10, y: 5 },
      to: { x: 10, y: 5 },
      underground: true,
    });
    updateUtilities(world);
    expect(world.watered[home]).toBe(0);
  });

  it('lets a pump sit on a pipe with no road', () => {
    const world = flatWorld(12);
    addWater(world, 0, 0, 0, 11);
    expect(placementProblem(world, 'waterPump', { x: 1, y: 3 })).toBe(
      'Water pumps must touch a road or a water pipe',
    );
    applyCommand(world, { type: 'placeWaterPipe', from: { x: 1, y: 3 }, to: { x: 1, y: 3 } });
    expect(placementProblem(world, 'waterPump', { x: 1, y: 3 })).toBeNull();
  });
});

describe('underground power cables (ADR-0011)', () => {
  it('conducts from a plant across zoned land without taking surface room', () => {
    const world = flatWorld(16);
    addLot(world, 0, 0, 2, BuildingKind.PowerPlant);
    applyCommand(world, {
      type: 'paintZone',
      from: { x: 4, y: 0 },
      to: { x: 10, y: 3 },
      zone: Zone.Residential,
    });
    applyCommand(world, { type: 'placePowerCable', from: { x: 2, y: 0 }, to: { x: 12, y: 0 } });
    // The zone stays painted over the cable, and the far end is live.
    expect(world.zone[at(world, 6, 0)]).toBe(Zone.Residential);
    expect(world.powerCable[at(world, 6, 0)]).toBe(1);
    const far = addLot(world, 13, 0, 1, BuildingKind.Residential);
    updateUtilities(world);
    expect(world.powered[far]).toBe(1);
    // Empty zoned land on and beside the cable has power Coverage.
    expect(world.powered[at(world, 6, 0)]).toBe(1);
    expect(world.powered[at(world, 6, 1)]).toBe(1);
    expect(world.powered[at(world, 6, 3)]).toBe(0);
  });

  it('passes power on under a Building that has none', () => {
    const world = flatWorld(16);
    addLot(world, 0, 0, 2, BuildingKind.PowerPlant);
    // A Building in a flood has no power; the cable under it still carries power past it.
    applyCommand(world, { type: 'placePowerCable', from: { x: 2, y: 0 }, to: { x: 6, y: 0 } });
    const dark = addLot(world, 4, 0, 1, BuildingKind.Residential);
    world.flood[dark] = 1;
    const far = addLot(world, 7, 0, 1, BuildingKind.Residential);
    updateUtilities(world);
    expect(world.powered[dark]).toBe(0);
    expect(world.powered[far]).toBe(1);
  });

  it('shares supply with the rest of the network', () => {
    const world = flatWorld(40);
    addLot(world, 0, 0, 2, BuildingKind.PowerPlant);
    applyCommand(world, { type: 'placePowerCable', from: { x: 2, y: 0 }, to: { x: 39, y: 0 } });
    // More demand along the cable than one plant supplies: 12 Lots of 3x3 industry.
    const homes: number[] = [];
    for (let x = 2; x + 3 <= 40; x += 3)
      homes.push(addLot(world, x, 1, 3, BuildingKind.Industrial));
    const stats = updateUtilities(world);
    expect(stats.power.supply).toBe(POWER_PLANT_TYPES.powerPlant.capacity);
    expect(homes.filter((h) => world.powered[h] === 1).length).toBeLessThan(homes.length);
  });
});

describe('the underground on the surface and in saves', () => {
  it('surface bulldozing leaves pipes and cables, underground bulldozing clears only them', () => {
    const world = flatWorld(8);
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 2 }, to: { x: 7, y: 2 } });
    applyCommand(world, { type: 'placeWaterPipe', from: { x: 3, y: 0 }, to: { x: 3, y: 7 } });
    applyCommand(world, { type: 'placePowerCable', from: { x: 0, y: 3 }, to: { x: 7, y: 3 } });
    applyCommand(world, { type: 'bulldoze', from: { x: 0, y: 0 }, to: { x: 7, y: 7 } });
    expect(world.road[at(world, 3, 2)]).toBe(0);
    expect(world.waterPipe[at(world, 3, 2)]).toBe(1);
    expect(world.powerCable[at(world, 5, 3)]).toBe(1);

    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 2 }, to: { x: 7, y: 2 } });
    const cost = commandCost(world, {
      type: 'bulldoze',
      from: { x: 0, y: 0 },
      to: { x: 7, y: 7 },
      underground: true,
    });
    // Eight pipe tiles and eight cable tiles, one of them shared.
    expect(cost).toBe(15 * COSTS.clearPerTile);
    applyCommand(world, {
      type: 'bulldoze',
      from: { x: 0, y: 0 },
      to: { x: 7, y: 7 },
      underground: true,
    });
    expect(world.waterPipe.some((v) => v === 1)).toBe(false);
    expect(world.powerCable.some((v) => v === 1)).toBe(false);
    expect(world.road[at(world, 3, 2)]).toBe(1);
  });

  it('costs upkeep each Month', () => {
    const world = flatWorld(8);
    const base = networkCosts(world).powerLines;
    applyCommand(world, { type: 'placeWaterPipe', from: { x: 0, y: 0 }, to: { x: 3, y: 0 } });
    applyCommand(world, { type: 'placePowerCable', from: { x: 0, y: 1 }, to: { x: 1, y: 1 } });
    expect(networkCosts(world).powerLines - base).toBe(
      4 * MAINTENANCE.waterPipePerTile + 2 * MAINTENANCE.powerCablePerTile,
    );
  });

  it('checks the new Commands at the worker boundary', () => {
    expect(isCommand({ type: 'placeWaterPipe', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } })).toBe(
      true,
    );
    expect(isCommand({ type: 'placePowerCable', from: { x: 1, y: 1 } })).toBe(false);
    expect(
      isCommand({ type: 'bulldoze', from: { x: 1, y: 1 }, to: { x: 1, y: 1 }, underground: 1 }),
    ).toBe(false);
  });

  it('saves pipes and cables, and loads an older save with none', () => {
    const world = flatWorld(8);
    applyCommand(world, { type: 'placeWaterPipe', from: { x: 0, y: 0 }, to: { x: 3, y: 0 } });
    applyCommand(world, { type: 'placePowerCable', from: { x: 0, y: 1 }, to: { x: 1, y: 1 } });
    const loaded = loadWorld(saveWorld(world));
    expect(worldsEqual(loaded, world)).toBe(true);

    const save = saveWorld(flatWorld(8));
    const layers: Record<string, string> = { ...save.layers };
    delete layers['waterPipe'];
    delete layers['powerCable'];
    const migrated = migrateSave({ ...save, version: 4, layers });
    const old = loadWorld(migrated);
    expect(old.waterPipe.every((v) => v === 0)).toBe(true);
    expect(old.powerCable.every((v) => v === 0)).toBe(true);
  });
});
