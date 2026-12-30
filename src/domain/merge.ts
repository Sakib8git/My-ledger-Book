import { occurrenceKey } from './recurring';
import type { Entity, FinanceData } from './types';

/**
 * Merging two copies of a user's data without duplicates. Used when importing the
 * browser's local data into an account, and when a save conflicts with a change
 * made on another device.
 *
 * Rules, per collection:
 *  - Records are matched by id. When both sides have the same id, `prefer` decides:
 *    'base' keeps the base copy (import: the account's data wins), 'newer' keeps the
 *    copy with the later `updatedAt` (conflict resolution).
 *  - Natural keys are de-duplicated too, so the same thing recorded twice under
 *    different ids is kept once: a recurring occurrence (schedule + due date), the
 *    salary or savings goal of a month, and a category's budget for a month.
 */

export type MergePreference = 'base' | 'newer';

export interface MergeResult {
  data: FinanceData;
  /** Records taken from the incoming copy that the base did not have. */
  added: Record<CollectionName, number>;
}

export type CollectionName =
  | 'categories'
  | 'expenses'
  | 'salaries'
  | 'savingsGoals'
  | 'savingsTransactions'
  | 'budgets'
  | 'recurring';

function pick<T extends Entity>(a: T, b: T, prefer: MergePreference): T {
  if (prefer === 'base') return a;
  return b.updatedAt > a.updatedAt ? b : a;
}

function mergeEntities<T extends Entity>(
  base: T[],
  incoming: T[],
  prefer: MergePreference,
  naturalKey?: (item: T) => string | undefined,
): { items: T[]; added: number } {
  const byId = new Map(base.map((item) => [item.id, item]));
  const byKey = new Map<string, string>();
  if (naturalKey) {
    for (const item of base) {
      const key = naturalKey(item);
      if (key) byKey.set(key, item.id);
    }
  }
  let added = 0;
  for (const item of incoming) {
    const existing = byId.get(item.id);
    if (existing) {
      byId.set(item.id, pick(existing, item, prefer));
      continue;
    }
    const key = naturalKey?.(item);
    const keyOwner = key ? byKey.get(key) : undefined;
    if (keyOwner) {
      // Same real-world record under another id: keep one copy only.
      const owner = byId.get(keyOwner) as T;
      if (prefer === 'newer' && item.updatedAt > owner.updatedAt) {
        byId.delete(keyOwner);
        byId.set(item.id, item);
        if (key) byKey.set(key, item.id);
      }
      continue;
    }
    byId.set(item.id, item);
    if (key) byKey.set(key, item.id);
    added += 1;
  }
  return { items: [...byId.values()], added };
}

export function mergeFinanceData(base: FinanceData, incoming: FinanceData, prefer: MergePreference): MergeResult {
  const expenses = mergeEntities(base.expenses, incoming.expenses, prefer, (e) =>
    e.recurringId && e.occurrenceDate ? occurrenceKey(e.recurringId, e.occurrenceDate) : undefined,
  );
  const salaries = mergeEntities(base.salaries, incoming.salaries, prefer, (s) => s.month);
  const savingsGoals = mergeEntities(base.savingsGoals, incoming.savingsGoals, prefer, (s) => s.month);
  const savingsTransactions = mergeEntities(base.savingsTransactions, incoming.savingsTransactions, prefer);
  const budgets = mergeEntities(base.budgets, incoming.budgets, prefer, (b) => `${b.month}|${b.categoryId}`);
  const recurring = mergeEntities(base.recurring, incoming.recurring, prefer);

  // Categories have no timestamps: union by id, then by name (case-insensitive).
  const categories = [...base.categories];
  let addedCategories = 0;
  for (const category of incoming.categories) {
    const clash = categories.some(
      (c) => c.id === category.id || c.name.toLowerCase() === category.name.toLowerCase(),
    );
    if (!clash) {
      categories.push(category);
      addedCategories += 1;
    }
  }

  // Merged schedules keep every skipped occurrence from both sides.
  const skipped = new Map<string, Set<string>>();
  for (const s of [...base.recurring, ...incoming.recurring]) {
    const set = skipped.get(s.id) ?? new Set<string>();
    s.skippedOccurrences.forEach((d) => set.add(d));
    skipped.set(s.id, set);
  }
  const mergedRecurring = recurring.items.map((s) => ({
    ...s,
    skippedOccurrences: [...(skipped.get(s.id) ?? [])].sort(),
  }));

  return {
    data: {
      ...base,
      categories,
      expenses: expenses.items,
      salaries: salaries.items,
      savingsGoals: savingsGoals.items,
      savingsTransactions: savingsTransactions.items,
      budgets: budgets.items,
      recurring: mergedRecurring,
      meta: { createdAt: base.meta.createdAt < incoming.meta.createdAt ? base.meta.createdAt : incoming.meta.createdAt },
    },
    added: {
      categories: addedCategories,
      expenses: expenses.added,
      salaries: salaries.added,
      savingsGoals: savingsGoals.added,
      savingsTransactions: savingsTransactions.added,
      budgets: budgets.added,
      recurring: recurring.added,
    },
  };
}

/** Total number of user records (built-in categories excluded). */
export function countRecords(data: FinanceData): number {
  return (
    data.expenses.length +
    data.salaries.length +
    data.savingsGoals.length +
    data.savingsTransactions.length +
    data.budgets.length +
    data.recurring.length +
    data.categories.filter((c) => !c.isDefault).length
  );
}

/**
 * Records of `expected` that `actual` does not contain — used to verify an import.
 * A record counts as present when its id exists, or when a record with the same
 * natural key exists (the merge keeps one copy of those).
 */
export function missingRecords(expected: FinanceData, actual: FinanceData): string[] {
  const missing: string[] = [];
  const check = <T extends { id: string }>(name: string, a: T[], b: T[], key?: (x: T) => string | undefined) => {
    const ids = new Set(b.map((x) => x.id));
    const keys = new Set(key ? b.map(key).filter(Boolean) : []);
    for (const item of a) {
      const k = key?.(item);
      if (!ids.has(item.id) && !(k && keys.has(k))) missing.push(`${name}:${item.id}`);
    }
  };
  check('expenses', expected.expenses, actual.expenses, (e) =>
    e.recurringId && e.occurrenceDate ? occurrenceKey(e.recurringId, e.occurrenceDate) : undefined,
  );
  check('salaries', expected.salaries, actual.salaries, (s) => s.month);
  check('savingsGoals', expected.savingsGoals, actual.savingsGoals, (s) => s.month);
  check('savingsTransactions', expected.savingsTransactions, actual.savingsTransactions);
  check('budgets', expected.budgets, actual.budgets, (b) => `${b.month}|${b.categoryId}`);
  check('recurring', expected.recurring, actual.recurring);
  check(
    'categories',
    expected.categories.filter((c) => !c.isDefault),
    actual.categories,
    (c) => c.name.toLowerCase(),
  );
  return missing;
}
