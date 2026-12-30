import { describe, expect, it } from 'vitest';
import { mergeFinanceData, missingRecords } from './merge';
import { addCategory, addExpense, saveRecurring, setSalary, updateExpense } from './operations';
import { processRecurring } from './recurring';
import { ctx, emptyData } from './testUtils';

const later = { now: '2026-12-31T09:00:00.000Z', today: '2026-12-31' };

describe('mergeFinanceData', () => {
  it('unions records by id, keeping the base copy for imports', () => {
    const base = addExpense(emptyData(), { amount: 100, categoryId: 'food', date: '2026-12-01', description: 'A' }, ctx());
    const id = base.expenses[0].id;
    const incoming = updateExpense(base, id, { amount: 999, categoryId: 'food', date: '2026-12-01', description: 'A edited' }, later);
    const withNew = addExpense(incoming, { amount: 50, categoryId: 'food', date: '2026-12-02', description: 'B' }, ctx());
    const { data, added } = mergeFinanceData(base, withNew, 'base');
    expect(data.expenses).toHaveLength(2);
    expect(data.expenses.find((e) => e.id === id)?.amount).toBe(100);
    expect(added.expenses).toBe(1);
  });

  it('keeps the newer edit when resolving a conflict', () => {
    const base = addExpense(emptyData(), { amount: 100, categoryId: 'food', date: '2026-12-01', description: 'A' }, ctx());
    const id = base.expenses[0].id;
    const incoming = updateExpense(base, id, { amount: 999, categoryId: 'food', date: '2026-12-01', description: 'A' }, later);
    expect(mergeFinanceData(base, incoming, 'newer').data.expenses[0].amount).toBe(999);
    expect(mergeFinanceData(incoming, base, 'newer').data.expenses[0].amount).toBe(999);
  });

  it('de-duplicates natural keys: recurring occurrences and monthly salary', () => {
    let a = setSalary(emptyData(), '2026-12', 22000, ctx());
    a = saveRecurring(a, { name: 'Rent', amount: 8000, categoryId: 'rent', frequency: 'monthly', startDate: '2026-12-01', nextDueDate: '2026-12-01', autoMarkPaid: true }, ctx());
    a = processRecurring(a, '2026-12-30', ctx().now).data;
    // Another copy recorded the same occurrence and month under different ids.
    const b = {
      ...a,
      expenses: a.expenses.map((e) => ({ ...e, id: `${e.id}-copy` })),
      salaries: a.salaries.map((s) => ({ ...s, id: `${s.id}-copy` })),
    };
    const { data, added } = mergeFinanceData(a, b, 'base');
    expect(data.expenses).toHaveLength(1);
    expect(data.salaries).toHaveLength(1);
    expect(added).toMatchObject({ expenses: 0, salaries: 0 });
    expect(missingRecords(b, data)).toEqual([]);
  });

  it('merges custom categories by name and skipped occurrences from both sides', () => {
    const a = addCategory(emptyData(), 'Pets');
    const b = addCategory(addCategory(emptyData(), 'pets'), 'Garden');
    const merged = mergeFinanceData(a, b, 'base').data;
    expect(merged.categories.filter((c) => !c.isDefault).map((c) => c.name)).toEqual(['Pets', 'Garden']);
  });

  it('reports records that did not make it across', () => {
    const local = addExpense(emptyData(), { amount: 10, categoryId: 'food', date: '2026-12-01', description: 'x' }, ctx());
    expect(missingRecords(local, emptyData())).toEqual([`expenses:${local.expenses[0].id}`]);
    expect(missingRecords(local, local)).toEqual([]);
  });
});
