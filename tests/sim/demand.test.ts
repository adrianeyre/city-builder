import { describe, expect, it } from 'vitest';
import { BUILDINGS, DEMAND } from '../../src/sim/balance';
import { cityTotals } from '../../src/sim/systems/buildings';
import { smooth, targetDemand, updateDemand, workforce } from '../../src/sim/systems/demand';
import { growBuildings, growthBudget, growthRng } from '../../src/sim/systems/growth';
import { roadDistances } from '../../src/sim/systems/utilities';
import { applyCommand } from '../../src/sim/commands';
import { BuildingKind, Zone, type World } from '../../src/sim/world';
import { buildCity } from './city';
import { addLot, flatWorld, runMonths } from './helpers';

/** A hand-built world with the given numbers of 1x1 Buildings in a row. */
function world(homes: number, shops: number, factories: number): World {
  const w = flatWorld(32);
  let x = 0;
  for (let i = 0; i < homes; i++) addLot(w, x++, 0, 1, BuildingKind.Residential);
  for (let i = 0; i < shops; i++) addLot(w, x++, 1, 1, BuildingKind.Commercial);
  for (let i = 0; i < factories; i++) addLot(w, x++, 2, 1, BuildingKind.Industrial);
  return w;
}

/** Hand-built worlds have no Layers yet, so residents count as neutrally happy here. */
const target = (w: World) =>
  targetDemand({ ...cityTotals(w), residentHappiness: DEMAND.neutralHappiness });

describe('RCI demand rules (#26)', () => {
  it('an empty city sits on the external-market baselines, so it does not stall', () => {
    expect(target(world(0, 0, 0))).toEqual({
      residential: DEMAND.residentialBaseline,
      commercial: DEMAND.commercialBaseline,
      industrial: DEMAND.industrialBaseline,
    });
    expect(DEMAND.residentialBaseline).toBeGreaterThan(0);
    expect(DEMAND.industrialBaseline).toBeGreaterThan(0);
  });

  it('residential demand rises with available jobs', () => {
    const jobsOnly = target(world(0, 0, 6));
    expect(jobsOnly.residential).toBeGreaterThan(DEMAND.residentialBaseline);
    expect(target(world(0, 0, 12)).residential).toBeGreaterThanOrEqual(jobsOnly.residential);
  });

  it('residential demand falls with unemployment', () => {
    const unemployed = target(world(8, 0, 0));
    expect(unemployed.residential).toBeLessThan(DEMAND.residentialBaseline);
  });

  it('commercial demand rises with population and falls with too many shops', () => {
    expect(target(world(10, 0, 0)).commercial).toBeGreaterThan(DEMAND.commercialBaseline);
    expect(target(world(1, 8, 0)).commercial).toBeLessThan(DEMAND.commercialBaseline);
  });

  it('industrial demand rises with a surplus workforce and falls when jobs exceed workers', () => {
    expect(target(world(10, 0, 0)).industrial).toBeGreaterThan(DEMAND.industrialBaseline);
    expect(target(world(0, 0, 10)).industrial).toBeLessThan(DEMAND.industrialBaseline);
  });

  it('a balanced city settles near the baselines', () => {
    // 4 homes = 40 residents = 20 workers; 1 shop + 2 factories = 6 + 16 = 22 jobs.
    expect(workforce(4 * BUILDINGS.residentsPerTile)).toBe(20);
    const balanced = target(world(4, 1, 2));
    expect(Math.abs(balanced.residential - DEMAND.residentialBaseline)).toBeLessThanOrEqual(10);
    expect(Math.abs(balanced.industrial - DEMAND.industrialBaseline)).toBeLessThanOrEqual(10);
  });

  it('stays within bounds and uses integers only', () => {
    for (const w of [world(0, 0, 30), world(30, 0, 0), world(0, 30, 0), world(30, 30, 30)]) {
      for (const value of Object.values(target(w))) {
        expect(Number.isInteger(value)).toBe(true);
        expect(Math.abs(value)).toBeLessThanOrEqual(DEMAND.max);
      }
    }
  });

  it('is smoothed over time: it moves part of the way each Tick and reaches the target', () => {
    expect(smooth(0, 100)).toBe(Math.trunc((100 * DEMAND.smoothingPercent) / 100));
    expect(smooth(0, 3)).toBe(1); // always moves at least one unit
    expect(smooth(5, 5)).toBe(5);
    const w = world(0, 0, 10);
    const goal = target(w);
    let ticks = 0;
    const seen: number[] = [];
    while (w.demand.residential !== goal.residential && ticks < 500) {
      updateDemand(w, cityTotals(w));
      seen.push(w.demand.residential);
      ticks += 1;
    }
    expect(w.demand).toEqual(goal);
    expect(ticks).toBeGreaterThan(5);
    // Monotonic approach: no overshoot or jitter.
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]!);
  });
});

describe('growth responds to demand (#26)', () => {
  function grownLots(demand: number): number {
    const w = flatWorld(40);
    applyCommand(w, { type: 'placeRoad', from: { x: 0, y: 5 }, to: { x: 39, y: 5 } });
    applyCommand(w, {
      type: 'paintZone',
      from: { x: 0, y: 6 },
      to: { x: 39, y: 8 },
      zone: Zone.Residential,
    });
    w.powered.fill(1);
    w.watered.fill(1);
    w.demand.residential = demand;
    return growBuildings(w, growthRng(w, 1), roadDistances(w), new Set())[Zone.Residential];
  }

  it('grows more Lots per Month at higher Demand, and none without Demand', () => {
    expect(grownLots(-50)).toBe(0);
    expect(grownLots(0)).toBe(0);
    const low = grownLots(10);
    const high = grownLots(100);
    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(low);
    expect(high).toBe(growthBudget(100));
  });

  it('a living city’s Demand drives which zone types grow', () => {
    const sim = buildCity();
    runMonths(sim, 1);
    // Early on, with no jobs or homes yet, the baselines favour homes and industry over shops.
    expect(sim.stats.buildings.residential + sim.stats.buildings.industrial).toBeGreaterThan(0);
    runMonths(sim, 11);
    // Homes create workers, and workers create industrial and commercial growth.
    expect(sim.stats.buildings.commercial).toBeGreaterThan(0);
    expect(sim.stats.buildings.industrial).toBeGreaterThan(0);
  });
});
