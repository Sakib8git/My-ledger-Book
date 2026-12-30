import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Expense } from '../domain/types';
import { currentMonthKey, type MonthKey } from '../lib/date';
import { ExpenseFormModal } from '../features/expenses/ExpenseFormModal';
import { SalaryFormModal } from '../features/settings/SalaryFormModal';

interface AppUIValue {
  /** Month shown on the dashboard, expenses, budgets and savings pages. */
  month: MonthKey;
  setMonth: (month: MonthKey) => void;
  openExpenseForm: (expense?: Expense) => void;
  openSalaryForm: (month?: MonthKey) => void;
}

const AppUIContext = createContext<AppUIValue | null>(null);

export function AppUIProvider({ children }: { children: ReactNode }) {
  const [month, setMonth] = useState<MonthKey>(() => currentMonthKey());
  const [expenseForm, setExpenseForm] = useState<{ open: boolean; expense?: Expense }>({ open: false });
  const [salaryForm, setSalaryForm] = useState<{ open: boolean; month?: MonthKey }>({ open: false });

  const openExpenseForm = useCallback((expense?: Expense) => setExpenseForm({ open: true, expense }), []);
  const openSalaryForm = useCallback((m?: MonthKey) => setSalaryForm({ open: true, month: m }), []);

  const value = useMemo(
    () => ({ month, setMonth, openExpenseForm, openSalaryForm }),
    [month, openExpenseForm, openSalaryForm],
  );

  return (
    <AppUIContext.Provider value={value}>
      {children}
      <ExpenseFormModal
        open={expenseForm.open}
        expense={expenseForm.expense}
        defaultMonth={month}
        onClose={() => setExpenseForm({ open: false })}
      />
      <SalaryFormModal
        open={salaryForm.open}
        month={salaryForm.month ?? month}
        onClose={() => setSalaryForm({ open: false })}
      />
    </AppUIContext.Provider>
  );
}

export function useAppUI(): AppUIValue {
  const ctx = useContext(AppUIContext);
  if (!ctx) throw new Error('useAppUI must be used inside AppUIProvider');
  return ctx;
}
