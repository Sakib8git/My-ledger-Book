import { monthEnd, monthName, monthStart, type MonthKey } from '../lib/date';
import { csvPercent, safeText, toCsv, type CsvCell } from '../lib/csv';
import { roundMoney, sumMoney } from '../lib/money';
import { buildBudgetReport, type BudgetStatus } from './budgets';
import { categoryName } from './categories';
import { buildMonthSummary, expensesForMonth } from './monthly';
import type { FinanceData } from './types';

/**
 * Monthly CSV exports. Everything is computed from the saved records through the
 * same functions the dashboard and reports use, so an export always matches what
 * the app shows for that month — current or historical.
 */

const STATUS_LABELS: Record<BudgetStatus, string> = {
  ok: 'On track',
  warning: 'Near limit',
  reached: 'Limit reached',
  exceeded: 'Over budget',
};

function monthLabelParts(month: MonthKey): { name: string; year: string } {
  const [year, m] = month.split('-');
  return { name: monthName(Number(m)), year };
}

export function monthlyReportFilename(month: MonthKey): string {
  const { name, year } = monthLabelParts(month);
  return `LedgerBook_Monthly_Report_${name}_${year}.csv`;
}

export function transactionsFilename(month: MonthKey): string {
  const { name, year } = monthLabelParts(month);
  return `LedgerBook_Transactions_${name}_${year}.csv`;
}

function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const money = (value: number) => roundMoney(value);

/** Rows of the monthly summary report (title block, summary, categories, recurring). */
export function buildMonthlyReportRows(data: FinanceData, month: MonthKey, generatedAt: Date): CsvCell[][] {
  const s = buildMonthSummary(data, month);
  const budgets = buildBudgetReport(data, month);
  const expenses = expensesForMonth(data.expenses, month);
  const { name, year } = monthLabelParts(month);

  const rows: CsvCell[][] = [
    ['Ledger Book — Monthly Financial Report'],
    ['Report Month', `${name} ${year}`],
    ['Period', `${monthStart(month)} to ${monthEnd(month)}`],
    ['Currency', 'Bangladeshi Taka (BDT, ৳)'],
    ['Generated', formatTimestamp(generatedAt)],
    [],
    ['SUMMARY'],
    ['Metric', 'Value', 'How it is calculated'],
    ['Monthly Salary (BDT)', money(s.salary)],
    ['Total Expenses (BDT)', money(s.totalSpent), 'All expenses dated in the month, manual and recurring'],
    ['Remaining Balance (BDT)', money(s.remainingBalance), 'Salary − expenses − net amount moved to savings'],
    ['Monthly Savings (BDT)', money(s.monthlySavings), 'Salary − expenses'],
    ['Savings Rate (% of salary)', csvPercent(s.savingsRate), 'Monthly savings ÷ salary × 100'],
    ['Total Savings Transferred (BDT)', money(s.netSaved), 'Deposits − withdrawals in the month'],
    ['Savings Deposits (BDT)', money(s.savedDeposits)],
    ['Savings Withdrawals (BDT)', money(s.savedWithdrawals)],
    ['Accumulated Savings at Month End (BDT)', money(s.accumulatedSavings)],
    ['Monthly Savings Goal (BDT)', money(s.savingsGoal)],
    ['Savings Goal Progress (%)', csvPercent(s.goalProgress), 'Savings transferred ÷ goal × 100'],
    ['Total Expense Transactions', s.transactionCount],
    ['Manual Expenses Total (BDT)', money(s.manualSpent)],
    ['Recurring Expenses Total (BDT)', money(s.recurringSpent)],
    ['Recurring Expenses Awaiting Payment (BDT)', money(s.pendingAmount)],
    ['Expenses as % of Salary', csvPercent(s.spentPercentOfSalary)],
    [],
    ['CATEGORY BREAKDOWN'],
    [
      'Category',
      'Amount (BDT)',
      'Share of Expenses (%)',
      'Share of Salary (%)',
      'Transactions',
      'Budget (BDT)',
      'Budget Used (%)',
      'Budget Remaining (BDT)',
      'Budget Status',
    ],
  ];

  // Every category that was spent in or budgeted for this month.
  const budgetRows = new Map(budgets.rows.map((r) => [r.budget.categoryId, r]));
  const categoryIds = new Set([...Object.keys(s.byCategory), ...budgetRows.keys()]);
  const counts = new Map<string, number>();
  for (const e of expenses) counts.set(e.categoryId, (counts.get(e.categoryId) ?? 0) + 1);

  const categoryRows = [...categoryIds]
    .map((categoryId) => ({ categoryId, name: categoryName(data.categories, categoryId), amount: s.byCategory[categoryId] ?? 0 }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));

  for (const c of categoryRows) {
    const budget = budgetRows.get(c.categoryId);
    rows.push([
      safeText(c.name),
      money(c.amount),
      s.totalSpent > 0 ? csvPercent((c.amount / s.totalSpent) * 100) : null,
      s.salary > 0 ? csvPercent((c.amount / s.salary) * 100) : null,
      counts.get(c.categoryId) ?? 0,
      budget ? money(budget.budget.amount) : null,
      budget ? csvPercent(budget.percent) : null,
      budget ? money(budget.remaining) : null,
      budget ? STATUS_LABELS[budget.status] : 'No budget',
    ]);
  }
  if (categoryRows.length === 0) rows.push(['No expenses or budgets in this month']);
  rows.push([
    'Total',
    money(s.totalSpent),
    s.totalSpent > 0 ? 100 : null,
    csvPercent(s.spentPercentOfSalary),
    s.transactionCount,
    budgets.rows.length ? money(budgets.totalBudget) : null,
    budgets.rows.length ? csvPercent(budgets.overallPercent) : null,
    budgets.rows.length ? money(budgets.totalRemaining) : null,
    '',
  ]);

  const recurring = expenses
    .filter((e) => e.source === 'recurring')
    .sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description));
  rows.push([], ['RECURRING EXPENSES'], ['Date', 'Name', 'Category', 'Amount (BDT)', 'Payment Status']);
  if (recurring.length === 0) {
    rows.push(['No recurring expenses in this month']);
  } else {
    for (const e of recurring) {
      rows.push([e.date, safeText(e.description), safeText(categoryName(data.categories, e.categoryId)), money(e.amount), e.status === 'paid' ? 'Paid' : 'Pending']);
    }
  }
  rows.push(['Recurring Expenses Total', '', '', money(sumMoney(recurring.map((e) => e.amount))), '']);

  return rows;
}

export function buildMonthlyReportCsv(data: FinanceData, month: MonthKey, generatedAt: Date = new Date()): string {
  return toCsv(buildMonthlyReportRows(data, month, generatedAt));
}

export const TRANSACTION_COLUMNS = [
  'Transaction Date',
  'Amount (BDT)',
  'Category',
  'Description',
  'Payment Method',
  'Transaction Type',
  'Payment Status',
  'Note',
];

/** One row per expense in the month, oldest first, with its original date. */
export function buildTransactionRows(data: FinanceData, month: MonthKey): CsvCell[][] {
  const expenses = [...expensesForMonth(data.expenses, month)].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
  );
  return [
    TRANSACTION_COLUMNS,
    ...expenses.map((e) => [
      e.date,
      money(e.amount),
      safeText(categoryName(data.categories, e.categoryId)),
      safeText(e.description),
      safeText(e.paymentMethod),
      e.source === 'recurring' ? 'Recurring' : 'Manual',
      e.status === 'paid' ? 'Paid' : 'Pending',
      safeText(e.note),
    ]),
  ];
}

export function buildTransactionsCsv(data: FinanceData, month: MonthKey): string {
  return toCsv(buildTransactionRows(data, month));
}
