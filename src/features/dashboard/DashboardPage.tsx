import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  Check,
  Hash,
  Landmark,
  Pencil,
  PiggyBank,
  Plus,
  ReceiptText,
  Repeat,
  Target,
  Wallet,
} from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { HighlightColumnChart } from '../../components/charts/Charts';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { Badge, BudgetStatusBadge, Delta, EmptyState, ProgressBar, StatTile, budgetTone } from '../../components/ui/display';
import { latestBudgetMonthBefore } from '../../domain/budgets';
import { copyBudgets } from '../../domain/operations';
import { upcomingRecurring } from '../../domain/recurring';
import { buildComparison, buildTrend } from '../../domain/reports';
import { addMonthsToKey, formatDate, formatMonth, relativeDay } from '../../lib/date';
import { formatMoney, formatPercent } from '../../lib/money';
import { useAppUI } from '../../state/AppUI';
import { useFinance } from '../../state/FinanceProvider';
import { useBudgetReport, useCategoryMap, useMonthSummary } from '../../state/hooks';
import { routeHref } from '../../state/router';
import { ExpenseRow, useExpenseActions } from '../expenses/ExpenseRow';

function LinkButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-teal transition-colors hover:bg-teal/10 hover:text-teal-bright"
    >
      {children}
      <ArrowRight className="size-3.5" aria-hidden />
    </a>
  );
}

const linkButtonClass =
  'inline-flex h-9 items-center rounded-lg px-3.5 text-[13px] font-medium transition-colors';

export function DashboardPage() {
  const { data } = useFinance();
  const { month, openExpenseForm, openSalaryForm } = useAppUI();
  const summary = useMonthSummary(month);
  const categories = useCategoryMap();

  const isBrandNew = data.salaries.length === 0 && data.expenses.length === 0 && data.savingsTransactions.length === 0;

  const recent = useMemo(
    () =>
      data.expenses
        .filter((e) => e.date.startsWith(month))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 6),
    [data.expenses, month],
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      <div>
        <p className="eyebrow">{formatMonth(month)}</p>
        <h1 className="mt-2 font-display text-[30px] leading-tight font-bold tracking-tight text-fg sm:text-[34px]">Dashboard</h1>
        <p className="mt-1.5 text-[15px] text-fg-2">Your financial overview for {formatMonth(month)}.</p>
      </div>

      {isBrandNew && (
        <div className="card relative flex flex-col gap-5 overflow-hidden border-teal/25 p-6 sm:flex-row sm:items-center sm:p-7">
          <div className="pointer-events-none absolute -top-20 -left-10 size-64 rounded-full bg-teal/10 blur-3xl" aria-hidden />
          <div className="relative flex-1">
            <h2 className="font-display text-[20px] font-semibold tracking-tight text-fg">Welcome to your ledger</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-fg-2">
              Start by setting your monthly salary, then record expenses as you spend. Budgets, savings and recurring bills build on
              top of that.
            </p>
          </div>
          <div className="relative flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => openSalaryForm(month)} icon={<Landmark className="size-4" />}>
              Set salary
            </Button>
            <Button onClick={() => openExpenseForm()} icon={<Plus className="size-4" />}>
              Add expense
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-12">
        <BalanceHero className="xl:col-span-8" />
        <CategoryCard className="xl:col-span-4" />
      </div>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        <StatTile
          label="Monthly savings"
          icon={<Wallet className="size-4" />}
          value={formatMoney(summary.monthlySavings)}
          tone={summary.monthlySavings < 0 ? 'danger' : 'default'}
          caption={
            summary.salary > 0
              ? `${formatPercent(summary.savingsRate)} of salary · salary − expenses`
              : 'Set a salary to see your savings rate'
          }
        >
          {summary.salary > 0 && (
            <ProgressBar
              value={summary.savingsRate ?? 0}
              tone={summary.monthlySavings < 0 ? 'danger' : 'success'}
              size="sm"
              label="Savings rate"
            />
          )}
        </StatTile>
        <StatTile
          label="Total accumulated savings"
          icon={<PiggyBank className="size-4" />}
          value={formatMoney(summary.accumulatedSavings)}
          caption={
            summary.netSaved !== 0
              ? `${formatMoney(summary.netSaved, { sign: true })} moved this month`
              : 'Nothing moved to savings this month'
          }
          action={<LinkButton href={routeHref('savings')}>Savings</LinkButton>}
        />
        <StatTile
          label="Expense transactions"
          icon={<Hash className="size-4" />}
          value={summary.transactionCount.toLocaleString('en-IN')}
          caption={
            summary.transactionCount === 0
              ? 'No expenses recorded yet'
              : `${formatMoney(summary.manualSpent)} manual · ${formatMoney(summary.recurringSpent)} recurring`
          }
          action={<LinkButton href={routeHref('expenses')}>History</LinkButton>}
        />
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <BudgetOverviewCard />
        <RecurringCard />
        <ComparisonCard className="md:col-span-2 xl:col-span-1" />
      </div>

      <Card title="Recent expenses" subtitle={formatMonth(month)} action={<LinkButton href={routeHref('expenses')}>View all</LinkButton>}>
        {recent.length === 0 ? (
          <EmptyState
            compact
            icon={<ReceiptText className="size-5" />}
            title={`No expenses in ${formatMonth(month)}`}
            description="Expenses you add, and recurring bills as they fall due, appear here."
            action={
              <Button variant="primary" size="sm" onClick={() => openExpenseForm()} icon={<Plus className="size-4" />}>
                Add expense
              </Button>
            }
          />
        ) : (
          <div className="-my-3 grid divide-y divide-line lg:grid-cols-2 lg:gap-x-10 lg:divide-y-0">
            {recent.map((e, i) => (
              <div key={e.id} className={`lg:border-line ${i >= 2 ? 'lg:border-t' : ''}`}>
                <ExpenseRow expense={e} category={categories.get(e.categoryId)} onEdit={openExpenseForm} showActions={false} />
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* ───────────────────────────── Hero ───────────────────────────── */

/** Whole-number share, but never "0%" for a part that is present. */
function shareLabel(value: number, whole: number): string {
  const share = (value / whole) * 100;
  return share > 0 && share < 0.5 ? '<1%' : formatPercent(share, { digits: 0 });
}

function BalanceHero({ className = '' }: { className?: string }) {
  const { month, openSalaryForm } = useAppUI();
  const s = useMonthSummary(month);
  const saved = Math.max(0, s.netSaved);
  const remaining = Math.max(0, s.remainingBalance);
  const whole = s.totalSpent + saved + remaining;
  const parts = [
    { key: 'spent', label: 'Spent', value: s.totalSpent, className: 'bg-series-spending' },
    { key: 'saved', label: 'Moved to savings', value: saved, className: 'bg-mint' },
    { key: 'left', label: 'Remaining', value: remaining, className: 'bg-white/[0.16]' },
  ].filter((p) => p.value > 0);
  const overspent = s.salary > 0 && s.remainingBalance < 0;

  return (
    <section className={`card relative flex flex-col overflow-hidden p-6 sm:p-8 ${className}`} aria-label="Remaining balance overview">
      <div className="pointer-events-none absolute -top-32 -right-24 size-96 rounded-full bg-teal/[0.09] blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-teal/45 to-transparent" aria-hidden />

      <div className="relative flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold tracking-[0.18em] text-teal uppercase">Remaining balance</p>
          <p className={`figure mt-4 text-[44px] leading-none sm:text-[52px] ${overspent ? 'text-negative' : 'text-fg'}`}>
            {formatMoney(s.remainingBalance)}
          </p>
          <p className="mt-3 text-sm text-fg-2">
            {s.salary === 0
              ? 'Set your monthly salary to track what is left to spend.'
              : overspent
                ? `You have spent ${formatMoney(-s.remainingBalance)} more than is available this month.`
                : s.netSaved > 0
                  ? `After expenses and ${formatMoney(s.netSaved)} moved to savings.`
                  : 'Salary minus this month’s expenses.'}
          </p>
        </div>
        <span className="hidden shrink-0 rounded-full border border-line bg-white/[0.04] px-3 py-1 text-xs font-medium text-fg-2 sm:inline-block">
          {formatMonth(month)}
        </span>
      </div>

      <dl className="relative mt-7 grid grid-cols-3 border-t border-line pt-6">
        <div className="pr-3 sm:pr-6">
          <dt className="flex items-center gap-1.5 text-[12px] font-medium text-fg-3">
            Monthly salary
            <button
              type="button"
              onClick={() => openSalaryForm(month)}
              className="-my-1 rounded-md p-1 text-teal transition-colors hover:bg-teal/10 hover:text-teal-bright"
              aria-label="Edit monthly salary"
            >
              <Pencil className="size-3.5" />
            </button>
          </dt>
          <dd className="figure mt-1.5 text-[17px] text-fg sm:text-[26px]">{formatMoney(s.salary)}</dd>
        </div>
        <div className="border-l border-line px-3 sm:px-6">
          <dt className="text-[12px] font-medium text-fg-3">Total spent</dt>
          <dd className="figure mt-1.5 text-[17px] text-fg sm:text-[26px]">{formatMoney(s.totalSpent)}</dd>
          {s.spentPercentOfSalary !== null && (
            <dd className="mt-1 text-[12px] text-fg-3">{formatPercent(s.spentPercentOfSalary)} of salary</dd>
          )}
        </div>
        <div className="border-l border-line pl-3 sm:pl-6">
          <dt className="text-[12px] font-medium text-fg-3">Moved to savings</dt>
          <dd className="figure mt-1.5 text-[17px] text-mint sm:text-[26px]">{formatMoney(s.netSaved)}</dd>
        </div>
      </dl>

      <div className="relative mt-auto pt-7">
        {s.salary === 0 ? (
          <Button variant="primary" onClick={() => openSalaryForm(month)} icon={<Landmark className="size-4" />}>
            Set monthly salary
          </Button>
        ) : (
          <div>
            <div className="mb-2.5 flex items-baseline justify-between text-[12px]">
              <span className="font-medium text-fg-2">Spending progress</span>
              <span className="num text-fg-3">
                {formatMoney(s.totalSpent)} of {formatMoney(s.salary)}
              </span>
            </div>
            <div
              className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-white/[0.06]"
              role="img"
              aria-label={parts.map((p) => `${p.label} ${formatMoney(p.value)}`).join(', ')}
            >
              {whole > 0 &&
                parts.map((p) => (
                  <div key={p.key} className={`h-full ${p.className}`} style={{ width: `${(p.value / whole) * 100}%` }} title={`${p.label}: ${formatMoney(p.value)}`} />
                ))}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-fg-2">
              {parts.map((p) => (
                <li key={p.key} className="flex items-center gap-1.5">
                  <span className={`size-2 rounded-full ${p.className}`} aria-hidden />
                  {p.label} <span className="num text-fg-3">{whole > 0 ? shareLabel(p.value, whole) : ''}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

/* ───────────────────────── Spending by category ───────────────────────── */

function CategoryCard({ className = '' }: { className?: string }) {
  const { month } = useAppUI();
  const summary = useMonthSummary(month);
  const categories = useCategoryMap();
  const breakdown = useMemo(() => {
    const entries = Object.entries(summary.byCategory).sort((a, b) => b[1] - a[1]);
    const top = entries.slice(0, 5);
    const rest = entries.slice(5).reduce((sum, [, v]) => sum + v, 0);
    return { top, rest, max: entries[0]?.[1] ?? 0 };
  }, [summary.byCategory]);

  return (
    <Card title="Spending by category" subtitle={`${formatMoney(summary.totalSpent)} spent in ${formatMonth(month, 'short')}`} className={className}>
      {breakdown.top.length === 0 ? (
        <EmptyState compact icon={<BarChart3 className="size-5" />} title="Nothing spent yet" description="Your category breakdown appears once you add expenses." />
      ) : (
        <ul className="space-y-4">
          {breakdown.top.map(([categoryId, amount]) => (
            <li key={categoryId}>
              <div className="mb-2 flex items-center justify-between gap-2 text-[13px]">
                <span className="flex min-w-0 items-center gap-2.5 text-fg">
                  <CategoryIcon category={categories.get(categoryId)} size="sm" />
                  <span className="truncate">{categories.get(categoryId)?.name ?? 'Uncategorised'}</span>
                </span>
                <span className="num shrink-0 font-semibold text-fg">
                  {formatMoney(amount)}
                  <span className="ml-2 font-medium text-fg-3">{formatPercent((amount / summary.totalSpent) * 100, { digits: 0 })}</span>
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div className="h-full rounded-full bg-series-spending" style={{ width: `${(amount / breakdown.max) * 100}%` }} />
              </div>
            </li>
          ))}
          {breakdown.rest > 0 && (
            <li className="flex justify-between border-t border-line pt-3 text-[13px] text-fg-2">
              <span>Other categories</span>
              <span className="num font-semibold">{formatMoney(breakdown.rest)}</span>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
}

/* ───────────────────────── Budget overview ───────────────────────── */

function BudgetOverviewCard() {
  const { data, commit } = useFinance();
  const { month } = useAppUI();
  const toast = useToast();
  const report = useBudgetReport(month);
  const sourceMonth = latestBudgetMonthBefore(data.budgets, month);

  const copy = () => {
    if (!sourceMonth) return;
    let copied = 0;
    const result = commit((d, ctx) => {
      const r = copyBudgets(d, sourceMonth, month, ctx);
      copied = r.copied;
      return r.data;
    });
    if (result.ok) toast.success(`${copied} budget${copied === 1 ? '' : 's'} copied`, `From ${formatMonth(sourceMonth)}`);
  };

  return (
    <Card title="Budget usage" subtitle={formatMonth(month)} action={<LinkButton href={routeHref('budgets')}>Budgets</LinkButton>}>
      {report.rows.length === 0 ? (
        <EmptyState
          compact
          icon={<Target className="size-5" />}
          title="No budgets this month"
          description="Set spending limits per category to get warnings before you overspend."
          action={
            <>
              {sourceMonth && (
                <Button size="sm" variant="primary" onClick={copy}>
                  Copy from {formatMonth(sourceMonth, 'short')}
                </Button>
              )}
              <a href={routeHref('budgets')} className={`${linkButtonClass} border border-line bg-white/[0.04] text-fg hover:bg-white/[0.07]`}>
                Set budgets
              </a>
            </>
          }
        />
      ) : (
        <div className="space-y-5">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="figure text-[28px] leading-none text-fg">{formatPercent(report.overallPercent, { digits: 0 })}</span>
              <span className="num text-[13px] text-fg-3">
                {formatMoney(report.totalSpentInBudgeted)} of {formatMoney(report.totalBudget)}
              </span>
            </div>
            <div className="mt-3">
              <ProgressBar
                value={report.overallPercent ?? 0}
                tone={(report.overallPercent ?? 0) > 100 ? 'danger' : (report.overallPercent ?? 0) >= 80 ? 'warning' : 'neutral'}
                label="Overall budget used"
              />
            </div>
            {(report.exceededCount > 0 || report.warningCount > 0) && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {report.exceededCount > 0 && <Badge tone="danger">{report.exceededCount} over budget</Badge>}
                {report.warningCount > 0 && <Badge tone="warning">{report.warningCount} near limit</Badge>}
              </div>
            )}
          </div>
          <ul className="space-y-3.5 border-t border-line pt-4">
            {report.rows.slice(0, 4).map((row) => (
              <li key={row.budget.id}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-[13px]">
                  <span className="truncate font-medium text-fg">{row.categoryName}</span>
                  {row.status === 'ok' ? (
                    <span className="num text-fg-3">{formatPercent(row.percent, { digits: 0 })}</span>
                  ) : (
                    <BudgetStatusBadge status={row.status} />
                  )}
                </div>
                <ProgressBar value={row.percent} tone={budgetTone(row.status)} size="sm" label={`${row.categoryName} budget used`} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/* ───────────────────────── Recurring ───────────────────────── */

function RecurringCard() {
  const { data, today } = useFinance();
  const categories = useCategoryMap();
  const { markPaid } = useExpenseActions();
  const upcoming = useMemo(() => upcomingRecurring(data, today, 30).slice(0, 4), [data, today]);
  const pending = useMemo(
    () => data.expenses.filter((e) => e.status === 'pending').sort((a, b) => a.date.localeCompare(b.date)),
    [data.expenses],
  );

  return (
    <Card title="Recurring expenses" subtitle="Due & upcoming" action={<LinkButton href={routeHref('recurring')}>Manage</LinkButton>}>
      {data.recurring.length === 0 && pending.length === 0 ? (
        <EmptyState
          compact
          icon={<Repeat className="size-5" />}
          title="No recurring expenses"
          description="Add rent, internet or subscriptions once and they’re recorded automatically when due."
          action={
            <a href={routeHref('recurring')} className={`${linkButtonClass} bg-teal-deep font-semibold text-[#effaf6] hover:bg-teal-deep-hover`}>
              Add recurring expense
            </a>
          }
        />
      ) : (
        <div className="space-y-5">
          {pending.length > 0 && (
            <div>
              <p className="eyebrow mb-2.5">Awaiting payment</p>
              <ul className="space-y-2">
                {pending.slice(0, 3).map((e) => (
                  <li key={e.id} className="flex items-center gap-3 rounded-xl border border-warning/20 bg-warning/[0.08] px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-fg">{e.description || categories.get(e.categoryId)?.name}</p>
                      <p className="text-[12px] text-warning">Due {formatDate(e.date)}</p>
                    </div>
                    <span className="num text-[13px] font-semibold text-fg">{formatMoney(e.amount)}</span>
                    <Button size="icon-sm" variant="ghost" onClick={() => markPaid(e)} aria-label={`Mark ${e.description} as paid`} title="Mark as paid">
                      <Check className="size-4 text-positive" />
                    </Button>
                  </li>
                ))}
              </ul>
              {pending.length > 3 && <p className="mt-2 text-[12px] text-fg-3">+{pending.length - 3} more awaiting payment</p>}
            </div>
          )}
          <div>
            <p className="eyebrow mb-1.5">Next 30 days</p>
            {upcoming.length === 0 ? (
              <p className="text-[13px] text-fg-2">Nothing due in the next 30 days.</p>
            ) : (
              <ul className="divide-y divide-line">
                {upcoming.map(({ schedule, date }) => (
                  <li key={`${schedule.id}-${date}`} className="flex items-center gap-3 py-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/[0.045] text-teal ring-1 ring-line">
                      <CalendarClock className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-fg">{schedule.name}</p>
                      <p className="text-[12px] text-fg-3">
                        {formatDate(date, 'short')} · {relativeDay(date, today)}
                      </p>
                    </div>
                    <span className="num text-[13px] font-semibold text-fg">{formatMoney(schedule.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

/* ───────────────────────── Comparison ───────────────────────── */

function ComparisonCard({ className = '' }: { className?: string }) {
  const { data } = useFinance();
  const { month } = useAppUI();
  const previous = addMonthsToKey(month, -1);
  const comparison = useMemo(() => buildComparison(data, previous, month), [data, previous, month]);
  const trend = useMemo(
    () => buildTrend(data, month, 6).map((s) => ({ label: formatMonth(s.month, 'tiny'), value: s.totalSpent, highlight: s.month === month })),
    [data, month],
  );
  const { totalSpent } = comparison;

  return (
    <Card
      title="Monthly comparison"
      subtitle={`${formatMonth(month, 'short')} vs ${formatMonth(previous, 'short')}`}
      action={<LinkButton href={routeHref('reports')}>Reports</LinkButton>}
      className={className}
    >
      <div>
        <p className="text-[13px] text-fg-3">Spending change</p>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="figure text-[28px] leading-none text-fg">{formatMoney(totalSpent.difference, { sign: true })}</span>
          <Delta change={totalSpent} increaseIs="bad" showDifference={false} size="md" />
        </div>
        <p className="num mt-1.5 text-[12px] text-fg-3">
          {formatMoney(totalSpent.previous)} → {formatMoney(totalSpent.current)}
        </p>
      </div>
      <div className="mt-4">
        <HighlightColumnChart data={trend} name="Spent" label={`Spending over the last six months, ending ${formatMonth(month)}`} height={120} />
      </div>
      <dl className="mt-4 space-y-2.5 border-t border-line pt-4 text-[13px]">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-fg-2">Salary</dt>
          <dd>
            <Delta change={comparison.salary} increaseIs="good" />
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-fg-2">Monthly savings</dt>
          <dd>
            <Delta change={comparison.monthlySavings} increaseIs="good" />
          </dd>
        </div>
      </dl>
    </Card>
  );
}
