import { formatDate, type ISODate } from '../lib/date';
import { formatMoney, roundMoney } from '../lib/money';
import type { SavingsTransaction, SavingsTransactionType } from './types';

interface SavingsLike {
  id?: string;
  type: SavingsTransactionType;
  amount: number;
  date: ISODate;
}

/**
 * Walks transactions in date order (deposits before withdrawals on the same day) and
 * returns the first point where the savings balance would drop below zero.
 */
export function findSavingsShortfall(
  transactions: SavingsLike[],
): { date: ISODate; available: number; amount: number } | null {
  const ordered = [...transactions].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.type === b.type ? 0 : a.type === 'deposit' ? -1 : 1),
  );
  let balance = 0;
  for (const t of ordered) {
    if (t.type === 'withdrawal' && roundMoney(balance - t.amount) < 0) {
      return { date: t.date, available: roundMoney(balance), amount: t.amount };
    }
    balance = roundMoney(balance + (t.type === 'deposit' ? t.amount : -t.amount));
  }
  return null;
}

/**
 * Validates adding or editing a savings transaction. Withdrawals can never take the
 * balance below zero at any point in time. Returns an error message or null.
 */
export function validateSavingsChange(
  existing: SavingsTransaction[],
  candidate: SavingsLike,
): string | null {
  if (!(candidate.amount > 0)) return 'Enter an amount greater than zero.';
  const next = [...existing.filter((t) => t.id !== candidate.id), candidate];
  const shortfall = findSavingsShortfall(next);
  if (!shortfall) return null;
  return `Not enough savings: on ${formatDate(shortfall.date)} only ${formatMoney(
    shortfall.available,
  )} was saved, but ${formatMoney(shortfall.amount)} would be withdrawn.`;
}

/** Validates removing a transaction (removing a deposit can strand a later withdrawal). */
export function validateSavingsDeletion(existing: SavingsTransaction[], id: string): string | null {
  const shortfall = findSavingsShortfall(existing.filter((t) => t.id !== id));
  if (!shortfall) return null;
  return `This deposit funds a later withdrawal on ${formatDate(
    shortfall.date,
  )}. Delete or reduce that withdrawal first.`;
}
