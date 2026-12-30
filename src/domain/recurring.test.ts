import { describe, expect, it } from 'vitest';
import { buildMonthSummary } from './monthly';
import {
  deleteExpense,
  deleteRecurring,
  pauseRecurring,
  resumeRecurring,
  saveRecurring,
  setExpenseStatus,
  setSalary,
  type RecurringInput,
} from './operations';
import {
  deriveAnchorDay,
  monthlyEquivalent,
  previewImmediateGeneration,
  processRecurring,
  upcomingRecurring,
} from './recurring';
import { ctx, emptyData } from './testUtils';
import type { FinanceData } from './types';

const internet: RecurringInput = {
  name: 'Internet Bill',
  amount: 1200,
  categoryId: 'internet',
  frequency: 'monthly',
  startDate: '2026-10-05',
  nextDueDate: '2026-10-05',
  autoMarkPaid: false,
};

function create(input: RecurringInput, today = '2026-12-30'): FinanceData {
  return saveRecurring(emptyData(), input, ctx(today));
}

const generated = (data: FinanceData) => data.expenses.filter((e) => e.source === 'recurring');

describe('recurring expense generation', () => {
  it('catches up every missed occurrence with its original date', () => {
    const { data, created } = processRecurring(create(internet), '2026-12-30');
    expect(created.map((e) => e.date)).toEqual(['2026-10-05', '2026-11-05', '2026-12-05']);
    expect(data.recurring[0].nextDueDate).toBe('2027-01-05');
    expect(created.every((e) => e.status === 'pending' && e.source === 'recurring')).toBe(true);
  });

  it('is idempotent: re-running never creates duplicates', () => {
    const first = processRecurring(create(internet), '2026-12-30').data;
    const second = processRecurring(first, '2026-12-30');
    expect(second.created).toHaveLength(0);
    expect(second.data).toBe(first); // unchanged reference: nothing to save
    const third = processRecurring(processRecurring(first, '2026-12-31').data, '2026-12-31');
    expect(generated(third.data)).toHaveLength(3);
  });

  it('never duplicates an occurrence even if the due date is moved back', () => {
    let data = processRecurring(create(internet), '2026-12-30').data;
    const schedule = data.recurring[0];
    data = saveRecurring(data, { ...internet, nextDueDate: '2026-11-05' }, ctx(), schedule.id);
    data = processRecurring(data, '2026-12-30').data;
    expect(generated(data)).toHaveLength(3);
    expect(data.recurring[0].nextDueDate).toBe('2027-01-05');
  });

  it('dedupes concurrent processing by deterministic id', () => {
    const base = create(internet);
    const tabA = processRecurring(base, '2026-12-30').created;
    const tabB = processRecurring(base, '2026-12-30').created;
    expect(tabA.map((e) => e.id)).toEqual(tabB.map((e) => e.id));
  });

  it('does not regenerate an occurrence the user deleted', () => {
    let data = processRecurring(create(internet), '2026-12-30').data;
    const nov = generated(data).find((e) => e.date === '2026-11-05')!;
    data = deleteExpense(data, nov.id, ctx());
    expect(data.recurring[0].skippedOccurrences).toEqual(['2026-11-05']);
    data = saveRecurring(data, { ...internet, nextDueDate: '2026-10-05' }, ctx(), data.recurring[0].id);
    data = processRecurring(data, '2026-12-30').data;
    expect(generated(data).map((e) => e.date).sort()).toEqual(['2026-10-05', '2026-12-05']);
  });

  it('does nothing until the start date arrives', () => {
    const future = create({ ...internet, startDate: '2027-01-10', nextDueDate: '2027-01-10' });
    expect(processRecurring(future, '2026-12-30').created).toHaveLength(0);
    expect(processRecurring(future, '2027-01-10').created.map((e) => e.date)).toEqual(['2027-01-10']);
  });

  it('keeps a 31st-of-month schedule on the last day of short months', () => {
    const rent = create({ ...internet, name: 'Rent', startDate: '2027-01-31', nextDueDate: '2027-01-31' });
    expect(rent.recurring[0].anchorDay).toBe(31);
    const { created } = processRecurring(rent, '2027-05-31');
    expect(created.map((e) => e.date)).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
      '2027-05-31',
    ]);
    expect(deriveAnchorDay('2027-01-31', '2027-02-28')).toBe(31);
    expect(deriveAnchorDay('2027-01-15', '2027-02-20')).toBe(20);
  });

  it('supports weekly and yearly schedules', () => {
    const weekly = create({ ...internet, frequency: 'weekly', startDate: '2026-12-01', nextDueDate: '2026-12-01' });
    expect(processRecurring(weekly, '2026-12-30').created.map((e) => e.date)).toEqual([
      '2026-12-01',
      '2026-12-08',
      '2026-12-15',
      '2026-12-22',
      '2026-12-29',
    ]);
    const yearly = create({ ...internet, frequency: 'yearly', startDate: '2024-02-29', nextDueDate: '2024-02-29' });
    expect(processRecurring(yearly, '2026-12-30').created.map((e) => e.date)).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
    ]);
  });

  it('stops at the end date and marks the schedule ended', () => {
    const data = create({ ...internet, endDate: '2026-11-20' });
    const result = processRecurring(data, '2026-12-30');
    expect(result.created.map((e) => e.date)).toEqual(['2026-10-05', '2026-11-05']);
    expect(result.data.recurring[0].status).toBe('ended');
  });

  it('skips paused schedules and resumes without back-filling the pause', () => {
    let data = processRecurring(create(internet, '2026-10-10'), '2026-10-10').data; // Oct generated
    data = pauseRecurring(data, data.recurring[0].id, ctx('2026-10-10'));
    data = processRecurring(data, '2026-12-30').data;
    expect(generated(data)).toHaveLength(1);
    data = resumeRecurring(data, data.recurring[0].id, ctx('2026-12-30'));
    expect(data.recurring[0].nextDueDate).toBe('2027-01-05');
    expect(processRecurring(data, '2026-12-30').created).toHaveLength(0);
  });

  it('auto-marks paid when configured and lets pending ones be marked paid', () => {
    const auto = processRecurring(create({ ...internet, autoMarkPaid: true }), '2026-10-05');
    expect(auto.created[0]).toMatchObject({ status: 'paid', paidAt: '2026-10-05' });

    const manual = processRecurring(create(internet), '2026-10-05').data;
    const paid = setExpenseStatus(manual, manual.expenses[0].id, 'paid', ctx('2026-10-07'));
    expect(paid.expenses[0]).toMatchObject({ status: 'paid', paidAt: '2026-10-07' });
  });

  it('counts generated expenses in monthly spending exactly once', () => {
    let data = setSalary(create(internet), '2026-10', 22000, ctx());
    data = processRecurring(data, '2026-12-30').data;
    data = processRecurring(data, '2026-12-30').data;
    const dec = buildMonthSummary(data, '2026-12');
    expect(dec.totalSpent).toBe(1200);
    expect(dec.recurringSpent).toBe(1200);
    expect(dec.pendingCount).toBe(1);
    expect(dec.remainingBalance).toBe(20800);
  });

  it('changing the schedule amount does not rewrite past expenses', () => {
    let data = processRecurring(create(internet), '2026-12-30').data;
    data = saveRecurring(data, { ...internet, amount: 1500, nextDueDate: '2027-01-05' }, ctx(), data.recurring[0].id);
    data = processRecurring(data, '2027-01-05').data;
    expect(generated(data).map((e) => e.amount)).toEqual([1200, 1200, 1200, 1500]);
  });

  it('keeps or removes generated history when a schedule is deleted', () => {
    const data = processRecurring(create(internet), '2026-12-30').data;
    const id = data.recurring[0].id;
    expect(deleteRecurring(data, id, { keepTransactions: true }).expenses).toHaveLength(3);
    expect(deleteRecurring(data, id, { keepTransactions: false }).expenses).toHaveLength(0);
  });

  it('previews past-due generation and lists upcoming occurrences', () => {
    const data = create(internet);
    expect(previewImmediateGeneration(data.recurring[0], '2026-12-30')).toEqual({
      count: 3,
      first: '2026-10-05',
      last: '2026-12-05',
    });
    const processed = processRecurring(data, '2026-12-30').data;
    const upcoming = upcomingRecurring(processed, '2026-12-30', 45);
    expect(upcoming.map((u) => u.date)).toEqual(['2027-01-05', '2027-02-05']);
  });

  it('normalises cost to a monthly equivalent', () => {
    expect(monthlyEquivalent({ amount: 120, frequency: 'weekly' })).toBe(520);
    expect(monthlyEquivalent({ amount: 1200, frequency: 'yearly' })).toBe(100);
  });
});
