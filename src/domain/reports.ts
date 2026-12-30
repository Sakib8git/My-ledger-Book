import { monthRange, type MonthKey } from '../lib/date';
import { subtractMoney } from '../lib/money';
import { categoryName } from './categories';
import { buildMonthSummary, type MonthSummary } from './monthly';
import type { FinanceData } from './types';

export type ChangeDirection = 'up' | 'down' | 'flat';

export interface Change {
  previous: number;
  current: number;
  difference: number;
  /**
   * Percentage change relative to the previous value. `null` when the previous value
   * is zero and the current one is not (a percentage is undefined there — the UI
   * shows "New" instead of dividing by zero).
   */
  percent: number | null;
  direction: ChangeDirection;
}

export function compareAmounts(previous: number, current: number): Change {
  const difference = subtractMoney(current, previous);
  const direction: ChangeDirection = difference > 0 ? 'up' : difference < 0 ? 'down' : 'flat';
  let percent: number | null;
  if (previous === 0) percent = current === 0 ? 0 : null;
  else percent = (difference / Math.abs(previous)) * 100;
  return { previous, current, difference, percent, direction };
}

export interface CategoryChange {
  categoryId: string;
  categoryName: string;
  change: Change;
}

export interface MonthComparison {
  base: MonthSummary;
  compare: MonthSummary;
  salary: Change;
  totalSpent: Change;
  monthlySavings: Change;
  netSaved: Change;
  remainingBalance: Change;
  transactionCount: Change;
  categories: CategoryChange[];
}

/** Compares month `compareMonth` against `baseMonth` (e.g. current vs previous). */
export function buildComparison(
  data: FinanceData,
  baseMonth: MonthKey,
  compareMonth: MonthKey,
): MonthComparison {
  const base = buildMonthSummary(data, baseMonth);
  const compare = buildMonthSummary(data, compareMonth);
  const categoryIds = new Set([...Object.keys(base.byCategory), ...Object.keys(compare.byCategory)]);

  const categories = [...categoryIds]
    .map((categoryId) => ({
      categoryId,
      categoryName: categoryName(data.categories, categoryId),
      change: compareAmounts(base.byCategory[categoryId] ?? 0, compare.byCategory[categoryId] ?? 0),
    }))
    .sort(
      (a, b) =>
        Math.max(b.change.previous, b.change.current) -
          Math.max(a.change.previous, a.change.current) ||
        a.categoryName.localeCompare(b.categoryName),
    );

  return {
    base,
    compare,
    salary: compareAmounts(base.salary, compare.salary),
    totalSpent: compareAmounts(base.totalSpent, compare.totalSpent),
    monthlySavings: compareAmounts(base.monthlySavings, compare.monthlySavings),
    netSaved: compareAmounts(base.netSaved, compare.netSaved),
    remainingBalance: compareAmounts(base.remainingBalance, compare.remainingBalance),
    transactionCount: compareAmounts(base.transactionCount, compare.transactionCount),
    categories,
  };
}

/** Month summaries for `count` months ending at `endMonth`, oldest first. */
export function buildTrend(data: FinanceData, endMonth: MonthKey, count: number): MonthSummary[] {
  return monthRange(endMonth, count).map((month) => buildMonthSummary(data, month));
}

/** True when a month has nothing recorded at all (no salary, expenses or savings). */
export function isEmptyMonth(summary: MonthSummary): boolean {
  return (
    summary.salary === 0 &&
    summary.transactionCount === 0 &&
    summary.savedDeposits === 0 &&
    summary.savedWithdrawals === 0
  );
}
