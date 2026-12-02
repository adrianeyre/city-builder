/** Layers that shape the city: happiness, crime, land value and pollution feed growth (#76). */
import { describe, expect, it } from 'vitest';
import { DEMAND, GROWTH } from '../../src/sim/balance';
import { applyCommand } from '../../src/sim/commands';
import { cityTotals } from '../../src/sim/systems/buildings';
import { happinessDemand, targetDemand } from '../../src/sim/systems/demand';
import {
  abandonChance,
  decayBuildings,
  goodToGrow,
  growBuildings,
  growthRng,
} from '../../src/sim/systems/growth';
import { updateLayers } from '../../src/sim/systems/layers';
import { updateServices } from '../../src/sim/systems/services';
import { roadDistances } from '../../src/sim/systems/utilities';
import { BuildingKind, lotTiles, tileIndex, Zone, type World } from '../../src/sim/world';
import { addLot, flatWorld } from './helpers';

const at = (x: number, y: number) => ({ x, y });

describe('happiness and residential Demand (#76)', () => {
  it('unhappy residents lower residential Demand, happy ones raise it', () => {
    const inputs = { population: 100, jobs: 50, commercialJobs: 20 };
    const neutral = targetDemand({ ...inputs, residentHappiness: DEMAND.neutralHappiness });
    const sad = targetDemand({ ...inputs, residentHappiness: 10 });
    const glad = targetDemand({ ...inputs, residentHappiness: 90 });
    expect(sad.residential).toBeLessThan(neutral.residential);
    expect(glad.residential).toBeGreaterThan(neutral.residential);
    expect(sad.commercial).toBe(neutral.commercial);
    expect(happinessDemand(DEMAND.neutralHappiness)).toBe(0);
  });

  it('averages happiness over residents', () => {
    const world = flatWorld(16);
    const a = addLot(world, 0, 0, 1, BuildingKind.Residential);
    const b = addLot(world, 4, 0, 3, BuildingKind.Residential);
    world.level[a] = 1;
    for (let i = 0; i < world.level.length; i++) if (world.lot[i] === b + 1) world.level[i] = 1;
    world.happiness[a] = 10;
    world.happiness[b] = 90;
    // 10 residents at 10 and 90 at 90.
    expect(cityTotals(world).residentHappiness).toBe(Math.floor((10 * 10 + 90 * 90) / 100));
    expect(cityTotals(flatWorld(4)).residentHappiness).toBe(DEMAND.neutralHappiness);
  });
});

describe('crime makes Buildings decay (#76)', () => {
  it('raises the chance of abandonment above its threshold', () => {
    expect(abandonChance(0, GROWTH.crimeAbandonThreshold)).toBe(0);
    expect(abandonChance(0, GROWTH.crimeAbandonThreshold + 10)).toBe(
      10 * GROWTH.crimeAbandonChancePerMillePerPoint,
    );
    expect(abandonChance(GROWTH.abandonDemand - 5, 0)).toBe(
      5 * GROWTH.abandonChancePerMillePerPoint,
    );
  });
});

describe('police cover keeps Buildings standing (#76)', () => {
  /** A street of 3x3 homes with power and water, with or without a police station. */
  function street(police: boolean): World {
    const world = flatWorld(48);
    world.funds = 1_000_000;
    applyCommand(world, { type: 'placeRoad', from: at(0, 10), to: at(47, 10) });
    for (let x = 0; x + 3 <= 48; x += 3) {
      const origin = addLot(world, x, 11, 3, BuildingKind.Residential);
      for (const i of lotTiles(world, origin)) world.level[i] = 1;
    }
    if (police)
      applyCommand(world, { type: 'placeBuilding', kind: 'policeStation', at: at(22, 8) });
    world.powered.fill(1);
    world.watered.fill(1);
    world.demand.residential = 0;
    updateServices(world);
    updateLayers(world);
    return world;
  }

  it('lowers crime below the abandonment threshold, so fewer homes are abandoned', () => {
    const unpoliced = street(false);
    const policed = street(true);
    const home = tileIndex(unpoliced, 24, 11);
    expect(unpoliced.crime[home]).toBeGreaterThan(GROWTH.crimeAbandonThreshold);
    expect(policed.crime[home]).toBeLessThanOrEqual(GROWTH.crimeAbandonThreshold);
    const abandoned = (world: World): number => {
      let removed = 0;
      for (let month = 1; month <= 24; month++)
        removed += decayBuildings(world, growthRng(world, month), roadDistances(world), new Set());
      return removed;
    };
    expect(abandoned(unpoliced)).toBeGreaterThan(abandoned(policed));
  });
});

describe('land value and pollution steer growth (#76)', () => {
  it('grows on the highest land value first', () => {
    const world = flatWorld(32);
    applyCommand(world, { type: 'placeRoad', from: at(0, 4), to: at(31, 4) });
    applyCommand(world, {
      type: 'paintZone',
      from: at(0, 5),
      to: at(31, 5),
      zone: Zone.Residential,
    });
    world.powered.fill(1);
    world.watered.fill(1);
    world.demand.residential = 25; // a budget of two Lots
    for (let x = 0; x < 32; x++)
      world.landValue[tileIndex(world, x, 5)] = x === 7 || x === 23 ? 200 : 40;
    growBuildings(world, growthRng(world, 1), roadDistances(world), new Set());
    const grown = [];
    for (let x = 0; x < 32; x++) if (world.building[tileIndex(world, x, 5)]) grown.push(x);
    expect(grown).toEqual([7, 23]);
  });

  it('keeps homes off heavily polluted tiles, but not industry', () => {
    const world = flatWorld(8);
    const i = tileIndex(world, 2, 2);
    world.pollution[i] = GROWTH.homesMaxPollution;
    expect(goodToGrow(world, i, Zone.Residential)).toBe(false);
    expect(goodToGrow(world, i, Zone.Industrial)).toBe(true);
    world.pollution[i] = GROWTH.homesMaxPollution - 1;
    expect(goodToGrow(world, i, Zone.Residential)).toBe(true);
  });
});
