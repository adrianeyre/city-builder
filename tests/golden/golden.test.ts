/**
 * Golden-seed regression tests (PRD §9). Each scenario's metrics are compared with the committed
 * file in `tests/golden/snapshots/`. A change there must be deliberate: run `pnpm golden:update`,
 * then review and commit the diff. In CI new or changed snapshots are never written, so a missing
 * or stale snapshot fails the build.
 */
import { describe, expect, it } from 'vitest';
import { runGolden } from './harness';
import { GOLDEN_SCENARIOS } from './scenarios';

describe('golden-seed regression', () => {
  it.each(GOLDEN_SCENARIOS.map((s) => [s.name, s] as const))('%s', async (name, scenario) => {
    const result = runGolden(scenario);
    // Every Command in the script still does something.
    expect(result.commandEffects.every((n) => n > 0)).toBe(true);
    await expect(`${JSON.stringify(result, null, 2)}\n`).toMatchFileSnapshot(
      `./snapshots/${name}.json`,
    );
  });

  it('road load measurably drops when a rail link is added (#46)', () => {
    const scenario = (name: string) => GOLDEN_SCENARIOS.find((s) => s.name === name)!;
    const road = runGolden(scenario('commuter-town'));
    const rail = runGolden(scenario('rail-commuter-town'));
    road.checkpoints.forEach((without, k) => {
      const withRail = rail.checkpoints[k]!;
      expect(without.population, `month ${without.month}`).toBeGreaterThan(0);
      expect(withRail.layers.ridership, `month ${without.month}`).toBeGreaterThan(0);
      // Less than three quarters of the road load once commuters can take the train.
      expect(withRail.layers.traffic * 4, `month ${without.month}`).toBeLessThan(
        without.layers.traffic * 3,
      );
    });
  });

  it('services measurably change outcomes: crime, land value, levels and population (#76)', () => {
    const scenario = (name: string) => GOLDEN_SCENARIOS.find((s) => s.name === name)!;
    const bare = runGolden(scenario('lakeside-town'));
    const served = runGolden(scenario('serviced-town'));
    for (const month of [12, 24, 36]) {
      const without = bare.checkpoints.find((c) => c.month === month)!;
      const withServices = served.checkpoints.find((c) => c.month === month)!;
      // Police lower crime, schools raise land value, and Buildings climb levels with it.
      expect(withServices.layers.crime, `month ${month}`).toBeLessThan(without.layers.crime);
      expect(withServices.layers.landValue, `month ${month}`).toBeGreaterThan(
        without.layers.landValue,
      );
      expect(withServices.layers.happiness, `month ${month}`).toBeGreaterThan(
        without.layers.happiness,
      );
      expect(
        withServices.levels.medium + withServices.levels.large,
        `month ${month}`,
      ).toBeGreaterThan(without.levels.medium + without.levels.large);
      expect(withServices.population, `month ${month}`).not.toBe(without.population);
    }
  });

  it('high-density zones grow where land value allows (#74)', () => {
    const dense = runGolden(GOLDEN_SCENARIOS.find((s) => s.name === 'dense-town')!);
    const last = dense.checkpoints.at(-1)!;
    expect(last.highDensity).toBeGreaterThan(0);
    expect(last.taxRate).toBe(12);
  });

  it('runs headlessly and deterministically', () => {
    const scenario = GOLDEN_SCENARIOS[0]!;
    const short = { ...scenario, checkpoints: [2] };
    expect(runGolden(short)).toEqual(runGolden(short));
    expect(typeof window).toBe('undefined');
  });
});
