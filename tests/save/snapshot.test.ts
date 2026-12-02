/** Saves are versioned snapshots with migrations (ADR-0001). */
import { describe, expect, it } from 'vitest';
import {
  deserialiseSave,
  loadWorld,
  migrateSave,
  SAVE_VERSION,
  saveWorld,
  serialiseSave,
  type SaveFile,
} from '../../src/save/snapshot';
import { Simulation } from '../../src/sim/simulation';
import { generateWorld } from '../../src/sim/systems/terrain';
import { hashWorld, worldsEqual } from '../../src/sim/world';
import { buildCity } from '../sim/city';
import { runMonths } from '../sim/helpers';

describe('save snapshots', () => {
  it('round-trip a grown city exactly', () => {
    const sim = buildCity();
    sim.execute({ type: 'placeRail', from: { x: 3, y: 10 }, to: { x: 20, y: 10 } });
    sim.execute({ type: 'placeMotorway', from: { x: 3, y: 14 }, to: { x: 20, y: 14 } });
    runMonths(sim, 3);
    sim.world.elevation[5] = -3;
    const loaded = deserialiseSave(serialiseSave(sim.world));
    expect(worldsEqual(loaded, sim.world)).toBe(true);
    expect(hashWorld(loaded)).toBe(hashWorld(sim.world));
  });

  it('keep simulating identically after a load', () => {
    const a = new Simulation(generateWorld(7, 64));
    a.execute({ type: 'placeRoad', from: { x: 10, y: 10 }, to: { x: 40, y: 10 } });
    runMonths(a, 1);
    const b = new Simulation(deserialiseSave(serialiseSave(a.world)));
    runMonths(a, 2);
    runMonths(b, 2);
    expect(hashWorld(b.world)).toBe(hashWorld(a.world));
  });

  it('migrate a version 1 save (before rail and motorways) with empty network Layers', () => {
    const world = generateWorld(3, 64);
    const current = saveWorld(world);
    const layers = { ...current.layers };
    for (const name of ['rail', 'motorway', 'junction', 'bridge', 'ridership']) delete layers[name];
    const old: SaveFile = { ...current, version: 1, layers };
    expect(migrateSave(old).version).toBe(SAVE_VERSION);
    expect(worldsEqual(loadWorld(old), world)).toBe(true);
  });

  it('refuse saves that are not ours, newer, or damaged', () => {
    const save = saveWorld(generateWorld(3, 64));
    expect(() => loadWorld({ ...save, format: 'other' as never })).toThrow('Not a City Builder');
    expect(() => loadWorld({ ...save, version: SAVE_VERSION + 1 })).toThrow('newer version');
    expect(() => loadWorld({ ...save, layers: { ...save.layers, road: 'AAAA' } })).toThrow(
      'Save layer road',
    );
  });
});
