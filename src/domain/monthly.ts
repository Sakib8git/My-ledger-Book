import { monthEnd, monthKeyOf, type ISODate, type MonthKey } from '../lib/date';
import { percentOf, subtractMoney, sumMoney } from '../lib/money';
import type { Expense, FinanceData, MonthlyAmount, SavingsTransaction } from './types';

/**
 * The amount in effect for `month`: the latest record at or before that month.
 * Months before the first record resolve to 0. Changing the salary in March
 * therefore never alters January or February.
 */
export function resolveMonthlyAmount(records: MonthlyAmount[], month: MonthKey): number {
  let best: MonthlyAmount | undefined;
  for (const record of records) {
    if (record.month <= month && (!best || record.month > best.month)) best = record;
  }
  return best?.amount ?? 0;
}

/** The record that sets the amount for `month`, which may be from an earlier month. */
export function effectiveMonthlyRecord(
  records: MonthlyAmount[],
  month: MonthKey,
): MonthlyAmount | undefined {
  let best: MonthlyAmount | undefined;
  for (const record of records) {
    if (record.month <= month && (!best || record.month > best.month)) best = record;
  }
  return best;
}

export function expensesForMonth(expenses: Expense[], month: MonthKey): Expense[] {
  return expenses.filter((expense) => monthKeyOf(expense.date) === month);
}

export function savingsForMonth(
  transactions: SavingsTransaction[],
  month: MonthKey,
): SavingsTransaction[] {
  return transactions.filter((t) => monthKeyOf(t.date) === month);
}

/** Accumulated savings: every deposit minus every withdrawal up to and including `date`. */
export function savingsBalanceAsOf(transactions: SavingsTransaction[], date?: ISODate): number {
  return sumMoney(
    transactions
      .filter((t) => date === undefined || t.date <= date)
      .map((t) => (t.type === 'deposit' ? t.amount : -t.amount)),
  );
}

export interface MonthSummary {
  month: MonthKey;
  salary: number;
  /** All expenses dated in the month, manual and recurring, paid and pending. */
  totalSpent: number;
  manualSpent: number;
  recurringSpent: number;
  pendingAmount: number;
  pendingCount: number;
  transactionCount: number;
  /** Monthly Available Savings = salary − total expenses. */
  monthlySavings: number;
  /** monthlySavings as a % of salary (null when there is no salary). */
  savingsRate: number | null;
  spentPercentOfSalary: number | null;
  savedDeposits: number;
  savedWithdrawals: number;
  /** Net amount explicitly moved into savings this month (deposits − withdrawals). */
  netSaved: number;
  /**
   * Cash still available to spend: salary − expenses − net amount moved to savings.
   * Money moved into savings leaves the balance (it is not double-counted) but is
   * never treated as an expense.
   */
  remainingBalance: number;
  /** Total accumulated savings at the end of the month. */
  accumulatedSavings: number;
  savingsGoal: number;
  /** netSaved as a % of the goal (null when no goal is set). */
  goalProgress: number | null;
  /** Spending per category id. */
  byCategory: Record<string, number>;
}

export function buildMonthSummary(data: FinanceData, month: MonthKey): MonthSummary {
  const salary = resolveMonthlyAmount(data.salaries, month);
  const savingsGoal = resolveMonthlyAmount(data.savingsGoals, month);
  const expenses = expensesForMonth(data.expenses, month);
  const savings = savingsForMonth(data.savingsTransactions, month);

  const totalSpent = sumMoney(expenses.map((e) => e.amount));
  const manualSpent = sumMoney(expenses.filter((e) => e.source === 'manual').map((e) => e.amount));
  const recurringSpent = subtractMoney(totalSpent, manualSpent);
  const pending = expenses.filter((e) => e.status === 'pending');

  const byCategory: Record<string, number> = {};
  for (const expense of expenses) {
    byCategory[expense.categoryId] = sumMoney([byCategory[expense.categoryId] ?? 0, expense.amount]);
  }

  const savedDeposits = sumMoney(savings.filter((t) => t.type === 'deposit').map((t) => t.amount));
  const savedWithdrawals = sumMoney(
    savings.filter((t) => t.type === 'withdrawal').map((t) => t.amount),
  );
  const netSaved = subtractMoney(savedDeposits, savedWithdrawals);
  const monthlySavings = subtractMoney(salary, totalSpent);

  return {
    month,
    salary,
    totalSpent,
    manualSpent,
    recurringSpent,
    pendingAmount: sumMoney(pending.map((e) => e.amount)),
    pendingCount: pending.length,
    transactionCount: expenses.length,
    monthlySavings,
    savingsRate: percentOf(monthlySavings, salary),
    spentPercentOfSalary: percentOf(totalSpent, salary),
    savedDeposits,
    savedWithdrawals,
    netSaved,
    remainingBalance: subtractMoney(monthlySavings, netSaved),
    accumulatedSavings: savingsBalanceAsOf(data.savingsTransactions, monthEnd(month)),
    savingsGoal,
    goalProgress: percentOf(netSaved, savingsGoal),
    byCategory,
  };
}

/** The earliest month that holds any data, used to bound history views. */
export function firstDataMonth(data: FinanceData): MonthKey | undefined {
  const months = [
    ...data.expenses.map((e) => monthKeyOf(e.date)),
    ...data.savingsTransactions.map((t) => monthKeyOf(t.date)),
    ...data.salaries.map((s) => s.month),
  ];
  if (months.length === 0) return undefined;
  return months.reduce((min, m) => (m < min ? m : min));
}
