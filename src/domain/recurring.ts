import {
  addDays,
  addMonthsClamped,
  addYearsClamped,
  daysInMonth,
  parseISODate,
  type ISODate,
} from '../lib/date';
import { roundMoney } from '../lib/money';
import type {
  Expense,
  FinanceData,
  RecurrenceFrequency,
  RecurringExpense,
  RecurringStatus,
} from './types';

/**
 * Recurring expense engine.
 *
 * There is no background server: `processRecurring` runs whenever the data is loaded,
 * when the app regains focus and after any change. It is idempotent — running it any
 * number of times on the same day produces the same data — because:
 *
 *  1. each schedule keeps a `nextDueDate` pointer that only moves forward, and
 *  2. every generated expense records `recurringId` + `occurrenceDate` and has a
 *     deterministic id derived from them, so an occurrence that already exists (or that
 *     the user deleted, see `skippedOccurrences`) is never generated a second time —
 *     even if two browser tabs process at once or the due date is moved backwards.
 */

/** Hard cap per schedule per run, so a bad date can never loop forever. */
const MAX_OCCURRENCES_PER_RUN = 1000;

export const FREQUENCY_LABELS: Record<RecurrenceFrequency, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

export function nextOccurrence(
  date: ISODate,
  frequency: RecurrenceFrequency,
  anchorDay: number,
): ISODate {
  switch (frequency) {
    case 'weekly':
      return addDays(date, 7);
    case 'monthly':
      return addMonthsClamped(date, 1, anchorDay);
    case 'yearly':
      return addYearsClamped(date, 1, anchorDay);
  }
}

/**
 * Day of month a monthly/yearly schedule should fall on. A due date on the last day
 * of a short month keeps the start date's later day (a schedule that began on the
 * 31st stays on the 31st in months that have one).
 */
export function deriveAnchorDay(startDate: ISODate, nextDueDate: ISODate): number {
  const due = parseISODate(nextDueDate);
  const start = parseISODate(startDate);
  const isMonthEnd = due.d === daysInMonth(due.y, due.m);
  if (isMonthEnd && start.d > due.d) return start.d;
  return due.d;
}

export function occurrenceKey(recurringId: string, occurrenceDate: ISODate): string {
  return `${recurringId}@${occurrenceDate}`;
}

/** Deterministic id: the same schedule + due date always yields the same expense id. */
export function recurringExpenseId(recurringId: string, occurrenceDate: ISODate): string {
  return `rexp_${recurringId}_${occurrenceDate.replace(/-/g, '')}`;
}

export function buildRecurringExpense(
  schedule: RecurringExpense,
  occurrenceDate: ISODate,
  now: string,
): Expense {
  return {
    id: recurringExpenseId(schedule.id, occurrenceDate),
    createdAt: now,
    updatedAt: now,
    amount: schedule.amount,
    categoryId: schedule.categoryId,
    date: occurrenceDate,
    description: schedule.name,
    paymentMethod: schedule.paymentMethod,
    note: schedule.note,
    source: 'recurring',
    recurringId: schedule.id,
    occurrenceDate,
    status: schedule.autoMarkPaid ? 'paid' : 'pending',
    paidAt: schedule.autoMarkPaid ? occurrenceDate : undefined,
  };
}

export function scheduleStatusFor(
  schedule: Pick<RecurringExpense, 'status' | 'endDate' | 'nextDueDate'>,
): RecurringStatus {
  if (schedule.status === 'paused') return 'paused';
  if (schedule.endDate && schedule.nextDueDate > schedule.endDate) return 'ended';
  return 'active';
}

export interface RecurringRunResult {
  data: FinanceData;
  created: Expense[];
}

/** Generates every occurrence that is due on or before `today` and not yet recorded. */
export function processRecurring(
  data: FinanceData,
  today: ISODate,
  now: string = new Date().toISOString(),
): RecurringRunResult {
  const existingKeys = new Set<string>();
  const existingIds = new Set<string>();
  for (const expense of data.expenses) {
    existingIds.add(expense.id);
    if (expense.recurringId && expense.occurrenceDate) {
      existingKeys.add(occurrenceKey(expense.recurringId, expense.occurrenceDate));
    }
  }

  const created: Expense[] = [];
  let schedulesChanged = false;

  const recurring = data.recurring.map((schedule) => {
    if (schedule.status !== 'active') return schedule;

    const skipped = new Set(schedule.skippedOccurrences);
    let due = schedule.nextDueDate;
    let guard = 0;

    while (
      due <= today &&
      (!schedule.endDate || due <= schedule.endDate) &&
      guard < MAX_OCCURRENCES_PER_RUN
    ) {
      const key = occurrenceKey(schedule.id, due);
      const id = recurringExpenseId(schedule.id, due);
      if (!existingKeys.has(key) && !existingIds.has(id) && !skipped.has(due)) {
        created.push(buildRecurringExpense(schedule, due, now));
        existingKeys.add(key);
        existingIds.add(id);
      }
      due = nextOccurrence(due, schedule.frequency, schedule.anchorDay);
      guard += 1;
    }

    const status = scheduleStatusFor({ ...schedule, nextDueDate: due });
    if (due === schedule.nextDueDate && status === schedule.status) return schedule;
    schedulesChanged = true;
    return { ...schedule, nextDueDate: due, status, updatedAt: now };
  });

  if (!schedulesChanged && created.length === 0) return { data, created };
  return {
    data: { ...data, recurring, expenses: [...data.expenses, ...created] },
    created,
  };
}

interface ScheduleShape {
  id?: string;
  frequency: RecurrenceFrequency;
  nextDueDate: ISODate;
  endDate?: ISODate;
  anchorDay: number;
  skippedOccurrences?: ISODate[];
}

/** Future occurrences of a schedule between `from` and `to` (inclusive). */
export function projectOccurrences(
  schedule: ScheduleShape,
  from: ISODate,
  to: ISODate,
  limit = 60,
): ISODate[] {
  const dates: ISODate[] = [];
  let due = schedule.nextDueDate;
  let guard = 0;
  while (
    due <= to &&
    (!schedule.endDate || due <= schedule.endDate) &&
    dates.length < limit &&
    guard < MAX_OCCURRENCES_PER_RUN
  ) {
    if (due >= from) dates.push(due);
    due = nextOccurrence(due, schedule.frequency, schedule.anchorDay);
    guard += 1;
  }
  return dates;
}

/**
 * How many past-due occurrences a schedule would generate immediately if saved —
 * shown in the form so a start date in the past never silently creates expenses.
 */
export function previewImmediateGeneration(
  schedule: ScheduleShape,
  today: ISODate,
  expenses: Expense[] = [],
): { count: number; first?: ISODate; last?: ISODate } {
  const existing = new Set(
    expenses
      .filter((e) => schedule.id && e.recurringId === schedule.id && e.occurrenceDate)
      .map((e) => e.occurrenceDate as ISODate),
  );
  const skipped = new Set(schedule.skippedOccurrences ?? []);
  const dates = projectOccurrences(schedule, '0000-01-01', today, MAX_OCCURRENCES_PER_RUN).filter(
    (d) => !existing.has(d) && !skipped.has(d),
  );
  return { count: dates.length, first: dates[0], last: dates[dates.length - 1] };
}

/** First occurrence on or after `date` — used when resuming a paused schedule. */
export function firstOccurrenceOnOrAfter(schedule: ScheduleShape, date: ISODate): ISODate {
  let due = schedule.nextDueDate;
  let guard = 0;
  while (due < date && guard < 100_000) {
    due = nextOccurrence(due, schedule.frequency, schedule.anchorDay);
    guard += 1;
  }
  return due;
}

export interface UpcomingOccurrence {
  schedule: RecurringExpense;
  date: ISODate;
}

/** Occurrences of active schedules due in the next `days` days (after today). */
export function upcomingRecurring(
  data: FinanceData,
  today: ISODate,
  days = 30,
): UpcomingOccurrence[] {
  const horizon = addDays(today, days);
  const items: UpcomingOccurrence[] = [];
  for (const schedule of data.recurring) {
    if (schedule.status !== 'active') continue;
    for (const date of projectOccurrences(schedule, today, horizon)) {
      items.push({ schedule, date });
    }
  }
  return items.sort(
    (a, b) => a.date.localeCompare(b.date) || a.schedule.name.localeCompare(b.schedule.name),
  );
}

/** Average monthly cost of a schedule (weekly × 52 / 12, yearly / 12). */
export function monthlyEquivalent(
  schedule: Pick<RecurringExpense, 'amount' | 'frequency'>,
): number {
  switch (schedule.frequency) {
    case 'weekly':
      return roundMoney((schedule.amount * 52) / 12);
    case 'monthly':
      return schedule.amount;
    case 'yearly':
      return roundMoney(schedule.amount / 12);
  }
}
