import { describe, expect, it } from 'vitest';
import { escapeCsvCell, safeText, toCsv, UTF8_BOM } from '../lib/csv';
import {
  buildMonthlyReportCsv,
  buildMonthlyReportRows,
  buildTransactionRows,
  buildTransactionsCsv,
  monthlyReportFilename,
  transactionsFilename,
} from './exports';
import { addCategory, addExpense, addSavingsTransaction, saveRecurring, setBudget, setSalary, setSavingsGoal } from './operations';
import { processRecurring } from './recurring';
import { ctx, emptyData } from './testUtils';
import type { FinanceData } from './types';

/** Parses CSV the way spreadsheets do (RFC 4180), to prove round-trip safety. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else cell += ch;
  }
  return rows;
}

const GENERATED = new Date(2026, 11, 30, 10, 30);

function seeded(): FinanceData {
  let d = setSalary(emptyData(), '2026-11', 22000, ctx());
  d = setSavingsGoal(d, '2026-11', 4000, ctx());
  d = setBudget(d, { month: '2026-12', categoryId: 'food', amount: 10000 }, ctx());
  d = setBudget(d, { month: '2026-12', categoryId: 'entertainment', amount: 1500 }, ctx());
  d = addExpense(d, { amount: 9000, categoryId: 'food', date: '2026-12-02', description: 'Groceries, "bulk" pack', paymentMethod: 'bKash' }, ctx());
  d = addExpense(d, { amount: 450, categoryId: 'food', date: '2026-12-06', description: 'বাজার খরচ', note: 'মাছ ও সবজি' }, ctx());
  d = addExpense(d, { amount: 3200, categoryId: 'shopping', date: '2026-12-09', description: 'Winter jacket\nwool' }, ctx());
  d = addExpense(d, { amount: 999, categoryId: 'food', date: '2026-11-15', description: 'November only' }, ctx());
  d = addSavingsTransaction(d, { type: 'deposit', amount: 2000, date: '2026-12-20' }, ctx());
  d = saveRecurring(d, { name: 'Internet Bill', amount: 1200, categoryId: 'internet', frequency: 'monthly', startDate: '2026-12-05', nextDueDate: '2026-12-05', autoMarkPaid: false }, ctx());
  return processRecurring(d, '2026-12-30').data;
}

describe('CSV writer', () => {
  it('escapes commas, quotes, newlines and edge spaces', () => {
    expect(escapeCsvCell('plain')).toBe('plain');
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(escapeCsvCell(' padded ')).toBe('" padded "');
    expect(escapeCsvCell(-5950)).toBe('-5950');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(Number.NaN)).toBe('');
  });

  it('starts with a UTF-8 BOM and uses CRLF line endings', () => {
    const csv = toCsv([['a', 1], ['b', 2]]);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv.slice(1)).toBe('a,1\r\nb,2\r\n');
    expect(new TextEncoder().encode(csv).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]));
  });

  it('neutralises formula injection in free text only', () => {
    expect(safeText('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(safeText('+1')).toBe("'+1");
    expect(safeText('@cmd')).toBe("'@cmd");
    expect(safeText('Groceries')).toBe('Groceries');
    expect(safeText(undefined)).toBe('');
  });
});

describe('monthly report export', () => {
  it('uses meaningful filenames', () => {
    expect(monthlyReportFilename('2026-12')).toBe('LedgerBook_Monthly_Report_December_2026.csv');
    expect(transactionsFilename('2026-12')).toBe('LedgerBook_Transactions_December_2026.csv');
  });

  it('contains every required summary figure from saved data', () => {
    const rows = buildMonthlyReportRows(seeded(), '2026-12', GENERATED);
    const value = (label: string) => rows.find((r) => r[0] === label)?.[1];
    expect(value('Report Month')).toBe('December 2026');
    expect(value('Generated')).toBe('2026-12-30 10:30');
    expect(value('Monthly Salary (BDT)')).toBe(22000); // carried forward from November
    expect(value('Total Expenses (BDT)')).toBe(13850); // 9000 + 450 + 3200 + 1200 recurring
    expect(value('Monthly Savings (BDT)')).toBe(8150);
    expect(value('Total Savings Transferred (BDT)')).toBe(2000);
    expect(value('Remaining Balance (BDT)')).toBe(6150);
    expect(value('Savings Rate (% of salary)')).toBe(37.05);
    expect(value('Total Expense Transactions')).toBe(4);
    expect(value('Recurring Expenses Total (BDT)')).toBe(1200);
    expect(value('Recurring Expenses Awaiting Payment (BDT)')).toBe(1200);
    expect(value('Savings Goal Progress (%)')).toBe(50);
  });

  it('breaks spending down by category with salary share and budget usage', () => {
    const rows = buildMonthlyReportRows(seeded(), '2026-12', GENERATED);
    const row = (name: string) => rows.find((r) => r[0] === name);
    // Category, Amount, % of expenses, % of salary, count, budget, used %, remaining, status
    expect(row('Food')).toEqual(['Food', 9450, 68.23, 42.95, 2, 10000, 94.5, 550, 'Near limit']);
    expect(row('Shopping')).toEqual(['Shopping', 3200, 23.1, 14.55, 1, null, null, null, 'No budget']);
    // Budgeted but unspent categories still appear.
    expect(row('Entertainment')).toEqual(['Entertainment', 0, 0, 0, 0, 1500, 0, 1500, 'On track']);
    const total = rows.find((r) => r[0] === 'Total');
    expect(total?.slice(0, 5)).toEqual(['Total', 13850, 100, 62.95, 4]);
  });

  it('exports historical months independently', () => {
    const rows = buildMonthlyReportRows(seeded(), '2026-11', GENERATED);
    const value = (label: string) => rows.find((r) => r[0] === label)?.[1];
    expect(value('Report Month')).toBe('November 2026');
    expect(value('Total Expenses (BDT)')).toBe(999);
    expect(value('Total Expense Transactions')).toBe(1);
    expect(rows.some((r) => r[0] === 'No recurring expenses in this month')).toBe(true);
  });

  it('handles an empty month without dividing by zero', () => {
    const rows = buildMonthlyReportRows(emptyData(), '2030-01', GENERATED);
    const value = (label: string) => rows.find((r) => r[0] === label)?.[1];
    expect(value('Savings Rate (% of salary)')).toBeNull();
    expect(value('Total Expenses (BDT)')).toBe(0);
    expect(rows.some((r) => r[0] === 'No expenses or budgets in this month')).toBe(true);
    expect(buildMonthlyReportCsv(emptyData(), '2030-01', GENERATED)).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('round-trips through a CSV parser with Bangla text intact', () => {
    const csv = buildMonthlyReportCsv(seeded(), '2026-12', GENERATED);
    const parsed = parseCsv(csv.slice(1));
    expect(parsed[0][0]).toBe('Ledger Book — Monthly Financial Report');
    expect(parsed.find((r) => r[0] === 'Currency')?.[1]).toBe('Bangladeshi Taka (BDT, ৳)');
  });
});

describe('transaction export', () => {
  it('lists each expense of the month, oldest first, with type and original date', () => {
    const rows = buildTransactionRows(seeded(), '2026-12');
    expect(rows[0]).toEqual([
      'Transaction Date',
      'Amount (BDT)',
      'Category',
      'Description',
      'Payment Method',
      'Transaction Type',
      'Payment Status',
      'Note',
    ]);
    expect(rows.slice(1).map((r) => [r[0], r[5]])).toEqual([
      ['2026-12-02', 'Manual'],
      ['2026-12-05', 'Recurring'],
      ['2026-12-06', 'Manual'],
      ['2026-12-09', 'Manual'],
    ]);
    expect(rows[2]).toEqual(['2026-12-05', 1200, 'Internet & Mobile', 'Internet Bill', '', 'Recurring', 'Pending', '']);
  });

  it('survives commas, quotes, newlines and Bangla in a spreadsheet parser', () => {
    const parsed = parseCsv(buildTransactionsCsv(seeded(), '2026-12').slice(1));
    expect(parsed[1][3]).toBe('Groceries, "bulk" pack');
    expect(parsed[3][3]).toBe('বাজার খরচ');
    expect(parsed[3][7]).toBe('মাছ ও সবজি');
    expect(parsed[4][3]).toBe('Winter jacket\nwool');
    expect(parsed.every((r) => r.length === 8)).toBe(true);
  });

  it('protects against formulas in user-entered names', () => {
    let d = addCategory(emptyData(), '=SUM(A1)');
    const id = d.categories.find((c) => c.name === '=SUM(A1)')!.id;
    d = addExpense(d, { amount: 10, categoryId: id, date: '2026-12-01', description: '@danger' }, ctx());
    const row = buildTransactionRows(d, '2026-12')[1];
    expect(row[2]).toBe("'=SUM(A1)");
    expect(row[3]).toBe("'@danger");
  });
});
