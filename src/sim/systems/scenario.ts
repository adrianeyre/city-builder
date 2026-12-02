/**
 * Scenario goals (PRD §4.2). At every Month boundary the city's figures are compared with the
 * Scenario's goals. When every goal holds at once, the Scenario is won; when its time runs out
 * first, it is lost. Either way the city carries on as a free city.
 */
import { scenarioById, type Goal, type GoalKind } from '../../data/scenarios';
import { budgetExpenses, budgetIncome, type World } from '../world';
import type { CityTotals } from './buildings';

export interface GoalProgress {
  readonly kind: GoalKind;
  readonly target: number;
  /** The city's current figure for this goal. */
  readonly current: number;
  readonly met: boolean;
}

/** The current figure for a goal. */
function currentFor(world: World, totals: CityTotals, kind: GoalKind): number {
  switch (kind) {
    case 'population':
      return totals.population;
    case 'funds':
      return world.funds;
    case 'happiness':
      return totals.residentHappiness;
    case 'jobs':
      return totals.jobs;
    case 'positiveBudget':
      return budgetIncome(world.lastBudget) - budgetExpenses(world.lastBudget);
  }
}

export function goalMet(goal: Goal, current: number): boolean {
  return goal.kind === 'positiveBudget' ? current >= 0 : current >= goal.target;
}

/** Progress towards every goal of the city's Scenario (empty for a free city). */
export function goalProgress(world: World, totals: CityTotals): GoalProgress[] {
  const scenario = world.scenario ? scenarioById(world.scenario.id) : null;
  if (!scenario) return [];
  return scenario.goals.map((goal) => {
    const current = currentFor(world, totals, goal.kind);
    return { kind: goal.kind, target: goal.target, current, met: goalMet(goal, current) };
  });
}

/** Updates the Scenario's status at a Month boundary. */
export function checkScenario(world: World, monthIndex: number, totals: CityTotals): void {
  const state = world.scenario;
  if (!state || state.status !== 'active') return;
  const scenario = scenarioById(state.id);
  if (!scenario) return;
  // A brand-new city has a zero budget, which is not yet "paying its way".
  const progress = goalProgress(world, totals);
  const started = totals.population > 0;
  if (started && progress.every((p) => p.met)) {
    state.status = 'won';
    state.endedAtMonth = monthIndex;
  } else if (monthIndex >= scenario.months) {
    state.status = 'lost';
    state.endedAtMonth = monthIndex;
  }
}

/** Months left to meet the goals (0 once the time is up), or null for a free city. */
export function monthsLeft(world: World, monthIndex: number): number | null {
  const scenario = world.scenario ? scenarioById(world.scenario.id) : null;
  if (!scenario) return null;
  return Math.max(0, scenario.months - monthIndex);
}
