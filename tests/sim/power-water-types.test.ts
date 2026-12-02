import { describe, expect, it } from 'vitest';
import {
  POWER_PLANT_IDS,
  POWER_PLANT_TYPES,
  WATER_PUMP_IDS,
  WATER_PUMP_TYPES,
} from '../../src/data/utilities';
import { validateUtilityTypes } from '../../src/data/validate';
import { applyCommand, placementProblem } from '../../src/sim/commands';
import {
  costOf,
  footprintOf,
  isPowerPlantKind,
  isWaterPumpKind,
  PLACEABLE_KINDS,
  powerPlantTypeOf,
  waterPumpTypeOf,
} from '../../src/sim/placeables';
import { cityTotals } from '../../src/sim/systems/buildings';
import { forEachSource, type LayerSource } from '../../src/sim/systems/layers';
import { updateUtilities } from '../../src/sim/systems/utilities';
import { BuildingKind, GameMode, tileIndex, type World } from '../../src/sim/world';
import { addLot, addWater, flatWorld } from './helpers';

const at = (world: World, x: number, y: number) => tileIndex(world, x, y);

/** A Sandbox world, so population unlocks do not get in the way of placement rules. */
function sandbox(size = 32): World {
  const world = flatWorld(size);
  world.mode = GameMode.Sandbox;
  return world;
}

describe('power plant and water pump types', () => {
  it('are valid data, and the schema check catches bad values', () => {
    expect(validateUtilityTypes()).toEqual([]);
    const bad = {
      ...POWER_PLANT_TYPES,
      windTurbine: { ...POWER_PLANT_TYPES.windTurbine, capacity: 0 },
    };
    expect(validateUtilityTypes(bad)).toEqual([
      'powerPlants.windTurbine.capacity must be a whole number from 1 up, got 0',
    ]);
  });

  it('gives every type its own Building kind, footprint and price', () => {
    expect(POWER_PLANT_IDS).toHaveLength(14);
    expect(WATER_PUMP_IDS).toHaveLength(9);
    const kinds = new Set<number>();
    for (const id of POWER_PLANT_IDS) {
      const kind = PLACEABLE_KINDS[id];
      kinds.add(kind);
      expect(isPowerPlantKind(kind)).toBe(true);
      expect(isWaterPumpKind(kind)).toBe(false);
      expect(powerPlantTypeOf(kind)).toBe(POWER_PLANT_TYPES[id]);
      expect(footprintOf(id)).toEqual(POWER_PLANT_TYPES[id].footprint);
      expect(costOf(id)).toBe(POWER_PLANT_TYPES[id].cost);
    }
    for (const id of WATER_PUMP_IDS) {
      const kind = PLACEABLE_KINDS[id];
      kinds.add(kind);
      expect(isWaterPumpKind(kind)).toBe(true);
      expect(waterPumpTypeOf(kind)).toBe(WATER_PUMP_TYPES[id]);
      expect(footprintOf(id)).toEqual(WATER_PUMP_TYPES[id].footprint);
      expect(costOf(id)).toBe(WATER_PUMP_TYPES[id].cost);
    }
    expect(kinds.size).toBe(POWER_PLANT_IDS.length + WATER_PUMP_IDS.length);
    // The originals keep their kinds, so old saves load unchanged.
    expect(PLACEABLE_KINDS.powerPlant).toBe(BuildingKind.PowerPlant);
    expect(PLACEABLE_KINDS.waterPump).toBe(BuildingKind.WaterPump);
  });
});

describe('placing power plants', () => {
  it('puts every plant on open flat land, and the riverside ones only beside water', () => {
    for (const id of POWER_PLANT_IDS) {
      const world = sandbox();
      const plant = POWER_PLANT_TYPES[id];
      const inland = placementProblem(world, id, { x: 10, y: 10 });
      if (plant.nearWater) expect(inland, id).toMatch(/must be next to water$/);
      else expect(inland, id).toBeNull();
      // Water along the west edge of the footprint: every plant may go there.
      addWater(world, 9, 0, 9, 31);
      expect(placementProblem(world, id, { x: 10, y: 10 }), id).toBeNull();
    }
  });

  it('locks the big plants until the city is large enough', () => {
    const world = flatWorld(32);
    addWater(world, 9, 0, 9, 31);
    expect(placementProblem(world, 'nuclearPowerStation', { x: 10, y: 10 }, 0)).toMatch(
      /^Unlocks at/,
    );
    expect(
      placementProblem(
        world,
        'nuclearPowerStation',
        { x: 10, y: 10 },
        POWER_PLANT_TYPES.nuclearPowerStation.unlockPopulation,
      ),
    ).toBeNull();
    expect(placementProblem(world, 'windTurbine', { x: 20, y: 20 }, 0)).toBeNull();
  });

  it('supplies its own capacity, and plants on one network add up', () => {
    const world = sandbox();
    applyCommand(world, { type: 'placeBuilding', kind: 'windFarm', at: { x: 0, y: 0 } });
    applyCommand(world, { type: 'placePowerLine', from: { x: 3, y: 0 }, to: { x: 6, y: 0 } });
    applyCommand(world, { type: 'placeBuilding', kind: 'solarFarm', at: { x: 7, y: 0 } });
    const stats = updateUtilities(world);
    expect(stats.power.supply).toBe(
      POWER_PLANT_TYPES.windFarm.capacity + POWER_PLANT_TYPES.solarFarm.capacity,
    );
    expect(world.powered[at(world, 5, 0)]).toBe(1);
  });

  it('pollutes by type: coal and gas do, wind and nuclear do not', () => {
    const world = sandbox();
    addLot(world, 0, 0, 2, BuildingKind.PowerPlant);
    addLot(world, 10, 0, 1, BuildingKind.WindTurbine);
    const sources: LayerSource[] = [];
    forEachSource(world, (s) => sources.push(s), { congestion: false });
    const pollution = sources.filter((s) => s.target === 'pollution');
    expect(pollution).toHaveLength(1);
    expect(pollution[0]).toMatchObject({
      label: 'Coal power station',
      amount: POWER_PLANT_TYPES.powerPlant.pollution,
      range: POWER_PLANT_TYPES.powerPlant.pollutionRange,
    });
  });

  it('charges each type its own upkeep under utilities', () => {
    const world = sandbox();
    applyCommand(world, { type: 'placeBuilding', kind: 'windTurbine', at: { x: 0, y: 0 } });
    applyCommand(world, { type: 'placeBuilding', kind: 'dieselGenerator', at: { x: 4, y: 0 } });
    const totals = cityTotals(world);
    expect(totals.buildings.powerPlants).toBe(2);
    expect(totals.budget.expenses.utilities).toBe(
      POWER_PLANT_TYPES.windTurbine.upkeep + POWER_PLANT_TYPES.dieselGenerator.upkeep,
    );
  });
});

describe('placing water pumps', () => {
  it('lets ground pumps go anywhere touching a road, but surface pumps only beside water', () => {
    for (const id of WATER_PUMP_IDS) {
      const world = sandbox();
      const pump = WATER_PUMP_TYPES[id];
      const { w } = pump.footprint;
      applyCommand(world, {
        type: 'placeRoad',
        from: { x: 10 + w, y: 0 },
        to: { x: 10 + w, y: 31 },
      });
      const inland = placementProblem(world, id, { x: 10, y: 10 });
      if (pump.source === 'surface') expect(inland, id).toBe('Water pumps must be next to water');
      else expect(inland, id).toBeNull();
      addWater(world, 9, 0, 9, 31);
      expect(placementProblem(world, id, { x: 10, y: 10 }), id).toBeNull();
    }
  });

  it('still needs a road or a water pipe', () => {
    const world = sandbox();
    expect(placementProblem(world, 'boreholePump', { x: 10, y: 10 })).toBe(
      'Water pumps must touch a road or a water pipe',
    );
  });

  it('a ground pump feeds the road it touches with its own capacity', () => {
    const world = sandbox();
    applyCommand(world, { type: 'placeRoad', from: { x: 11, y: 0 }, to: { x: 11, y: 20 } });
    applyCommand(world, { type: 'placeBuilding', kind: 'waterTower', at: { x: 10, y: 5 } });
    const home = addLot(world, 12, 15, 1, BuildingKind.Residential);
    const stats = updateUtilities(world);
    expect(stats.water.supply).toBe(WATER_PUMP_TYPES.waterTower.capacity);
    expect(world.watered[home]).toBe(1);
  });

  it('a large surface pump counts water beside any of its edges', () => {
    const world = sandbox();
    // Water touches only the far corner tile's east side; the road runs along the north edge.
    addWater(world, 13, 12, 13, 12);
    applyCommand(world, { type: 'placeRoad', from: { x: 10, y: 9 }, to: { x: 14, y: 9 } });
    expect(placementProblem(world, 'treatmentWorks', { x: 10, y: 10 })).toBeNull();
    applyCommand(world, { type: 'placeBuilding', kind: 'treatmentWorks', at: { x: 10, y: 10 } });
    const home = addLot(world, 15, 7, 1, BuildingKind.Residential);
    const stats = updateUtilities(world);
    expect(stats.water.supply).toBe(WATER_PUMP_TYPES.treatmentWorks.capacity);
    expect(world.watered[home]).toBe(1);
  });
});
