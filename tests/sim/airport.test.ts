/** The Airport (#54): unlock, one per city, flat land, road access, Demand and noise. */
import { describe, expect, it } from 'vitest';
import { AIRPORT_TYPE } from '../../src/data/transport';
import { applyCommand, lockedReason, placementProblem } from '../../src/sim/commands';
import { cityTotals } from '../../src/sim/systems/buildings';
import { targetDemand } from '../../src/sim/systems/demand';
import { updateLayers } from '../../src/sim/systems/layers';
import { BuildingKind, tileIndex, type World } from '../../src/sim/world';
import { addWater, flatWorld } from './helpers';

const at = (x: number, y: number) => ({ x, y });
const UNLOCKED = AIRPORT_TYPE.unlockPopulation;

/** A 48x48 world with a road along x = 5 that an Airport at (6, 6) touches. */
function airfield(): World {
  const world = flatWorld(48);
  applyCommand(world, { type: 'placeRoad', from: at(5, 0), to: at(5, 47) });
  return world;
}

describe('airport (#54)', () => {
  it('is locked until the population milestone, with the reason shown', () => {
    const world = airfield();
    expect(lockedReason('airport', UNLOCKED - 1)).toBe(
      `Unlocks at ${UNLOCKED.toLocaleString('en-GB')} residents`,
    );
    expect(lockedReason('airport', UNLOCKED)).toBeNull();
    expect(placementProblem(world, 'airport', at(6, 6), UNLOCKED - 1)).toBe(
      `Unlocks at ${UNLOCKED.toLocaleString('en-GB')} residents`,
    );
    expect(placementProblem(world, 'airport', at(6, 6), UNLOCKED)).toBeNull();
    // Commands check the city's own population, so the sim refuses it in an empty city.
    expect(
      applyCommand(world, { type: 'placeBuilding', kind: 'airport', at: at(6, 6) }).indices,
    ).toHaveLength(0);
  });

  it('allows only one per city, with the reason shown', () => {
    const world = airfield();
    const origin = tileIndex(world, 6, 6);
    const { w, h } = AIRPORT_TYPE.footprint;
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) {
        const i = origin + dy * world.width + dx;
        world.building[i] = BuildingKind.Airport;
        world.lot[i] = origin + 1;
        world.lotSize[i] = w;
        world.lotDepth[i] = h;
      }
    expect(placementProblem(world, 'airport', at(6, 30), UNLOCKED)).toBe(
      'Only one airport per city',
    );
  });

  it('needs flat, dry land and a road along one side', () => {
    const world = airfield();
    world.elevation[tileIndex(world, 8, 9)] = 1;
    expect(placementProblem(world, 'airport', at(6, 6), UNLOCKED)).toBe(
      'The airport needs flat land',
    );
    addWater(world, 20, 20, 20, 20);
    expect(placementProblem(world, 'airport', at(18, 18), UNLOCKED)).toBe('Cannot build on water');
    expect(placementProblem(world, 'airport', at(30, 6), UNLOCKED)).toBe(
      'Needs a road along one side',
    );
    expect(placementProblem(world, 'airport', at(6, 20), UNLOCKED)).toBeNull();
  });

  it('raises commercial and industrial Demand while it works', () => {
    const base = { population: 5000, jobs: 2500, commercialJobs: 1000 };
    const without = targetDemand(base);
    const withAirport = targetDemand({ ...base, operatingAirports: 1 });
    expect(withAirport.commercial - without.commercial).toBe(AIRPORT_TYPE.demand.commercial);
    expect(withAirport.industrial - without.industrial).toBe(AIRPORT_TYPE.demand.industrial);
    expect(withAirport.residential).toBe(without.residential);
  });

  it('counts as working only with a road along one side', () => {
    const world = flatWorld(48);
    const place = (x: number): void => {
      const origin = tileIndex(world, x, 6);
      for (let dy = 0; dy < 10; dy++)
        for (let dx = 0; dx < 6; dx++) {
          const i = origin + dy * world.width + dx;
          world.building[i] = BuildingKind.Airport;
          world.lot[i] = origin + 1;
          world.lotSize[i] = 6;
          world.lotDepth[i] = 10;
        }
    };
    place(6);
    expect(cityTotals(world).buildings.airports).toBe(1);
    expect(cityTotals(world).operatingAirports).toBe(0);
    applyCommand(world, { type: 'placeRoad', from: at(5, 0), to: at(5, 47) });
    expect(cityTotals(world).operatingAirports).toBe(1);
    expect(cityTotals(world).budget.expenses.transport).toBe(AIRPORT_TYPE.upkeep);
  });

  it('makes heavy noise over a wide radius', () => {
    const world = flatWorld(64);
    const origin = tileIndex(world, 20, 20);
    for (let dy = 0; dy < 10; dy++)
      for (let dx = 0; dx < 6; dx++) {
        const i = origin + dy * world.width + dx;
        world.building[i] = BuildingKind.Airport;
        world.lot[i] = origin + 1;
        world.lotSize[i] = 6;
        world.lotDepth[i] = 10;
      }
    updateLayers(world);
    const { noise, noiseRange } = AIRPORT_TYPE;
    expect(world.noise[tileIndex(world, 22, 24)]).toBe(noise);
    // Still loud ten tiles out, and silent just beyond the radius.
    expect(world.noise[tileIndex(world, 35, 24)]).toBeGreaterThan(20);
    expect(world.noise[tileIndex(world, 25 + noiseRange + 1, 24)]).toBe(0);
    expect(noiseRange).toBeGreaterThanOrEqual(12);
    // Noise lowers land value and happiness next to it.
    expect(world.landValue[tileIndex(world, 27, 24)]).toBeLessThan(
      world.landValue[tileIndex(world, 60, 60)]!,
    );
  });
});
