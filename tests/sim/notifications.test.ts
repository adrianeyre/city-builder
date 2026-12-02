/** The notifications feed: what the simulation reports, and when (#65). */
import { describe, expect, it } from 'vitest';
import { LEISURE_TYPES } from '../../src/data/leisure';
import { SERVICE_TYPES } from '../../src/data/services';
import { NOTIFICATIONS } from '../../src/sim/balance';
import { cityTotals } from '../../src/sim/systems/buildings';
import { emptyGrowthReport } from '../../src/sim/systems/growth';
import { findConditions, Notifier } from '../../src/sim/systems/notifications';
import { LOAD_SCALE } from '../../src/sim/systems/services';
import { updateUtilities } from '../../src/sim/systems/utilities';
import { Simulation } from '../../src/sim/simulation';
import { BuildingKind, tileIndex, type World } from '../../src/sim/world';
import { buildCity } from './city';
import { addLot, flatWorld, runMonths } from './helpers';

function keysOf(world: World, growth = emptyGrowthReport()): string[] {
  const utilities = updateUtilities(world);
  return findConditions(world, cityTotals(world), utilities, growth).map((f) => f.key);
}

describe('conditions (#65)', () => {
  it('reports Buildings without power or water, pointing at one of them', () => {
    const world = flatWorld(16);
    const origin = addLot(world, 4, 4, 2, BuildingKind.Residential);
    const utilities = updateUtilities(world);
    const found = findConditions(world, cityTotals(world), utilities, emptyGrowthReport());
    const power = found.find((f) => f.key === 'power')!;
    expect(power.message).toMatch(/^1 building has no power/);
    expect(power.tile).toBe(origin);
    expect(found.map((f) => f.key)).toContain('water');
  });

  it('reports the most overloaded Service building', () => {
    const world = flatWorld(16);
    const clinic = addLot(world, 2, 2, 2, BuildingKind.Clinic);
    world.serviceLoad[clinic] = SERVICE_TYPES.clinic.capacity * 2 * LOAD_SCALE;
    const found = findConditions(
      world,
      cityTotals(world),
      updateUtilities(world),
      emptyGrowthReport(),
    );
    const service = found.find((f) => f.key === 'service')!;
    expect(service.message).toBe(
      'Clinic is over capacity (200%), so its cover is weaker. Build another nearby.',
    );
    expect(service.tile).toBe(clinic);
  });

  it('reports congestion once enough road tiles are over capacity', () => {
    const world = flatWorld(16);
    for (let x = 0; x < NOTIFICATIONS.congestedTiles; x++) {
      world.road[tileIndex(world, x, 0)] = 1;
      world.traffic[tileIndex(world, x, 0)] = 150;
    }
    expect(keysOf(world)).toContain('congestion');
    world.traffic[0] = 50;
    expect(keysOf(world)).not.toContain('congestion');
  });

  it('reports abandoned Buildings, low funds, debt and unlocks', () => {
    const world = flatWorld(16);
    expect(keysOf(world, { ...emptyGrowthReport(), removed: 2, removedAt: 5 })).toContain('decay');
    world.road.fill(1);
    world.funds = 10;
    expect(keysOf(world)).toContain('lowFunds');
    world.funds = -100;
    world.monthsInDebt = 2;
    expect(keysOf(world)).toContain('debt:2');
    const rink = LEISURE_TYPES.iceRink.unlockPopulation;
    const homes = flatWorld(64);
    for (let k = 0; k * 90 < rink; k++)
      addLot(homes, (k * 3) % 63, Math.floor((k * 3) / 63) * 3, 3, BuildingKind.Residential);
    expect(keysOf(homes)).toContain('unlock:iceRink');
  });
});

describe('the Notifier (#65)', () => {
  it('raises a notification when a condition starts, not again while it lasts', () => {
    const world = flatWorld(16);
    const notifier = new Notifier();
    const power = { key: 'power', severity: 'warning' as const, message: 'No power', tile: 17 };
    const first = notifier.update(world, [power]);
    expect(first).toHaveLength(1);
    expect(first[0]!.tile).toEqual({ x: 1, y: 1 });
    expect(notifier.update(world, [power])).toHaveLength(0);
    // Once it clears and comes back, it is news again.
    expect(notifier.update(world, [])).toHaveLength(0);
    expect(notifier.update(world, [power])).toHaveLength(1);
  });

  it('gives city-wide news no tile, and announces recovery from debt', () => {
    const world = flatWorld(16);
    const notifier = new Notifier();
    world.monthsInDebt = 1;
    const [debt] = notifier.update(world, [
      { key: 'debt:1', severity: 'danger', message: 'In debt', tile: -1 },
    ]);
    expect(debt!.tile).toBeNull();
    world.monthsInDebt = 0;
    expect(notifier.update(world, []).map((n) => n.key)).toEqual(['recovered']);
  });

  it('does not repeat what a loaded city already knew', () => {
    const world = flatWorld(16);
    const notifier = new Notifier();
    const found = [{ key: 'power', severity: 'warning' as const, message: 'x', tile: 0 }];
    notifier.prime(world, found);
    expect(notifier.update(world, found)).toHaveLength(0);
  });

  it('come out of a running city at Month boundaries only', () => {
    const sim = buildCity();
    sim.world.funds = 1_000_000;
    let other = 0;
    const raised: string[] = [];
    for (let t = 0; t < 30 * 6; t++) {
      const result = sim.tick();
      if (!result.monthEnded) other += result.notifications.length;
      raised.push(...result.notifications.map((n) => n.key));
    }
    expect(other).toBe(0);
    // Every key is raised once while it lasts.
    expect(new Set(raised).size).toBe(raised.length);
  });

  it('notice a power plant being bulldozed', () => {
    const sim = buildCity();
    runMonths(sim, 3);
    expect(sim.stats.population).toBeGreaterThan(0);
    sim.execute({ type: 'bulldoze', from: { x: 20, y: 0 }, to: { x: 21, y: 1 } });
    const keys: string[] = [];
    for (let t = 0; t < 30; t++) keys.push(...sim.tick().notifications.map((n) => n.key));
    expect(keys).toContain('power');
    expect(new Simulation(sim.world).bankrupt).toBe(false);
  });
});
