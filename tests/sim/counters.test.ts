import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../../src/sim/balance';
import { Simulation } from '../../src/sim/simulation';
import { cityTotals, jobs, residents } from '../../src/sim/systems/buildings';
import { BuildingKind } from '../../src/sim/world';
import { SimHost } from '../../src/worker/host';
import { buildCity } from './city';
import { addLot, flatWorld, lotOrigins, runMonths } from './helpers';

describe('population and jobs counters (#27)', () => {
  it('count residents of residential Buildings and jobs of commercial and industrial ones', () => {
    const world = flatWorld(16);
    addLot(world, 0, 0, 1, BuildingKind.Residential);
    addLot(world, 2, 0, 2, BuildingKind.Residential);
    addLot(world, 5, 0, 3, BuildingKind.Commercial);
    addLot(world, 0, 5, 2, BuildingKind.Industrial);
    addLot(world, 10, 10, 2, BuildingKind.PowerPlant);
    addLot(world, 14, 14, 1, BuildingKind.WaterPump);
    const totals = cityTotals(world);
    expect(totals.population).toBe(BUILDINGS.residentsPerTile * (1 + 4));
    expect(totals.commercialJobs).toBe(BUILDINGS.commercialJobsPerTile * 9);
    expect(totals.industrialJobs).toBe(BUILDINGS.industrialJobsPerTile * 4);
    expect(totals.jobs).toBe(totals.commercialJobs + totals.industrialJobs);
    expect(totals.buildings).toEqual({
      residential: 2,
      commercial: 1,
      industrial: 1,
      powerPlants: 1,
      waterPumps: 1,
      services: 0,
      leisureVenues: 0,
      stations: 0,
      busStops: 0,
      parks: 0,
      landmarks: 0,
      rubble: 0,
      airports: 0,
    });
    expect(totals.lotsBySize).toEqual([0, 1, 2, 1]);
  });

  it('match the Building totals of a grown city', () => {
    const sim = buildCity();
    runMonths(sim, 12);
    const world = sim.world;
    let population = 0;
    let jobCount = 0;
    for (const origin of lotOrigins(world)) {
      population += residents(world.building[origin]!, world.lotSize[origin]!);
      jobCount += jobs(world.building[origin]!, world.lotSize[origin]!);
    }
    expect(population).toBeGreaterThan(0);
    expect(sim.stats.population).toBe(population);
    expect(sim.stats.jobs).toBe(jobCount);
  });

  it('update through diffs from the worker', () => {
    const host = new SimHost('4x');
    host.handle({ type: 'init', seed: 459, size: 64 });
    const ax = 25;
    const ay = 32;
    const commands = [
      { type: 'placeRoad', from: { x: ax + 1, y: ay }, to: { x: ax + 10, y: ay } },
      { type: 'placeBuilding', kind: 'waterPump', at: { x: ax, y: ay } },
      { type: 'paintZone', from: { x: ax + 2, y: ay + 1 }, to: { x: ax + 6, y: ay + 3 }, zone: 1 },
      { type: 'paintZone', from: { x: ax + 7, y: ay + 1 }, to: { x: ax + 10, y: ay + 3 }, zone: 3 },
      { type: 'placeBuilding', kind: 'powerPlant', at: { x: ax + 11, y: ay + 1 } },
      { type: 'placePowerLine', from: { x: ax + 1, y: ay }, to: { x: ax + 11, y: ay } },
    ];
    for (const command of commands) host.handle({ type: 'command', command });
    let last = { population: 0, jobs: 0 };
    for (let i = 0; i < 80; i++) {
      for (const { message } of host.advance(250)) {
        if (message.type === 'diff') last = message.stats;
      }
    }
    const totals = cityTotals(host.simulation!.world);
    expect(totals.population).toBeGreaterThan(0);
    expect(last.population).toBe(totals.population);
    expect(last.jobs).toBe(totals.jobs);
  });

  it('are available before the first Tick', () => {
    expect(new Simulation(flatWorld(8)).stats.population).toBe(0);
  });
});
