/**
 * Simulation benchmarks (PRD §9, §10 "Sim too slow"). Run with `pnpm bench`; CI compares the
 * results with the base branch and fails on a significant regression or a blown budget.
 */
import { describe, expect, it } from 'vitest';
import { TICKS_PER_MONTH, type MapSize } from '../src/sim/balance';
import { applyCommand } from '../src/sim/commands';
import { Terrain, Zone, type World } from '../src/sim/world';
import { Simulation } from '../src/sim/simulation';
import { generateWorld } from '../src/sim/systems/terrain';
import { encodeFullWorld, encodeTileDiff } from '../src/worker/diff';
import { SimHost } from '../src/worker/host';
import { bench, writeResults, type BenchResult } from './harness';
import { foundBalanceCity, playMonth } from '../tests/balance/city';
import { saveWorld } from '../src/save/snapshot';
import { compressSave } from '../src/save/compress';

const results: BenchResult[] = [];

/**
 * A worst-case city: roads every 6 rows, power lines along them, a power plant per row, and every
 * other land tile zoned and built up with 1x1 Buildings.
 */
function denseCity(size: MapSize): World {
  const world = generateWorld(1, size);
  for (let y = 2; y < size; y += 6) {
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y }, to: { x: size - 1, y } });
    applyCommand(world, { type: 'placePowerLine', from: { x: 0, y }, to: { x: size - 1, y } });
    applyCommand(world, { type: 'placeBuilding', kind: 'powerPlant', at: { x: 1, y: y + 1 } });
  }
  const zones = [Zone.Residential, Zone.Commercial, Zone.Industrial] as const;
  for (let i = 0; i < world.zone.length; i++) {
    if (
      world.road[i] ||
      world.powerLine[i] ||
      world.building[i] ||
      world.terrain[i] === Terrain.Water
    )
      continue;
    const zone = zones[i % 3]!;
    world.zone[i] = zone;
    world.building[i] = zone;
    world.lot[i] = i + 1;
    world.lotSize[i] = 1;
    world.lotDepth[i] = 1;
  }
  return world;
}

/**
 * The budgets are the PRD's, for a typical player's machine. Shared CI runners are about half as
 * fast again, so CI scales them (`BENCH_BUDGET_SCALE` in .github/workflows/ci.yml); regressions
 * there are caught by the comparison with the base branch (`scripts/bench-compare.ts`).
 */
const BUDGET_SCALE = Number(process.env['BENCH_BUDGET_SCALE'] ?? '1');

function record(result: BenchResult): void {
  results.push(result);
  console.log(
    `${result.name.padEnd(40)} median ${result.medianMs.toFixed(4)} ms  p95 ${result.p95Ms.toFixed(4)} ms  (${result.samples} samples)`,
  );
  if (result.budgetMs !== undefined) {
    expect(result.medianMs).toBeLessThan(result.budgetMs * BUDGET_SCALE);
  }
}

describe('simulation benchmarks', () => {
  it('sim tick, 128x128 (PRD budget: under 8 ms at 1x)', () => {
    const sim = new Simulation(generateWorld(1, 128));
    for (let y = 4; y < 124; y += 8)
      sim.execute({ type: 'placeRoad', from: { x: 2, y }, to: { x: 125, y } });
    record(bench('tick 128x128', () => sim.tick(), { budgetMs: 8 }));
  });

  it('a full Month of ticks, 256x256 (staggered budget: under 16 ms per tick)', () => {
    const sim = new Simulation(generateWorld(1, 256));
    record(
      bench(
        'month (30 ticks) 256x256',
        () => {
          for (let i = 0; i < TICKS_PER_MONTH; i++) sim.tick();
        },
        { budgetMs: 16 * TICKS_PER_MONTH, minSamples: 10 },
      ),
    );
  });

  it('a dense, fully built city, 128x128 (utilities every Tick, growth every Month)', () => {
    const sim = new Simulation(denseCity(128));
    record(bench('tick 128x128 dense city', () => sim.tick(), { budgetMs: 8 }));
    record(
      bench(
        'month (30 ticks) 128x128 dense city',
        () => {
          for (let i = 0; i < TICKS_PER_MONTH; i++) sim.tick();
        },
        { budgetMs: 8 * TICKS_PER_MONTH, minSamples: 10 },
      ),
    );
  });

  it('the month-boundary tick of a grown city (PRD worst case: under 16 ms)', () => {
    // The balance pass's city after eight years: about 9,500 residents, services, buses off.
    const city = foundBalanceCity();
    for (let month = 0; month < 96; month++) playMonth(city);
    const sim = city.sim;
    record(
      bench(
        'month-boundary tick, grown city',
        () => {
          for (let t = 0; t < TICKS_PER_MONTH - 1; t++) sim.tick();
          return sim.tick();
        },
        { budgetMs: 16 + 2 * (TICKS_PER_MONTH - 1), minSamples: 6 },
      ),
    );
  });

  it('save size of a large city (PRD: under 2 MB compressed)', async () => {
    const sim = new Simulation(denseCity(256));
    for (let i = 0; i < TICKS_PER_MONTH; i++) sim.tick();
    const bytes = await compressSave(saveWorld(sim.world));
    console.log(`save 256x256 dense city: ${(bytes.length / 1024).toFixed(0)} KiB compressed`);
    expect(bytes.length).toBeLessThan(2 * 1024 * 1024);
  });

  it('worker host: tick due and diff encoded, 128x128', () => {
    const host = new SimHost('4x');
    host.handle({ type: 'init', seed: 1, size: 128 });
    record(bench('host advance 128x128', () => host.advance(125)));
  });

  it('commands with undo, 128x128', () => {
    const sim = new Simulation(generateWorld(2, 128));
    record(
      bench('placeRoad 120 tiles + undo', () => {
        sim.execute({ type: 'placeRoad', from: { x: 4, y: 64 }, to: { x: 123, y: 64 } });
        sim.undo();
      }),
    );
    record(
      bench('bulldoze 32x32 + undo', () => {
        sim.execute({ type: 'bulldoze', from: { x: 10, y: 10 }, to: { x: 41, y: 41 } });
        sim.undo();
      }),
    );
  });

  it('terrain generation', () => {
    record(bench('generateWorld 128', () => generateWorld(7, 128), { minSamples: 10 }));
    record(
      bench('generateWorld 256', () => generateWorld(7, 256), { minSamples: 5, minTimeMs: 200 }),
    );
  });

  it('diff encoding', () => {
    const world = generateWorld(3, 128);
    const changed = Array.from({ length: 500 }, (_, i) => i * 31);
    record(bench('encode 500-tile diff', () => encodeTileDiff(world, changed)));
    record(bench('encode full world 128x128', () => encodeFullWorld(world), { minSamples: 10 }));
  });

  it('writes results', () => {
    writeResults(results);
    expect(results.length).toBeGreaterThan(0);
  });
});
