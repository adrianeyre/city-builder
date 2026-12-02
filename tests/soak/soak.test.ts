/**
 * The soak test (#71). `pnpm test` runs a short soak (two minutes of real play at 4x, about a
 * year and a half in game); `pnpm soak` (and CI) runs the full 30 minutes.
 */
import { describe, expect, it } from 'vitest';
import { runSoak } from './soak';

const MINUTES = Number(process.env['SOAK_MINUTES'] ?? 2);

describe(`soak: ${MINUTES} minutes of play at 4x`, () => {
  it('grows, saves and reloads a city without drifting, crashing or breaking an invariant', () => {
    const result = runSoak({ minutes: MINUTES, reloadEveryMonths: MINUTES >= 30 ? 24 : 3 });
    console.log(
      `Soak: ${result.ticks} ticks, ${result.disasters} disasters (${result.months} months), ${result.reloads} reloads; ` +
        `tick mean ${result.meanTickMs.toFixed(3)} ms, worst ${result.worstTickMs.toFixed(1)} ms; ` +
        `population ${result.population}, funds ${result.funds}, ${result.monthsInDebt} months in debt`,
    );
    expect(result.problems).toEqual([]);
    expect(result.driftedAtMonth).toBeNull();
    expect(result.reloads).toBeGreaterThan(0);
    expect(result.population).toBeGreaterThan(0);
    // The scripted city stays solvent, so every year of the run exercises a working city.
    expect(result.bankrupt).toBe(false);
  }, 600_000);
});
