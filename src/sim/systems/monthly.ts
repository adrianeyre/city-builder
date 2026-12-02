/**
 * Systems that run at each Month boundary (PRD §5.2: "a month boundary triggers budget processing
 * and growth evaluation").
 */
import type { CalendarDate } from '../tick';
import { budgetExpenses, budgetIncome, GameMode, type Budget, type World } from '../world';
import { cityTotals } from './buildings';
import { scheduleDisasters } from './disasters';
import { emptyGrowthReport, runGrowth, type GrowthReport } from './growth';
import { checkScenario } from './scenario';

export interface MonthContext {
  readonly world: World;
  /** The date of the first day of the new Month. */
  readonly date: CalendarDate;
  /** Months completed since the city was founded (1 at the end of the first Month). */
  readonly monthIndex: number;
  /** Systems add the index of every tile they change, so the worker can send a diff. */
  readonly changed: Set<number>;
  /** What growth did this Month (for notifications). */
  readonly growth: GrowthReport;
}

export { emptyGrowthReport };

export interface MonthlySystem {
  readonly name: string;
  run(context: MonthContext): void;
}

/**
 * Settles the monthly budget (PRD §5.7): property tax from every growable Building comes in, and
 * upkeep and maintenance go out. Records it as the last Month's budget and returns it. In Sandbox
 * mode money is unlimited, so the funds do not change.
 */
export function settleBudget(world: World): Budget {
  const { budget } = cityTotals(world);
  if (world.mode !== GameMode.Sandbox) world.funds += budgetIncome(budget) - budgetExpenses(budget);
  world.lastBudget = budget;
  return budget;
}

/**
 * The bankruptcy warning stage (PRD §5.7, Standard mode): counts the Month boundaries in a row at
 * which funds were negative, and resets once the city is solvent again. Sandbox has no debt.
 */
export function updateDebt(world: World): void {
  world.monthsInDebt =
    world.mode !== GameMode.Sandbox && world.funds < 0 ? world.monthsInDebt + 1 : 0;
}

/** Settles the monthly budget, then updates the bankruptcy warning stage. */
export const budgetSystem: MonthlySystem = {
  name: 'budget',
  run: ({ world }) => {
    settleBudget(world);
    updateDebt(world);
  },
};

/** Grows Buildings on zoned Lots and decays those in bad conditions (PRD §5.2a). */
export const growthSystem: MonthlySystem = {
  name: 'growth',
  run: ({ world, monthIndex, changed, growth }) => {
    runGrowth(world, monthIndex, changed, growth);
  },
};

/** Starts scheduled and random disasters (PRD §5.8); they warn first, so nothing happens yet. */
export const disasterSystem: MonthlySystem = {
  name: 'disasters',
  run: ({ world, monthIndex }) => {
    scheduleDisasters(world, monthIndex, cityTotals(world).population);
  },
};

/** Checks the Scenario's goals (PRD §4.2), after the budget and growth have run. */
export const scenarioSystem: MonthlySystem = {
  name: 'scenario',
  run: ({ world, monthIndex }) => {
    checkScenario(world, monthIndex, cityTotals(world));
  },
};

/** Monthly systems in the order they run. */
export const MONTHLY_SYSTEMS: readonly MonthlySystem[] = [
  budgetSystem,
  growthSystem,
  scenarioSystem,
  disasterSystem,
];
