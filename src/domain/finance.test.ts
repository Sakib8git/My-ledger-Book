import { describe, expect, it } from 'vitest';
import { BUDGET_WARNING_PERCENT, buildBudgetReport, budgetStatus } from './budgets';
import { DomainError } from './errors';
import { buildMonthSummary, resolveMonthlyAmount } from './monthly';
import {
  addCategory,
  addExpense,
  addSavingsTransaction,
  copyBudgets,
  deleteCategory,
  deleteExpense,
  deleteSavingsTransaction,
  setBudget,
  setSalary,
  setSavingsGoal,
  updateExpense,
} from './operations';
import { buildComparison, compareAmounts } from './reports';
import { ctx, emptyData } from './testUtils';
import type { FinanceData } from './types';

function withExpenses(data: FinanceData, items: [string, number, string][]): FinanceData {
  return items.reduce(
    (d, [date, amount, categoryId]) =>
      addExpense(d, { date, amount, categoryId, description: categoryId }, ctx()),
    data,
  );
}

describe('monthly summary', () => {
  it('matches the specification example: ৳22,000 salary, ৳15,000 spent', () => {
    let data = setSalary(emptyData(), '2026-12', 22000, ctx());
    data = withExpenses(data, [
      ['2026-12-02', 9000, 'food'],
      ['2026-12-10', 6000, 'bills'],
    ]);
    const s = buildMonthSummary(data, '2026-12');
    expect(s.salary).toBe(22000);
    expect(s.totalSpent).toBe(15000);
    expect(s.monthlySavings).toBe(7000);
    expect(s.savingsRate).toBeCloseTo(31.818, 2);
    expect(s.transactionCount).toBe(2);
    // Nothing moved to savings yet: remaining balance equals available savings.
    expect(s.remainingBalance).toBe(7000);
    expect(s.accumulatedSavings).toBe(0);
  });

  it('keeps savings transfers separate from expenses and the remaining balance', () => {
    let data = setSalary(emptyData(), '2026-12', 22000, ctx());
    data = withExpenses(data, [['2026-12-02', 15000, 'food']]);
    data = addSavingsTransaction(data, { type: 'deposit', amount: 5000, date: '2026-12-20' }, ctx());
    const s = buildMonthSummary(data, '2026-12');
    expect(s.totalSpent).toBe(15000); // the transfer is NOT an expense
    expect(s.transactionCount).toBe(1);
    expect(s.monthlySavings).toBe(7000);
    expect(s.netSaved).toBe(5000);
    expect(s.remainingBalance).toBe(2000); // 22,000 − 15,000 − 5,000: not double-counted
    expect(s.accumulatedSavings).toBe(5000);
  });

  it('reduces accumulated savings on withdrawal and carries the balance across months', () => {
    let data = setSalary(emptyData(), '2026-11', 20000, ctx());
    data = addSavingsTransaction(data, { type: 'deposit', amount: 8000, date: '2026-11-25' }, ctx());
    data = addSavingsTransaction(data, { type: 'withdrawal', amount: 3000, date: '2026-12-05' }, ctx());
    expect(buildMonthSummary(data, '2026-11').accumulatedSavings).toBe(8000);
    const dec = buildMonthSummary(data, '2026-12');
    expect(dec.accumulatedSavings).toBe(5000);
    expect(dec.netSaved).toBe(-3000);
    // Salary carries forward to December; the withdrawal returns cash to the balance.
    expect(dec.salary).toBe(20000);
    expect(dec.remainingBalance).toBe(23000);
  });

  it('applies salary changes from that month onward without rewriting history', () => {
    let data = setSalary(emptyData(), '2026-01', 20000, ctx());
    data = setSalary(data, '2026-06', 25000, ctx());
    expect(resolveMonthlyAmount(data.salaries, '2025-12')).toBe(0);
    expect(resolveMonthlyAmount(data.salaries, '2026-05')).toBe(20000);
    expect(resolveMonthlyAmount(data.salaries, '2026-06')).toBe(25000);
    expect(resolveMonthlyAmount(data.salaries, '2027-03')).toBe(25000);
    // Setting the same month twice updates rather than duplicating.
    data = setSalary(data, '2026-06', 26000, ctx());
    expect(data.salaries).toHaveLength(2);
  });

  it('handles an empty month without dividing by zero', () => {
    const s = buildMonthSummary(emptyData(), '2026-12');
    expect(s.totalSpent).toBe(0);
    expect(s.savingsRate).toBeNull();
    expect(s.goalProgress).toBeNull();
    expect(s.spentPercentOfSalary).toBeNull();
  });

  it('tracks goal progress from money actually moved to savings', () => {
    let data = setSalary(emptyData(), '2026-12', 22000, ctx());
    data = setSavingsGoal(data, '2026-12', 8000, ctx());
    data = addSavingsTransaction(data, { type: 'deposit', amount: 2000, date: '2026-12-01' }, ctx());
    expect(buildMonthSummary(data, '2026-12').goalProgress).toBe(25);
  });

  it('updates every calculation when an expense is edited or deleted', () => {
    let data = setSalary(emptyData(), '2026-12', 22000, ctx());
    data = withExpenses(data, [['2026-12-02', 4000, 'food']]);
    const id = data.expenses[0].id;
    data = updateExpense(data, id, { amount: 5000, categoryId: 'shopping', date: '2026-11-30', description: 'x' }, ctx());
    expect(buildMonthSummary(data, '2026-12').totalSpent).toBe(0);
    expect(buildMonthSummary(data, '2026-11').byCategory.shopping).toBe(5000);
    data = deleteExpense(data, id, ctx());
    expect(buildMonthSummary(data, '2026-11').totalSpent).toBe(0);
  });
});

describe('savings validation', () => {
  it('rejects withdrawing more than is saved', () => {
    const data = addSavingsTransaction(emptyData(), { type: 'deposit', amount: 1000, date: '2026-12-01' }, ctx());
    expect(() =>
      addSavingsTransaction(data, { type: 'withdrawal', amount: 1500, date: '2026-12-02' }, ctx()),
    ).toThrow(DomainError);
    // A withdrawal dated before the deposit is also rejected.
    expect(() =>
      addSavingsTransaction(data, { type: 'withdrawal', amount: 500, date: '2026-11-30' }, ctx()),
    ).toThrow(/Not enough savings/);
  });

  it('allows a same-day deposit and withdrawal', () => {
    let data = addSavingsTransaction(emptyData(), { type: 'deposit', amount: 500, date: '2026-12-01' }, ctx());
    data = addSavingsTransaction(data, { type: 'withdrawal', amount: 500, date: '2026-12-01' }, ctx());
    expect(buildMonthSummary(data, '2026-12').accumulatedSavings).toBe(0);
  });

  it('blocks deleting a deposit that funds a later withdrawal', () => {
    let data = addSavingsTransaction(emptyData(), { type: 'deposit', amount: 1000, date: '2026-12-01' }, ctx());
    data = addSavingsTransaction(data, { type: 'withdrawal', amount: 800, date: '2026-12-05' }, ctx());
    const depositId = data.savingsTransactions[0].id;
    expect(() => deleteSavingsTransaction(data, depositId)).toThrow(/funds a later withdrawal/);
  });
});

describe('category budgets', () => {
  it(`warns at ${BUDGET_WARNING_PERCENT}% and flags overspending`, () => {
    expect(budgetStatus(3999, 5000)).toBe('ok');
    expect(budgetStatus(4000, 5000)).toBe('warning');
    expect(budgetStatus(5000, 5000)).toBe('reached');
    expect(budgetStatus(5000.01, 5000)).toBe('exceeded');
  });

  it('uses only the selected month and category', () => {
    let data = setBudget(emptyData(), { month: '2026-12', categoryId: 'food', amount: 5000 }, ctx());
    data = withExpenses(data, [
      ['2026-12-03', 2500, 'food'],
      ['2026-12-18', 1500, 'food'],
      ['2026-11-30', 9999, 'food'], // previous month: ignored
      ['2026-12-05', 700, 'transport'], // other category: unbudgeted
    ]);
    const report = buildBudgetReport(data, '2026-12');
    expect(report.rows).toHaveLength(1);
    const food = report.rows[0];
    expect(food.spent).toBe(4000);
    expect(food.remaining).toBe(1000);
    expect(food.percent).toBe(80);
    expect(food.status).toBe('warning');
    expect(report.unbudgeted).toEqual([{ categoryId: 'transport', categoryName: 'Transport', spent: 700 }]);
  });

  it('keeps budgets per month and copies them forward without overwriting', () => {
    let data = setBudget(emptyData(), { month: '2026-11', categoryId: 'food', amount: 5000 }, ctx());
    data = setBudget(data, { month: '2026-11', categoryId: 'shopping', amount: 3000 }, ctx());
    data = setBudget(data, { month: '2026-12', categoryId: 'food', amount: 6000 }, ctx());
    const result = copyBudgets(data, '2026-11', '2026-12', ctx());
    expect(result.copied).toBe(1);
    const dec = result.data.budgets.filter((b) => b.month === '2026-12');
    expect(dec.find((b) => b.categoryId === 'food')?.amount).toBe(6000);
    expect(dec.find((b) => b.categoryId === 'shopping')?.amount).toBe(3000);
    // Setting an existing month/category updates in place.
    const updated = setBudget(result.data, { month: '2026-12', categoryId: 'food', amount: 6500 }, ctx());
    expect(updated.budgets.filter((b) => b.month === '2026-12')).toHaveLength(2);
  });
});

describe('monthly comparison', () => {
  it('computes increases and decreases like the specification', () => {
    expect(compareAmounts(12000, 15000)).toMatchObject({ difference: 3000, percent: 25, direction: 'up' });
    expect(compareAmounts(15000, 12000)).toMatchObject({ difference: -3000, percent: -20, direction: 'down' });
  });

  it('avoids division by zero', () => {
    expect(compareAmounts(0, 500)).toMatchObject({ percent: null, direction: 'up' });
    expect(compareAmounts(0, 0)).toMatchObject({ percent: 0, direction: 'flat' });
    expect(compareAmounts(-1000, 500).percent).toBe(150);
  });

  it('compares categories across two months from real records', () => {
    let data = setSalary(emptyData(), '2026-11', 22000, ctx());
    data = withExpenses(data, [
      ['2026-11-05', 12000, 'food'],
      ['2026-12-05', 15000, 'food'],
      ['2026-12-06', 800, 'transport'],
    ]);
    const cmp = buildComparison(data, '2026-11', '2026-12');
    expect(cmp.totalSpent.percent).toBeCloseTo(31.67, 1);
    expect(cmp.salary.direction).toBe('flat');
    const transport = cmp.categories.find((c) => c.categoryId === 'transport');
    expect(transport?.change).toMatchObject({ previous: 0, current: 800, percent: null });
  });
});

describe('categories', () => {
  it('adds custom categories and protects ones in use', () => {
    let data = addCategory(emptyData(), 'Pets');
    const pets = data.categories.find((c) => c.name === 'Pets');
    expect(pets).toBeDefined();
    expect(() => addCategory(data, 'pets')).toThrow(/already exists/);
    data = addExpense(data, { amount: 300, categoryId: pets!.id, date: '2026-12-01', description: 'Food' }, ctx());
    expect(() => deleteCategory(data, pets!.id)).toThrow(/in use/);
    expect(() => deleteCategory(data, 'food')).toThrow(/Built-in/);
  });
});
