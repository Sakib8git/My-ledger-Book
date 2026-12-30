import type { ISODate, MonthKey } from '../lib/date';

/**
 * Domain model.
 *
 * Every persisted record is a flat entity with a string id and timestamps, so each
 * collection maps directly onto a Firestore collection or a MongoDB collection.
 * Reports and monthly summaries are *derived* from these records on demand and are
 * never stored, so they can never go stale or disagree with the transactions.
 */

export interface Entity {
  id: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export interface Category {
  id: string;
  name: string;
  /** Key into the icon map in the UI layer. */
  icon: string;
  isDefault: boolean;
}

export type ExpenseSource = 'manual' | 'recurring';
export type PaymentStatus = 'paid' | 'pending';

export interface Expense extends Entity {
  amount: number;
  categoryId: string;
  /** The date the expense belongs to. Never changed by the system after creation. */
  date: ISODate;
  description: string;
  paymentMethod?: string;
  note?: string;
  source: ExpenseSource;
  /** Recurring schedule that generated this expense (source === 'recurring'). */
  recurringId?: string;
  /**
   * Scheduled due date this expense was generated for. Together with `recurringId`
   * it forms the de-duplication key, and it stays fixed even if `date` is edited.
   */
  occurrenceDate?: ISODate;
  status: PaymentStatus;
  paidAt?: ISODate;
}

export type SavingsTransactionType = 'deposit' | 'withdrawal';

/** Money explicitly moved into (deposit) or out of (withdrawal) savings. Never an expense. */
export interface SavingsTransaction extends Entity {
  type: SavingsTransactionType;
  amount: number;
  date: ISODate;
  note?: string;
}

/**
 * A monthly amount that applies from `month` onward until a later record replaces it.
 * Used for salary and the monthly savings goal, so changing them never rewrites the
 * history of earlier months.
 */
export interface MonthlyAmount extends Entity {
  month: MonthKey;
  amount: number;
}

/** Spending limit for one category in one specific month. */
export interface CategoryBudget extends Entity {
  month: MonthKey;
  categoryId: string;
  amount: number;
}

export type RecurrenceFrequency = 'weekly' | 'monthly' | 'yearly';
export type RecurringStatus = 'active' | 'paused' | 'ended';

export interface RecurringExpense extends Entity {
  name: string;
  amount: number;
  categoryId: string;
  frequency: RecurrenceFrequency;
  startDate: ISODate;
  endDate?: ISODate;
  /** The next occurrence that has not been generated yet. */
  nextDueDate: ISODate;
  /** Preferred day of month for monthly/yearly schedules (clamped in short months). */
  anchorDay: number;
  status: RecurringStatus;
  /** Generated expenses are marked paid straight away (auto-debit, subscriptions). */
  autoMarkPaid: boolean;
  paymentMethod?: string;
  note?: string;
  /**
   * Occurrences whose generated expense the user deleted. They are never generated
   * again, even if the next due date is moved back over them.
   */
  skippedOccurrences: ISODate[];
}

export interface FinanceMeta {
  createdAt: string;
}

export interface FinanceData {
  schemaVersion: number;
  categories: Category[];
  expenses: Expense[];
  salaries: MonthlyAmount[];
  savingsGoals: MonthlyAmount[];
  savingsTransactions: SavingsTransaction[];
  budgets: CategoryBudget[];
  recurring: RecurringExpense[];
  meta: FinanceMeta;
}
