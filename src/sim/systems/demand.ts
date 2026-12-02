/**
 * Residential, commercial and industrial Demand (PRD §5.3), from global ratios plus an
 * external-market baseline, smoothed over time. Integer maths only (ADR-0002); every coefficient
 * lives in `balance.ts`.
 *
 * - Residential rises when jobs outnumber the workforce, and falls with unemployment.
 * - Commercial rises with population (shoppers), and falls when there are too many shops.
 * - Industrial rises with a surplus workforce, and falls when jobs outnumber workers.
 * - A working Airport raises commercial and industrial Demand (decision 33).
 * - Taxes above the neutral rate lower every zone type's Demand; taxes below it raise it.
 * - Residents' average happiness raises or lowers residential Demand.
 */
import { AIRPORT_TYPE } from '../../data/transport';
import { DEMAND, TAX } from '../balance';
import type { Demand, World } from '../world';
import type { CityTotals } from './buildings';

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** `gap / market`, scaled to Demand units and clamped. Integer division, truncated toward zero. */
function ratio(gap: number, market: number): number {
  const denominator = Math.max(market, DEMAND.minimumMarket);
  return clamp(Math.trunc((gap * DEMAND.ratioScale) / denominator), -DEMAND.max, DEMAND.max);
}

export type DemandInputs = Pick<CityTotals, 'population' | 'jobs' | 'commercialJobs'> &
  Partial<Pick<CityTotals, 'operatingAirports' | 'residentHappiness'>> & {
    /** The tax rate in percent (the neutral rate when absent). */
    readonly taxRate?: number;
  };

/** Demand added to every zone type by the tax rate: negative above the neutral rate. */
export function taxDemand(taxRate: number): number {
  return (TAX.neutralRate - taxRate) * TAX.demandPerPoint;
}

/** Residential Demand added by residents' average happiness: negative when they are unhappy. */
export function happinessDemand(happiness: number): number {
  return Math.trunc(((happiness - DEMAND.neutralHappiness) * DEMAND.happinessPercent) / 100);
}

/** Workers among the residents. */
export function workforce(population: number): number {
  return Math.floor((population * DEMAND.workforcePercent) / 100);
}

/** The Demand the city is heading towards right now, before smoothing. */
export function targetDemand({
  population,
  jobs,
  commercialJobs,
  operatingAirports = 0,
  residentHappiness = DEMAND.neutralHappiness,
  taxRate = TAX.neutralRate,
}: DemandInputs): Demand {
  const tax = taxDemand(taxRate);
  const workers = workforce(population);
  const airport = operatingAirports > 0;
  const shopJobsWanted = Math.floor((population * DEMAND.shopJobsPer100Residents) / 100);
  const bound = (value: number): number => clamp(value, -DEMAND.max, DEMAND.max);
  return {
    residential: bound(
      DEMAND.residentialBaseline +
        ratio(jobs - workers, jobs + workers) +
        tax +
        happinessDemand(residentHappiness),
    ),
    commercial: bound(
      DEMAND.commercialBaseline +
        ratio(shopJobsWanted - commercialJobs, shopJobsWanted + commercialJobs) +
        (airport ? AIRPORT_TYPE.demand.commercial : 0) +
        tax,
    ),
    industrial: bound(
      DEMAND.industrialBaseline +
        ratio(workers - jobs, jobs + workers) +
        (airport ? AIRPORT_TYPE.demand.industrial : 0) +
        tax,
    ),
  };
}

/** Moves `current` a fixed share of the way to `target`, always by at least one unit. */
export function smooth(current: number, target: number): number {
  const gap = target - current;
  if (gap === 0) return current;
  const step = Math.trunc((gap * DEMAND.smoothingPercent) / 100);
  return current + (step === 0 ? Math.sign(gap) : step);
}

/** Updates the world's smoothed Demand towards the current target. Runs every Tick. */
export function updateDemand(world: World, totals: DemandInputs): void {
  const target = targetDemand({ taxRate: world.taxRate, ...totals });
  world.demand.residential = smooth(world.demand.residential, target.residential);
  world.demand.commercial = smooth(world.demand.commercial, target.commercial);
  world.demand.industrial = smooth(world.demand.industrial, target.industrial);
}
