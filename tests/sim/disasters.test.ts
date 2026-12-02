/**
 * Disasters (M5, PRD §5.8): the framework (scheduler, phases, notifications, saves, undo) and each
 * disaster: fire, flood, power outage and the chaos monster.
 */
import { describe, expect, it } from 'vitest';
import { DISASTER_TYPES, FIRE, FLOOD, MONSTER, OUTAGE } from '../../src/data/disasters';
import { applyCommand } from '../../src/sim/commands';
import { cityTotals } from '../../src/sim/systems/buildings';
import {
  burnFire,
  riseFlood,
  scheduleDisasters,
  startDisaster,
  updateDisasters,
} from '../../src/sim/systems/disasters';
import { updateServices } from '../../src/sim/systems/services';
import { updateUtilities } from '../../src/sim/systems/utilities';
import { createRng } from '../../src/sim/rng';
import { Simulation } from '../../src/sim/simulation';
import { loadWorld, saveWorld } from '../../src/save/snapshot';
import {
  BuildingKind,
  cloneWorld,
  hashWorld,
  tileIndex,
  worldsEqual,
  type World,
} from '../../src/sim/world';
import { buildCity } from './city';
import { addLot, addWater, flatWorld, runMonths } from './helpers';

/** Runs Ticks until `test` holds (or `max` Ticks pass), returning the Ticks it took. */
function tickUntil(sim: Simulation, test: () => boolean, max = 400): number {
  for (let t = 0; t < max; t++) {
    if (test()) return t;
    sim.tick();
  }
  return -1;
}

/** A block of 1x1 homes side by side, so a fire can spread between them. */
function terrace(world: World, x0: number, y0: number, w: number, h: number): void {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) addLot(world, x, y, 1, BuildingKind.Residential);
}

describe('the disaster scheduler', () => {
  it('starts nothing while random disasters are off', () => {
    const sim = buildCity();
    runMonths(sim, 3);
    sim.world.options = { disasters: false, monster: false };
    for (let month = 1; month <= 600; month++)
      expect(scheduleDisasters(sim.world, month, 100_000)).toEqual([]);
  });

  it('is deterministic: the same seed and city give the same disasters', () => {
    const run = (): string[] => {
      const world = flatWorld(24);
      terrace(world, 2, 2, 8, 4);
      addLot(world, 14, 2, 2, BuildingKind.PowerPlant);
      world.options = { disasters: true, monster: true };
      const started: string[] = [];
      for (let month = 1; month <= 400; month++) {
        world.tick = month * 30;
        for (const d of scheduleDisasters(world, month, 100_000))
          started.push(`${month}:${d.type}@${d.x},${d.y}`);
        world.disasters = [];
      }
      return started;
    };
    const first = run();
    expect(first.length).toBeGreaterThan(5);
    expect(run()).toEqual(first);
  });

  it('only starts random disasters once the city is big enough, and the monster only when allowed', () => {
    const world = flatWorld(24);
    terrace(world, 2, 2, 8, 4);
    world.options = { disasters: true, monster: false };
    for (let month = 1; month <= 400; month++) {
      world.tick = month * 30;
      expect(scheduleDisasters(world, month, 0)).toEqual([]);
      for (const d of scheduleDisasters(world, month, 100_000)) expect(d.type).not.toBe('monster');
      world.disasters = [];
    }
  });

  it('runs every disaster through warning, impact and recovery, with a notification in each', () => {
    const sim = buildCity();
    runMonths(sim, 4);
    expect(sim.stats.population).toBeGreaterThan(0);
    sim.execute({ type: 'startDisaster', disaster: 'outage' });
    const phases: string[] = [];
    for (let t = 0; t < 200 && phases.at(-1) !== 'ended'; t++) {
      const { notifications } = sim.tick();
      for (const n of notifications)
        if (n.key.startsWith('disaster:')) phases.push(n.key.split(':')[2]!);
    }
    expect(phases).toEqual(['warning', 'impact', 'recovery', 'ended']);
    expect(sim.world.disasters).toEqual([]);
  });

  it('is undone exactly when started from the menu', () => {
    const sim = buildCity();
    runMonths(sim, 2);
    const before = cloneWorld(sim.world);
    sim.execute({ type: 'startDisaster', disaster: 'outage' });
    expect(sim.world.disasters).toHaveLength(1);
    sim.undo();
    expect(worldsEqual(sim.world, before)).toBe(true);
  });

  it('saves and loads a disaster under way, which then carries on exactly', () => {
    const sim = buildCity();
    runMonths(sim, 3);
    sim.execute({ type: 'startDisaster', disaster: 'fire' });
    for (let t = 0; t < 6; t++) sim.tick();
    expect(sim.world.disasters[0]?.phase).toBe('impact');
    const copy = new Simulation(loadWorld(saveWorld(sim.world)), undefined, { fresh: false });
    expect(worldsEqual(copy.world, sim.world)).toBe(true);
    for (let t = 0; t < 40; t++) {
      sim.tick();
      copy.tick();
    }
    expect(hashWorld(copy.world)).toBe(hashWorld(sim.world));
  });

  it('has nowhere to happen on an empty map', () => {
    const world = flatWorld(16);
    expect(startDisaster(world, 'fire')).toBeNull();
    expect(startDisaster(world, 'outage')).toBeNull();
    expect(startDisaster(world, 'flood')).toBeNull();
    expect(startDisaster(world, 'monster')).not.toBeNull();
  });
});

describe('fire', () => {
  it('spreads between neighbouring Buildings without fire cover, leaving rubble that keeps its Zone', () => {
    const world = flatWorld(24);
    terrace(world, 4, 4, 10, 6);
    const start = tileIndex(world, 8, 6);
    world.fire[start] = FIRE.burnTicks;
    const rng = createRng(7);
    const changed = new Set<number>();
    let burning = 1;
    for (let day = 0; day < 200 && burning > 0; day++) burning = burnFire(world, rng, changed);
    let rubble = 0;
    for (let i = 0; i < world.building.length; i++)
      if (world.building[i] === BuildingKind.Rubble) {
        rubble += 1;
        expect(world.zone[i]).toBe(1);
      }
    expect(rubble).toBeGreaterThan(5);
  });

  it('is contained by a fire station: fewer Buildings burn', () => {
    const burnt = (cover: number): number => {
      const world = flatWorld(24);
      terrace(world, 4, 4, 10, 6);
      world.fireCover.fill(cover);
      world.fire[tileIndex(world, 8, 6)] = FIRE.burnTicks;
      const rng = createRng(7);
      let burning = 1;
      for (let day = 0; day < 200 && burning > 0; day++) burning = burnFire(world, rng, new Set());
      return world.building.filter((k) => k === BuildingKind.Rubble).length;
    };
    expect(burnt(100)).toBeLessThan(burnt(0));
    expect(burnt(100)).toBeLessThanOrEqual(2);
  });

  it('stops at roads and water: only Buildings and trees burn', () => {
    const world = flatWorld(16);
    addLot(world, 4, 4, 1, BuildingKind.Residential);
    applyCommand(world, { type: 'placeRoad', from: { x: 5, y: 0 }, to: { x: 5, y: 15 } });
    addLot(world, 6, 4, 1, BuildingKind.Residential);
    world.fire[tileIndex(world, 4, 4)] = FIRE.burnTicks;
    let burning = 1;
    const rng = createRng(3);
    for (let day = 0; day < 100 && burning > 0; day++) burning = burnFire(world, rng, new Set());
    expect(world.building[tileIndex(world, 6, 4)]).toBe(BuildingKind.Residential);
  });

  it('is cleared away when the recovery ends, so the city can grow back', () => {
    const sim = buildCity();
    runMonths(sim, 4);
    sim.execute({ type: 'startDisaster', disaster: 'fire' });
    const total = DISASTER_TYPES.fire.warningTicks + DISASTER_TYPES.fire.impactTicks;
    for (let t = 0; t < total; t++) sim.tick();
    expect(tickUntil(sim, () => sim.world.disasters.length === 0, 200)).toBeGreaterThanOrEqual(0);
    expect(sim.world.building.includes(BuildingKind.Rubble)).toBe(false);
  });
});

describe('flood', () => {
  /** Water down the west edge, low land beside it and a hill to the east. */
  function floodPlain(): World {
    const world = flatWorld(24);
    addWater(world, 0, 0, 1, 23);
    for (let y = 0; y < 24; y++)
      for (let x = 12; x < 24; x++) world.elevation[tileIndex(world, x, y)] = FLOOD.level + 1;
    return world;
  }

  it('covers low land connected to water, a ring a day, but not high ground', () => {
    const world = floodPlain();
    const d = startDisaster(world, 'flood')!;
    expect(d).not.toBeNull();
    for (let day = 0; day < 30; day++) riseFlood(world, d, new Set());
    expect(world.flood[tileIndex(world, 2, d.y)]).toBe(1);
    expect(world.flood[tileIndex(world, 14, d.y)]).toBe(0);
  });

  it('is held back by a flood wall', () => {
    const world = floodPlain();
    applyCommand(world, { type: 'placeFloodWall', from: { x: 4, y: 0 }, to: { x: 4, y: 23 } });
    const d = startDisaster(world, 'flood')!;
    for (let day = 0; day < 30; day++) riseFlood(world, d, new Set());
    expect(world.flood[tileIndex(world, 3, d.y)]).toBe(1);
    expect(world.flood[tileIndex(world, 6, d.y)]).toBe(0);
  });

  it('cuts power and water to flooded Buildings, and wrecks some when it recedes', () => {
    const world = floodPlain();
    terrace(world, 2, 2, 8, 20);
    addLot(world, 20, 2, 2, BuildingKind.PowerPlant);
    const d = startDisaster(world, 'flood')!;
    for (let day = 0; day < 30; day++) riseFlood(world, d, new Set());
    updateUtilities(world);
    const flooded = tileIndex(world, 2, d.y);
    expect(world.flood[flooded]).toBe(1);
    expect(world.powered[flooded]).toBe(0);
    expect(world.watered[flooded]).toBe(0);
    // Let the flood play out to its end.
    d.phase = 'impact';
    d.ticksLeft = 1;
    world.disasters = [d];
    updateDisasters(world, new Set());
    expect(world.flood.every((f) => f === 0)).toBe(true);
    expect(world.building.filter((k) => k === BuildingKind.Rubble).length).toBeGreaterThan(0);
  });

  it('costs money to wall off, per tile, with upkeep', () => {
    const world = flatWorld(16);
    const before = world.funds;
    applyCommand(world, { type: 'placeFloodWall', from: { x: 2, y: 2 }, to: { x: 9, y: 2 } });
    expect(world.funds).toBe(before - 8 * FLOOD.wallCostPerTile);
    expect(cityTotals(world).budget.expenses.utilities).toBe(8 * FLOOD.wallUpkeepPerTile);
  });
});

describe('power outage', () => {
  it('unpowers the city until the plant is repaired, at once for a fee', () => {
    const sim = buildCity();
    runMonths(sim, 4);
    expect(sim.stats.utilities.power.unserved).toBe(0);
    sim.execute({ type: 'startDisaster', disaster: 'outage' });
    for (let t = 0; t <= DISASTER_TYPES.outage.warningTicks; t++) sim.tick();
    expect(sim.world.disasters[0]?.phase).toBe('impact');
    sim.tick();
    expect(sim.stats.utilities.power.supply).toBe(0);
    expect(sim.stats.utilities.power.unserved).toBeGreaterThan(0);
    const plant = sim.world.disasters[0]!;
    const funds = sim.world.funds;
    sim.execute({ type: 'repairPlant', at: { x: plant.x, y: plant.y } });
    expect(sim.world.funds).toBe(funds - OUTAGE.repairCost);
    sim.tick();
    sim.tick();
    expect(sim.stats.utilities.power.unserved).toBe(0);
    expect(sim.world.disasters[0]?.phase).toBe('recovery');
  });

  it('leaves the lights on when a second plant has the capacity', () => {
    const sim = buildCity();
    sim.execute({ type: 'placeBuilding', kind: 'powerPlant', at: { x: 18, y: 0 } });
    runMonths(sim, 4);
    sim.execute({ type: 'startDisaster', disaster: 'outage' });
    for (let t = 0; t <= DISASTER_TYPES.outage.warningTicks + 1; t++) sim.tick();
    expect(sim.world.outage.some((v) => v === 1)).toBe(true);
    expect(sim.stats.utilities.power.unserved).toBe(0);
  });
});

describe('the chaos monster', () => {
  it('walks from one edge to the other, wrecking what it treads on', () => {
    const world = flatWorld(32);
    for (let y = 0; y < 32; y++)
      applyCommand(world, { type: 'placeRoad', from: { x: 0, y }, to: { x: 31, y } });
    const d = startDisaster(world, 'monster')!;
    world.disasters = [{ ...d, phase: 'impact', ticksLeft: DISASTER_TYPES.monster.impactTicks }];
    const changed = new Set<number>();
    for (
      let t = 0;
      t < DISASTER_TYPES.monster.impactTicks && world.disasters[0]?.phase === 'impact';
      t++
    )
      updateDisasters(world, changed);
    const after = world.disasters[0];
    expect(after?.phase).toBe('recovery');
    expect(after?.x).toBe(d.tx);
    expect(after?.y).toBe(d.ty);
    // Its path is a band of wrecked road at least 2 * halfWidth + 1 wide.
    const wrecked = world.road.filter((r) => r === 0).length;
    expect(wrecked).toBeGreaterThanOrEqual(32 * (2 * MONSTER.halfWidth + 1) - 4);
  });

  it('never appears while it is switched off', () => {
    const world = flatWorld(24);
    terrace(world, 2, 2, 8, 4);
    world.options = { disasters: true, monster: false };
    for (let month = 1; month <= 2000; month++) {
      world.tick = month * 30;
      expect(scheduleDisasters(world, month, 1_000_000).some((d) => d.type === 'monster')).toBe(
        false,
      );
      world.disasters = [];
    }
  });
});

describe('fire cover after services', () => {
  it('a fire station near the city lowers the chance a fire spreads (through fireCover)', () => {
    const world = flatWorld(24);
    terrace(world, 4, 4, 6, 4);
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 10 }, to: { x: 23, y: 10 } });
    addLot(world, 6, 11, 2, BuildingKind.FireStation);
    updateServices(world);
    expect(world.fireCover[tileIndex(world, 6, 6)]).toBe(100);
  });
});
