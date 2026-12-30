import { isValidISODate, isValidMonthKey } from '../lib/date';
import { DEFAULT_CATEGORIES } from '../domain/categories';
import type {
  Category,
  CategoryBudget,
  Expense,
  FinanceData,
  MonthlyAmount,
  RecurringExpense,
  SavingsTransaction,
} from '../domain/types';

export const CURRENT_SCHEMA_VERSION = 1;

export function createEmptyData(now: string = new Date().toISOString()): FinanceData {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    expenses: [],
    salaries: [],
    savingsGoals: [],
    savingsTransactions: [],
    budgets: [],
    recurring: [],
    meta: { createdAt: now },
  };
}

/* Shape guards — tolerant of extra fields, strict on the ones calculations rely on. */

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const optString = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function entityBase(r: Rec, fallbackNow: string) {
  return {
    id: r.id as string,
    createdAt: isString(r.createdAt) ? r.createdAt : fallbackNow,
    updatedAt: isString(r.updatedAt) ? r.updatedAt : fallbackNow,
  };
}

function toCategory(v: unknown): Category | null {
  if (!isRecord(v) || !isString(v.id) || !isString(v.name)) return null;
  return {
    id: v.id,
    name: v.name,
    icon: isString(v.icon) ? v.icon : 'custom',
    isDefault: v.isDefault === true,
  };
}

function toExpense(v: unknown, now: string): Expense | null {
  if (!isRecord(v) || !isString(v.id) || !isAmount(v.amount) || !isString(v.categoryId)) return null;
  if (!isValidISODate(v.date)) return null;
  const source = v.source === 'recurring' ? 'recurring' : 'manual';
  const status = v.status === 'pending' ? 'pending' : 'paid';
  return {
    ...entityBase(v, now),
    amount: v.amount,
    categoryId: v.categoryId,
    date: v.date,
    description: typeof v.description === 'string' ? v.description : '',
    paymentMethod: optString(v.paymentMethod),
    note: optString(v.note),
    source,
    recurringId: source === 'recurring' ? optString(v.recurringId) : undefined,
    occurrenceDate:
      source === 'recurring' && isValidISODate(v.occurrenceDate) ? v.occurrenceDate : undefined,
    status,
    paidAt: status === 'paid' && isValidISODate(v.paidAt) ? v.paidAt : undefined,
  };
}

function toMonthlyAmount(v: unknown, now: string): MonthlyAmount | null {
  if (!isRecord(v) || !isString(v.id) || !isValidMonthKey(v.month) || !isAmount(v.amount)) return null;
  return { ...entityBase(v, now), month: v.month, amount: v.amount };
}

function toSavings(v: unknown, now: string): SavingsTransaction | null {
  if (!isRecord(v) || !isString(v.id) || !isAmount(v.amount) || !isValidISODate(v.date)) return null;
  if (v.type !== 'deposit' && v.type !== 'withdrawal') return null;
  return { ...entityBase(v, now), type: v.type, amount: v.amount, date: v.date, note: optString(v.note) };
}

function toBudget(v: unknown, now: string): CategoryBudget | null {
  if (!isRecord(v) || !isString(v.id) || !isValidMonthKey(v.month) || !isString(v.categoryId)) {
    return null;
  }
  if (!isAmount(v.amount)) return null;
  return { ...entityBase(v, now), month: v.month, categoryId: v.categoryId, amount: v.amount };
}

function toRecurring(v: unknown, now: string): RecurringExpense | null {
  if (!isRecord(v) || !isString(v.id) || !isString(v.name) || !isAmount(v.amount)) return null;
  if (!isString(v.categoryId) || !isValidISODate(v.startDate) || !isValidISODate(v.nextDueDate)) {
    return null;
  }
  const frequency =
    v.frequency === 'weekly' || v.frequency === 'yearly' ? v.frequency : ('monthly' as const);
  const status =
    v.status === 'paused' || v.status === 'ended' ? v.status : ('active' as const);
  const anchorDay =
    typeof v.anchorDay === 'number' && v.anchorDay >= 1 && v.anchorDay <= 31
      ? Math.floor(v.anchorDay)
      : Number(v.nextDueDate.slice(8, 10));
  return {
    ...entityBase(v, now),
    name: v.name,
    amount: v.amount,
    categoryId: v.categoryId,
    frequency,
    startDate: v.startDate,
    endDate: isValidISODate(v.endDate) ? v.endDate : undefined,
    nextDueDate: v.nextDueDate,
    anchorDay,
    status,
    autoMarkPaid: v.autoMarkPaid === true,
    paymentMethod: optString(v.paymentMethod),
    note: optString(v.note),
    skippedOccurrences: arr(v.skippedOccurrences).filter(isValidISODate),
  };
}

function collect<T extends { id: string }>(values: unknown[], map: (v: unknown) => T | null): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const value of values) {
    const item = map(value);
    if (!item || seen.has(item.id)) continue; // drop malformed records and duplicated ids
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export class SchemaError extends Error {}

/**
 * Turns stored or imported JSON into valid FinanceData: upgrades older schema
 * versions, drops malformed records and guarantees the built-in categories exist.
 */
export function normalizeData(raw: unknown, now: string = new Date().toISOString()): FinanceData {
  if (!isRecord(raw)) throw new SchemaError('The data is not a Ledger Book backup.');
  const version = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0;
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new SchemaError('This backup was made by a newer version of Ledger Book.');
  }
  // Future migrations: `if (version < 2) raw = migrateV1toV2(raw)` and so on.

  const categories = collect(arr(raw.categories), toCategory);
  for (const builtIn of DEFAULT_CATEGORIES) {
    if (!categories.some((c) => c.id === builtIn.id)) categories.push({ ...builtIn });
  }

  const meta = isRecord(raw.meta) && isString(raw.meta.createdAt) ? raw.meta.createdAt : now;

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    categories,
    expenses: collect(arr(raw.expenses), (v) => toExpense(v, now)),
    salaries: collect(arr(raw.salaries), (v) => toMonthlyAmount(v, now)),
    savingsGoals: collect(arr(raw.savingsGoals), (v) => toMonthlyAmount(v, now)),
    savingsTransactions: collect(arr(raw.savingsTransactions), (v) => toSavings(v, now)),
    budgets: collect(arr(raw.budgets), (v) => toBudget(v, now)),
    recurring: collect(arr(raw.recurring), (v) => toRecurring(v, now)),
    meta: { createdAt: meta },
  };
}
