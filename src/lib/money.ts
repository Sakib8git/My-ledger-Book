/**
 * Money helpers. Amounts are stored as taka (up to 2 decimals). Sums are taken
 * in whole poisha (1/100) so floating point never leaves stray fractions such
 * as 0.30000000000000004 in a total.
 */

export const CURRENCY_SYMBOL = '৳';

const toMinor = (value: number) => Math.round(value * 100);

export function roundMoney(value: number): number {
  return toMinor(value) / 100;
}

export function sumMoney(values: Iterable<number>): number {
  let total = 0;
  for (const value of values) total += toMinor(value);
  return total / 100;
}

export function subtractMoney(a: number, b: number): number {
  return (toMinor(a) - toMinor(b)) / 100;
}

const fullFormat = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const compactFormat = new Intl.NumberFormat('en-IN', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

interface MoneyFormatOptions {
  /** Prefix positive values with "+" (for differences). */
  sign?: boolean;
  /** Use compact notation (৳1.2L, ৳15K) — for axes and tight spaces. */
  compact?: boolean;
}

export function formatMoney(value: number, options: MoneyFormatOptions = {}): string {
  const rounded = roundMoney(value);
  const abs = Math.abs(rounded);
  const body = options.compact ? compactFormat.format(abs) : fullFormat.format(abs);
  if (rounded < 0) return `-${CURRENCY_SYMBOL}${body}`;
  if (options.sign && rounded > 0) return `+${CURRENCY_SYMBOL}${body}`;
  return `${CURRENCY_SYMBOL}${body}`;
}

export function formatPercent(
  value: number | null,
  options: { sign?: boolean; digits?: number } = {},
): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const digits = options.digits ?? 1;
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  const body = `${Math.abs(rounded).toLocaleString('en-IN', { maximumFractionDigits: digits })}%`;
  if (rounded < 0) return `-${body}`;
  if (options.sign && rounded > 0) return `+${body}`;
  return body;
}

/**
 * Parses a user-typed amount ("1,500", "1500.5", "৳ 2,000"). Returns null for
 * anything that is not a finite, non-negative number with at most 2 decimals.
 */
export function parseAmount(input: string): number | null {
  const cleaned = input.replace(/[৳,\s]/g, '');
  if (cleaned === '' || !/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/** Percentage of `part` in `whole`, or null when `whole` is zero (no division by zero). */
export function percentOf(part: number, whole: number): number | null {
  if (!whole) return null;
  return (part / whole) * 100;
}
