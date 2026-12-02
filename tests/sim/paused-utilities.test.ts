/**
 * Power and water count as soon as they are built, even while the game is paused: the first-city
 * guide waits for water supply and powered homes before time is ever started.
 */
import { describe, expect, it } from 'vitest';
import { Simulation } from '../../src/sim/simulation';
import { foundCity } from '../../src/sim/city';
import { toSeed } from '../../src/sim/rng';
import { tileIndex, Zone } from '../../src/sim/world';

// The `smoke-test-village` layout: seed 1665 has a flat lake shore at (24, 31).
function village(): Simulation {
  return new Simulation(foundCity({ seed: toSeed(1665), size: 64 }));
}

describe('utilities while paused', () => {
  it('counts a new water pump at once, without a Tick', () => {
    const sim = village();
    sim.execute({ type: 'placeRoad', from: { x: 26, y: 31 }, to: { x: 35, y: 31 } });
    expect(sim.stats.utilities.water.supply).toBe(0);
    const tick = sim.world.tick;
    sim.execute({ type: 'placeBuilding', kind: 'waterPump', at: { x: 25, y: 31 } });
    expect(sim.world.tick).toBe(tick);
    expect(sim.stats.utilities.water.supply).toBeGreaterThan(0);
    // The road next to it now carries water, and the worker is told about that tile.
    const road = tileIndex(sim.world, 30, 31);
    expect(sim.world.watered[road]).toBe(1);
    expect(sim.utilityChanges).toContain(road);
  });

  it('powers zones from a new plant at once, and undo takes it away again', () => {
    const sim = village();
    sim.execute({ type: 'placeRoad', from: { x: 26, y: 31 }, to: { x: 35, y: 31 } });
    sim.execute({
      type: 'paintZone',
      from: { x: 27, y: 32 },
      to: { x: 31, y: 34 },
      zone: Zone.Residential,
    });
    sim.execute({ type: 'placePowerLine', from: { x: 26, y: 31 }, to: { x: 36, y: 31 } });
    const zone = tileIndex(sim.world, 27, 32);
    expect(sim.world.powered[zone]).toBe(0);
    sim.execute({ type: 'placeBuilding', kind: 'powerPlant', at: { x: 36, y: 32 } });
    expect(sim.stats.utilities.power.supply).toBeGreaterThan(0);
    expect(sim.world.powered[zone]).toBe(1);
    sim.undo();
    expect(sim.stats.utilities.power.supply).toBe(0);
    expect(sim.world.powered[zone]).toBe(0);
    sim.redo();
    expect(sim.world.powered[zone]).toBe(1);
  });
});
