import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Command } from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { generateWorld } from '../../src/sim/systems/terrain';
import { cloneWorld, worldsEqual } from '../../src/sim/world';
import { buildCity } from './city';
import { runMonths } from './helpers';

const SIZE = 64;
const tile = fc.record({
  x: fc.integer({ min: -3, max: SIZE + 3 }),
  y: fc.integer({ min: -3, max: SIZE + 3 }),
});
const command: fc.Arbitrary<Command> = fc.oneof(
  fc.record({ type: fc.constant('placeRoad' as const), from: tile, to: tile }),
  fc.record({ type: fc.constant('placePowerLine' as const), from: tile, to: tile }),
  fc.record({
    type: fc.constant('paintZone' as const),
    from: tile,
    to: tile,
    zone: fc.constantFrom(1 as const, 2 as const, 3 as const),
  }),
  fc.record({
    type: fc.constant('placeBuilding' as const),
    kind: fc.constantFrom('powerPlant' as const, 'waterPump' as const),
    at: tile,
  }),
  fc.record({ type: fc.constant('bulldoze' as const), from: tile, to: tile }),
  fc.record({
    type: fc.constant('terraform' as const),
    from: tile,
    to: tile,
    direction: fc.constantFrom('raise' as const, 'lower' as const),
  }),
);

describe('undo history (property tests)', () => {
  it('do-then-undo equals the original state for random command sequences', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 32 - 1 }),
        fc.array(command, { maxLength: 12 }),
        (seed, commands) => {
          const sim = new Simulation(generateWorld(seed, SIZE));
          const original = cloneWorld(sim.world);
          for (const c of commands) sim.execute(c);
          while (sim.undo());
          expect(worldsEqual(sim.world, original)).toBe(true);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('redo after undo restores the post-command state', () => {
    fc.assert(
      fc.property(
        fc.array(command, { minLength: 1, maxLength: 10 }),
        fc.nat(),
        (commands, undoCountSeed) => {
          const sim = new Simulation(generateWorld(7, SIZE));
          for (const c of commands) sim.execute(c);
          const after = cloneWorld(sim.world);
          const undos = undoCountSeed % (commands.length + 1);
          for (let i = 0; i < undos; i++) sim.undo();
          while (sim.redo());
          expect(worldsEqual(sim.world, after)).toBe(true);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('do-then-undo also holds on a grown city, where bulldozing removes whole Lots', () => {
    const grown = buildCity(3);
    runMonths(grown, 12);
    fc.assert(
      fc.property(fc.array(command, { maxLength: 8 }), (commands) => {
        const sim = new Simulation(cloneWorld(grown.world));
        const original = cloneWorld(sim.world);
        for (const c of commands) sim.execute(c);
        while (sim.undo());
        expect(worldsEqual(sim.world, original)).toBe(true);
      }),
      { numRuns: 40 },
    );
  });

  it('issuing a new command clears the redo stack', () => {
    const sim = new Simulation(generateWorld(7, SIZE));
    sim.execute({ type: 'placeRoad', from: { x: 1, y: 1 }, to: { x: 1, y: 1 } });
    sim.undo();
    expect(sim.canRedo).toBe(true);
    sim.execute({ type: 'placeRoad', from: { x: 2, y: 2 }, to: { x: 2, y: 2 } });
    expect(sim.canRedo).toBe(false);
    expect(sim.redo()).toBeNull();
  });

  it('ignores commands that change nothing', () => {
    const sim = new Simulation(generateWorld(7, SIZE));
    sim.execute({ type: 'bulldoze', from: { x: -9, y: -9 }, to: { x: -5, y: -5 } });
    expect(sim.canUndo).toBe(false);
  });

  it('undo is available only for commands since the last tick', () => {
    const sim = new Simulation(generateWorld(7, SIZE));
    sim.execute({ type: 'placeRoad', from: { x: 1, y: 1 }, to: { x: 4, y: 1 } });
    expect(sim.canUndo).toBe(true);
    sim.tick();
    expect(sim.canUndo).toBe(false);
    expect(sim.undo()).toBeNull();
    sim.execute({ type: 'placeRoad', from: { x: 1, y: 3 }, to: { x: 4, y: 3 } });
    const afterTick = cloneWorld(sim.world);
    sim.undo();
    sim.redo();
    expect(worldsEqual(sim.world, afterTick)).toBe(true);
    sim.undo();
    sim.tick();
    expect(sim.canRedo).toBe(false);
  });
});
