import { useMemo } from 'react';
import { buildBudgetReport } from '../domain/budgets';
import { buildMonthSummary } from '../domain/monthly';
import type { Category } from '../domain/types';
import type { MonthKey } from '../lib/date';
import { useFinance } from './FinanceProvider';

export function useCategoryMap(): Map<string, Category> {
  const { data } = useFinance();
  return useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
}

export function useMonthSummary(month: MonthKey) {
  const { data } = useFinance();
  return useMemo(() => buildMonthSummary(data, month), [data, month]);
}

export function useBudgetReport(month: MonthKey) {
  const { data } = useFinance();
  return useMemo(() => buildBudgetReport(data, month), [data, month]);
}

/** Categories sorted for pickers: built-ins in their order, then custom ones A–Z, "Others" last. */
export function useSortedCategories(): Category[] {
  const { data } = useFinance();
  return useMemo(() => {
    const builtIn = data.categories.filter((c) => c.isDefault && c.id !== 'others');
    const custom = data.categories.filter((c) => !c.isDefault).sort((a, b) => a.name.localeCompare(b.name));
    const others = data.categories.filter((c) => c.id === 'others');
    return [...builtIn, ...custom, ...others];
  }, [data.categories]);
}
