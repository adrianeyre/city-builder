import { describe, expect, it } from 'vitest';
import { Simulation } from '../../src/sim/simulation';
import { generateWorld } from '../../src/sim/systems/terrain';
import { cloneWorld, hashWorld, worldsEqual } from '../../src/sim/world';

describe('headless deterministic sim core', () => {
  it('runs in Vitest with no DOM', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
    const sim = new Simulation(generateWorld(1, 64));
    for (let i = 0; i < 90; i++) sim.tick();
    expect(sim.world.tick).toBe(90);
  });

  it('gives identical world state for the same Seed across runs', () => {
    const run = (): number => {
      const sim = new Simulation(generateWorld(2024, 128));
      sim.execute({ type: 'placeRoad', from: { x: 10, y: 10 }, to: { x: 40, y: 10 } });
      sim.execute({ type: 'bulldoze', from: { x: 20, y: 5 }, to: { x: 25, y: 15 } });
      for (let i = 0; i < 61; i++) sim.tick();
      return hashWorld(sim.world);
    };
    const first = run();
    expect(run()).toBe(first);
    expect(run()).toBe(first);
  });

  it('stores every Layer as an integer typed array sized width * height', () => {
    const world = generateWorld(3, 64);
    for (const layer of [world.terrain, world.elevation, world.road]) {
      expect(layer.length).toBe(64 * 64);
      expect(layer.constructor.name).toMatch(/^(Uint8|Int16|Int32)Array$/);
    }
  });

  it('compares and clones worlds exactly', () => {
    const world = generateWorld(4, 64);
    const copy = cloneWorld(world);
    expect(worldsEqual(world, copy)).toBe(true);
    copy.road[0] = 1;
    expect(worldsEqual(world, copy)).toBe(false);
    expect(hashWorld(world)).not.toBe(hashWorld(copy));
  });
});
