/** Plain-language goals for the scenario picker and the goals panel. */
import type { GoalKind } from '../data/scenarios';
import { formatMoney } from './format';

/** "10,000 residents", "£50,000 in funds", "a positive budget". */
export function goalText(kind: GoalKind, target: number): string {
  switch (kind) {
    case 'population':
      return `${target.toLocaleString('en-GB')} residents`;
    case 'jobs':
      return `${target.toLocaleString('en-GB')} jobs`;
    case 'funds':
      return `${formatMoney(target)} in funds`;
    case 'happiness':
      return `average happiness of ${target}`;
    case 'positiveBudget':
      return 'a positive monthly budget';
  }
}

/** The current figure for a goal, as the goals panel shows it. */
export function goalCurrent(kind: GoalKind, current: number): string {
  switch (kind) {
    case 'funds':
    case 'positiveBudget':
      return formatMoney(current);
    default:
      return current.toLocaleString('en-GB');
  }
}
