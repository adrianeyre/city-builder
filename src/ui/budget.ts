/**
 * Rows for the budget panel (PRD §4.1, §5.7). Pure, so the panel's sums are unit-tested.
 */
import { budgetExpenses, budgetIncome, type Budget } from '../sim/world';

export interface BudgetRow {
  readonly label: string;
  readonly amount: number;
}

export interface BudgetTable {
  readonly income: readonly BudgetRow[];
  readonly expenses: readonly BudgetRow[];
  readonly totalIncome: number;
  readonly totalExpenses: number;
  /** Income less expenses: what the Month adds to the funds. */
  readonly net: number;
}

export function budgetTable(budget: Budget): BudgetTable {
  const { income, expenses } = budget;
  const totalIncome = budgetIncome(budget);
  const totalExpenses = budgetExpenses(budget);
  return {
    income: [
      { label: 'Residential tax', amount: income.residential },
      { label: 'Commercial tax', amount: income.commercial },
      { label: 'Industrial tax', amount: income.industrial },
    ],
    expenses: [
      { label: 'Services', amount: expenses.services },
      { label: 'Leisure venues', amount: expenses.leisure },
      { label: 'Transport', amount: expenses.transport },
      { label: 'Road maintenance', amount: expenses.roads },
      { label: 'Utilities', amount: expenses.utilities },
    ],
    totalIncome,
    totalExpenses,
    net: totalIncome - totalExpenses,
  };
}

/** Signed money for the net line, for example "+£1,200" or "-£300". */
export function formatNet(value: number): string {
  const amount = `£${Math.abs(value).toLocaleString('en-GB')}`;
  return value < 0 ? `-${amount}` : `+${amount}`;
}
