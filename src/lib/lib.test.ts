import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonthsClamped,
  addMonthsToKey,
  addYearsClamped,
  isValidISODate,
  monthEnd,
  monthRange,
  monthsBetween,
} from './date';
import { formatMoney, formatPercent, parseAmount, percentOf, sumMoney } from './money';

describe('date helpers', () => {
  it('clamps month arithmetic to the end of short months', () => {
    expect(addMonthsClamped('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsClamped('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonthsClamped('2026-02-28', 1, 31)).toBe('2026-03-31');
    expect(addMonthsClamped('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonthsClamped('2026-01-15', -1)).toBe('2025-12-15');
  });

  it('handles leap days in yearly arithmetic', () => {
    expect(addYearsClamped('2028-02-29', 1)).toBe('2029-02-28');
    expect(addYearsClamped('2031-02-28', 1, 29)).toBe('2032-02-29');
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('builds month ranges and bounds', () => {
    expect(monthRange('2027-02', 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(monthsBetween('2026-11', '2027-01')).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(monthsBetween('2027-01', '2026-11')).toEqual([]);
    expect(monthEnd('2028-02')).toBe('2028-02-29');
    expect(addMonthsToKey('2026-12', 1)).toBe('2027-01');
  });

  it('validates calendar dates', () => {
    expect(isValidISODate('2026-02-29')).toBe(false);
    expect(isValidISODate('2028-02-29')).toBe(true);
    expect(isValidISODate('2026-13-01')).toBe(false);
    expect(isValidISODate('26-1-1')).toBe(false);
  });
});

describe('money helpers', () => {
  it('sums without floating point drift', () => {
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
    expect(sumMoney([1000.55, 2000.45, -500])).toBe(2501);
  });

  it('parses typed amounts', () => {
    expect(parseAmount('1,500')).toBe(1500);
    expect(parseAmount('৳ 22,000.50')).toBe(22000.5);
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });

  it('formats taka amounts and signs', () => {
    expect(formatMoney(22000)).toBe('৳22,000');
    expect(formatMoney(150000)).toBe('৳1,50,000');
    expect(formatMoney(3000, { sign: true })).toBe('+৳3,000');
    expect(formatMoney(-3000, { sign: true })).toBe('-৳3,000');
    expect(formatMoney(0, { sign: true })).toBe('৳0');
  });

  it('never divides by zero', () => {
    expect(percentOf(5, 0)).toBeNull();
    expect(formatPercent(null)).toBe('—');
    expect(formatPercent(25, { sign: true })).toBe('+25%');
    expect(formatPercent(-20, { sign: true })).toBe('-20%');
  });
});
