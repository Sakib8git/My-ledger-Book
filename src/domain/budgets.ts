import type { MonthKey } from '../lib/date';
import { subtractMoney, sumMoney } from '../lib/money';
import { categoryName } from './categories';
import { expensesForMonth } from './monthly';
import type { CategoryBudget, FinanceData } from './types';

/** Spending at or above this share of a budget raises a warning. */
export const BUDGET_WARNING_PERCENT = 80;

export type BudgetStatus = 'ok' | 'warning' | 'reached' | 'exceeded';

export function budgetStatus(spent: number, budget: number): BudgetStatus {
  if (budget <= 0) return spent > 0 ? 'exceeded' : 'ok';
  if (spent > budget) return 'exceeded';
  if (spent === budget) return 'reached';
  if ((spent / budget) * 100 >= BUDGET_WARNING_PERCENT) return 'warning';
  return 'ok';
}

export interface BudgetRow {
  budget: CategoryBudget;
  categoryName: string;
  spent: number;
  /** Negative when over budget. */
  remaining: number;
  percent: number;
  status: BudgetStatus;
}

export interface BudgetReport {
  month: MonthKey;
  rows: BudgetRow[];
  totalBudget: number;
  totalSpentInBudgeted: number;
  totalRemaining: number;
  overallPercent: number | null;
  warningCount: number;
  exceededCount: number;
  /** Spending this month in categories without a budget. */
  unbudgeted: { categoryId: string; categoryName: string; spent: number }[];
}

export function budgetsForMonth(budgets: CategoryBudget[], month: MonthKey): CategoryBudget[] {
  return budgets.filter((b) => b.month === month);
}

/** Budget usage from the actual expenses of the given month and category. */
export function buildBudgetReport(data: FinanceData, month: MonthKey): BudgetReport {
  const spentByCategory = new Map<string, number>();
  for (const expense of expensesForMonth(data.expenses, month)) {
    spentByCategory.set(
      expense.categoryId,
      sumMoney([spentByCategory.get(expense.categoryId) ?? 0, expense.amount]),
    );
  }

  const monthBudgets = budgetsForMonth(data.budgets, month);
  const rows: BudgetRow[] = monthBudgets
    .map((budget) => {
      const spent = spentByCategory.get(budget.categoryId) ?? 0;
      return {
        budget,
        categoryName: categoryName(data.categories, budget.categoryId),
        spent,
        remaining: subtractMoney(budget.amount, spent),
        percent: budget.amount > 0 ? (spent / budget.amount) * 100 : 0,
        status: budgetStatus(spent, budget.amount),
      };
    })
    .sort((a, b) => b.percent - a.percent || a.categoryName.localeCompare(b.categoryName));

  const budgeted = new Set(monthBudgets.map((b) => b.categoryId));
  const unbudgeted = [...spentByCategory.entries()]
    .filter(([categoryId, spent]) => !budgeted.has(categoryId) && spent > 0)
    .map(([categoryId, spent]) => ({
      categoryId,
      categoryName: categoryName(data.categories, categoryId),
      spent,
    }))
    .sort((a, b) => b.spent - a.spent);

  const totalBudget = sumMoney(rows.map((r) => r.budget.amount));
  const totalSpentInBudgeted = sumMoney(rows.map((r) => r.spent));

  return {
    month,
    rows,
    totalBudget,
    totalSpentInBudgeted,
    totalRemaining: subtractMoney(totalBudget, totalSpentInBudgeted),
    overallPercent: totalBudget > 0 ? (totalSpentInBudgeted / totalBudget) * 100 : null,
    warningCount: rows.filter((r) => r.status === 'warning' || r.status === 'reached').length,
    exceededCount: rows.filter((r) => r.status === 'exceeded').length,
    unbudgeted,
  };
}

/** The most recent month before `month` that has any budgets (for "copy from"). */
export function latestBudgetMonthBefore(
  budgets: CategoryBudget[],
  month: MonthKey,
): MonthKey | undefined {
  let latest: MonthKey | undefined;
  for (const b of budgets) if (b.month < month && (!latest || b.month > latest)) latest = b.month;
  return latest;
}
