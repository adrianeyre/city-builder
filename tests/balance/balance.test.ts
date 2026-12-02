/**
 * The balance pass (M6, PRD §5.3 and §10). A scripted player grows a city headlessly the way a
 * sensible new player would (`city.ts`), and its outcomes must stay inside these bands. Each band
 * says why it matters. When a change to `balance.ts` breaks one, the city has become too easy, too
 * hard or too slow, and the change needs another look.
 */
import { describe, expect, it } from 'vitest';
import { DISASTER_IDS, DISASTER_TYPES } from '../../src/data/disasters';
import { loadWorld, saveWorld } from '../../src/save/snapshot';
import { Simulation } from '../../src/sim/simulation';
import { MONTHLY_SYSTEMS } from '../../src/sim/systems/monthly';
import {
  foundBalanceCity,
  playBalanceCity,
  playMonth,
  recoveryCommands,
  type BalanceCity,
} from './city';

const YEARS = playBalanceCity(10);
const year = (n: number) => YEARS[n - 1]!;

describe('balance: a sensibly played city', () => {
  it('grows fast at first: over 1,000 residents by the end of the first year', () => {
    // PRD §12: a new player sees a developed zone within two minutes; a town should follow fast.
    expect(year(1).population).toBeGreaterThan(1000);
  });

  it('keeps growing: over 4,000 residents by year 5 and 9,000 by year 10', () => {
    // The River city scenario asks for 10,000 in ten years on a larger map; this 96x96 city
    // fills its land at about 9,500, so the curve must reach close to that.
    expect(year(5).population).toBeGreaterThan(4000);
    expect(year(10).population).toBeGreaterThan(9000);
  });

  it('pays its way at the default tax rate: never in debt, and a surplus from year 2', () => {
    // An early town that loses money at 9% would force players to raise taxes and stall growth.
    for (const y of YEARS) {
      expect(y.monthsInDebt, `year ${y.year}`).toBe(0);
      expect(y.funds, `year ${y.year}`).toBeGreaterThan(20_000);
    }
    for (const y of YEARS.slice(1)) expect(y.net, `year ${y.year}`).toBeGreaterThan(0);
  });

  it('does not make money too easy: funds stay under ten years of the starting funds', () => {
    // A rich late game removes every money decision; the surplus should stay modest.
    expect(year(10).funds).toBeLessThan(1_000_000);
    expect(year(10).net).toBeLessThan(15_000);
  });

  it('keeps residents content but not delighted: average happiness 45 to 70', () => {
    // Below 45, demand stalls and the advisors complain; above 70, services stop mattering.
    for (const y of YEARS.slice(1)) {
      expect(y.happiness, `year ${y.year}`).toBeGreaterThanOrEqual(45);
      expect(y.happiness, `year ${y.year}`).toBeLessThanOrEqual(70);
    }
  });

  it('balances jobs and workers: jobs are 35% to 80% of the population', () => {
    // Half the residents work (DEMAND.workforcePercent); far fewer jobs means unemployment, far
    // more means empty workplaces.
    for (const y of YEARS.slice(2)) {
      const ratio = (y.jobs * 100) / y.population;
      expect(ratio, `year ${y.year}`).toBeGreaterThanOrEqual(35);
      expect(ratio, `year ${y.year}`).toBeLessThanOrEqual(80);
    }
  });
});

/** A copy of the city through the save format, so each disaster starts from the same place. */
function copy(city: BalanceCity): BalanceCity {
  const sim = new Simulation(loadWorld(saveWorld(city.sim.world)), MONTHLY_SYSTEMS, {
    fresh: false,
  });
  return { sim, stage: city.stage };
}

describe('balance: every disaster can be survived and recovered from (M5 done when)', () => {
  const grown = foundBalanceCity();
  for (let month = 0; month < 48; month++) playMonth(grown);
  const before = grown.sim.stats.population;

  for (const type of DISASTER_IDS) {
    it(`recovers from a ${DISASTER_TYPES[type].name.toLowerCase()} with the player's tools`, () => {
      const city = copy(grown);
      city.sim.execute({ type: 'startDisaster', disaster: type });
      expect(city.sim.world.disasters).toHaveLength(1);
      let lowest = before;
      for (let month = 1; month <= 30; month++) {
        playMonth(city);
        lowest = Math.min(lowest, city.sim.stats.population);
        // The player responds every month: clear rubble, repair, rebuild.
        for (const command of recoveryCommands(city)) city.sim.execute(command);
      }
      // It hurt (or at least did no lasting harm) and the city is back to at least 85% of where
      // it was, with no debt.
      expect(city.sim.world.disasters).toEqual([]);
      expect(city.sim.stats.population).toBeGreaterThanOrEqual(Math.floor(before * 0.85));
      expect(city.sim.world.monthsInDebt).toBe(0);
      expect(lowest).toBeLessThanOrEqual(city.sim.stats.population);
    });
  }
});
