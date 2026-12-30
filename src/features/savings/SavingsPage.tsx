import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Flag,
  History,
  Pencil,
  HandCoins,
  Plus,
  Scale,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useConfirm } from '../../components/feedback/ConfirmDialog';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState, PageHeader, ProgressBar, StatTile } from '../../components/ui/display';
import { SegmentedControl } from '../../components/ui/fields';
import { effectiveMonthlyRecord, firstDataMonth } from '../../domain/monthly';
import { deleteSavingsTransaction } from '../../domain/operations';
import { buildTrend, isEmptyMonth } from '../../domain/reports';
import type { SavingsTransaction } from '../../domain/types';
import { formatDate, formatMonth, monthKeyOf, monthsBetween } from '../../lib/date';
import { formatMoney, formatPercent, subtractMoney } from '../../lib/money';
import { useAppUI } from '../../state/AppUI';
import { useFinance } from '../../state/FinanceProvider';
import { useMonthSummary } from '../../state/hooks';
import { SavingsGoalModal, SavingsTransactionModal, type SavingsFormState } from './SavingsForms';

export function SavingsPage() {
  const { data, commit } = useFinance();
  const { month } = useAppUI();
  const confirm = useConfirm();
  const toast = useToast();
  const s = useMonthSummary(month);

  const [form, setForm] = useState<SavingsFormState>({ open: false });
  const [goalOpen, setGoalOpen] = useState(false);
  const [scope, setScope] = useState<'month' | 'all'>('month');

  const goalRecord = effectiveMonthlyRecord(data.savingsGoals, month);
  const goalReached = s.savingsGoal > 0 && s.netSaved >= s.savingsGoal;
  const toGo = Math.max(0, subtractMoney(s.savingsGoal, s.netSaved));
  const suggested = Math.min(Math.max(0, s.remainingBalance), s.savingsGoal > 0 ? toGo : Math.max(0, s.remainingBalance));

  const transactions = useMemo(
    () =>
      data.savingsTransactions
        .filter((t) => scope === 'all' || monthKeyOf(t.date) === month)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [data.savingsTransactions, scope, month],
  );

  const history = useMemo(() => {
    const first = firstDataMonth(data);
    if (!first || first > month) return [];
    const months = monthsBetween(first, month);
    const recent = months.slice(-12);
    return buildTrend(data, month, recent.length).reverse();
  }, [data, month]);

  const removeTransaction = async (t: SavingsTransaction) => {
    const { confirmed } = await confirm({
      title: 'Delete this savings entry?',
      message: (
        <p>
          The {t.type === 'deposit' ? 'deposit' : 'withdrawal'} of <strong>{formatMoney(t.amount)}</strong> on {formatDate(t.date)} will be
          removed and your accumulated savings recalculated.
        </p>
      ),
      confirmLabel: 'Delete entry',
    });
    if (!confirmed) return;
    const result = commit((d) => deleteSavingsTransaction(d, t.id));
    if (result.ok) toast.success('Savings entry deleted');
    else toast.error('Could not delete', result.error);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Savings"
        description={`What you saved in ${formatMonth(month)}, and everything you have put aside.`}
        actions={
          <>
            <Button icon={<ArrowUpFromLine className="size-4" />} onClick={() => setForm({ open: true, type: 'withdrawal' })} disabled={s.accumulatedSavings <= 0 && data.savingsTransactions.length === 0}>
              Withdraw
            </Button>
            <Button variant="primary" icon={<ArrowDownToLine className="size-4" />} onClick={() => setForm({ open: true, type: 'deposit' })}>
              Add to savings
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Monthly savings"
          icon={<Wallet className="size-4" />}
          value={formatMoney(s.monthlySavings)}
          tone={s.monthlySavings < 0 ? 'danger' : 'default'}
          caption={s.salary > 0 ? `${formatPercent(s.savingsRate)} of salary (salary − expenses)` : 'Salary − expenses'}
        />
        <StatTile
          label="Moved to savings"
          icon={<ArrowDownToLine className="size-4" />}
          value={formatMoney(s.netSaved)}
          tone={s.netSaved < 0 ? 'danger' : 'default'}
          caption={
            s.savedWithdrawals > 0
              ? `${formatMoney(s.savedDeposits)} in · ${formatMoney(s.savedWithdrawals)} out`
              : 'Explicitly recorded this month'
          }
        />
        <StatTile
          label="Total accumulated savings"
          icon={<HandCoins className="size-4" />}
          value={formatMoney(s.accumulatedSavings)}
          caption={`As of the end of ${formatMonth(month, 'short')}`}
        />
        <StatTile
          label="Remaining balance"
          icon={<Scale className="size-4" />}
          value={formatMoney(s.remainingBalance)}
          tone={s.remainingBalance < 0 ? 'danger' : 'default'}
          caption="Available to spend — kept separate from savings"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card
          title="Monthly goal"
          subtitle={goalRecord ? `${formatMoney(goalRecord.amount)} a month since ${formatMonth(goalRecord.month)}` : formatMonth(month)}
          className="lg:col-span-2"
          action={
            s.savingsGoal > 0 && (
              <Button variant="ghost" size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setGoalOpen(true)}>
                Edit goal
              </Button>
            )
          }
        >
          {s.savingsGoal <= 0 ? (
            <EmptyState
              compact
              icon={<Flag className="size-5" />}
              title="Set a monthly savings goal"
              description="Choose how much to put aside each month and track your progress here."
              action={
                <Button variant="primary" size="sm" onClick={() => setGoalOpen(true)}>
                  Set goal
                </Button>
              }
            />
          ) : (
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[30px] leading-none font-semibold text-fg">
                  {formatMoney(Math.max(0, s.netSaved))}
                  <span className="ml-2 text-base font-normal text-fg-2">of {formatMoney(s.savingsGoal)}</span>
                </p>
                <p className="text-sm font-medium text-fg-2">{formatPercent(Math.max(0, s.goalProgress ?? 0), { digits: 0 })}</p>
              </div>
              <div className="mt-4">
                <ProgressBar value={s.goalProgress ?? 0} tone={goalReached ? 'success' : 'accent'} size="lg" label="Savings goal progress" />
              </div>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                {goalReached ? (
                  <p className="flex items-center gap-2 text-sm font-medium text-positive">
                    <CheckCircle2 className="size-4" aria-hidden /> Goal reached for {formatMonth(month)}.
                  </p>
                ) : (
                  <p className="text-sm text-fg-2">
                    {formatMoney(toGo)} to go.{' '}
                    {s.remainingBalance > 0
                      ? `You have ${formatMoney(s.remainingBalance)} remaining balance this month.`
                      : 'Your remaining balance this month is used up.'}
                  </p>
                )}
                {!goalReached && suggested > 0 && (
                  <Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ open: true, type: 'deposit', presetAmount: suggested })}>
                    Move {formatMoney(suggested)} to savings
                  </Button>
                )}
              </div>
            </div>
          )}
        </Card>

        <Card title="Savings rate" subtitle="Compared with your salary">
          {s.salary <= 0 ? (
            <p className="text-sm text-fg-2">Set your monthly salary to see how much of it you save.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex justify-between text-[13px]">
                  <span className="text-fg-2">Could save (salary − expenses)</span>
                  <span className="num font-semibold text-fg">{formatPercent(s.savingsRate)}</span>
                </div>
                <ProgressBar value={s.savingsRate ?? 0} tone={s.monthlySavings < 0 ? 'danger' : 'success'} label="Monthly savings as share of salary" />
              </div>
              <div>
                <div className="mb-1.5 flex justify-between text-[13px]">
                  <span className="text-fg-2">Actually moved to savings</span>
                  <span className="num font-semibold text-fg">{formatPercent((s.netSaved / s.salary) * 100)}</span>
                </div>
                <ProgressBar value={(s.netSaved / s.salary) * 100} tone="accent" label="Moved to savings as share of salary" />
              </div>
              <p className="border-t border-line pt-3 text-[12.5px] leading-relaxed text-fg-2">
                {formatMoney(s.salary)} salary − {formatMoney(s.totalSpent)} expenses = <strong className="text-fg">{formatMoney(s.monthlySavings)}</strong> available
                to save.
              </p>
            </div>
          )}
        </Card>
      </div>

      <Card
        title="Savings transactions"
        subtitle="Deposits add to your savings; withdrawals reduce them."
        action={
          <SegmentedControl
            label="Transactions shown"
            size="sm"
            value={scope}
            onChange={setScope}
            options={[
              { value: 'month', label: formatMonth(month, 'short') },
              { value: 'all', label: 'All time' },
            ]}
          />
        }
      >
        {transactions.length === 0 ? (
          <EmptyState
            compact
            icon={<HandCoins className="size-5" />}
            title={scope === 'month' ? `Nothing moved to savings in ${formatMonth(month)}` : 'No savings recorded yet'}
            description="Money only counts as saved when you record it here, so your remaining balance and savings never overlap."
            action={
              <Button variant="primary" size="sm" icon={<ArrowDownToLine className="size-4" />} onClick={() => setForm({ open: true, type: 'deposit' })}>
                Add to savings
              </Button>
            }
          />
        ) : (
          <ul className="-my-1 divide-y divide-line">
            {transactions.map((t) => {
              const deposit = t.type === 'deposit';
              return (
                <li key={t.id} className="flex items-center gap-3 py-3">
                  <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${deposit ? 'bg-positive/12 text-positive' : 'bg-teal/10 text-teal'}`}>
                    {deposit ? <ArrowDownToLine className="size-[18px]" aria-hidden /> : <ArrowUpFromLine className="size-[18px]" aria-hidden />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-fg">{deposit ? 'Added to savings' : 'Withdrawn from savings'}</p>
                    <p className="truncate text-[12.5px] text-fg-2">
                      {formatDate(t.date)}
                      {t.note ? ` · ${t.note}` : ''}
                    </p>
                  </div>
                  <p className={`num shrink-0 text-[15px] font-semibold ${deposit ? 'text-positive' : 'text-fg'}`}>
                    {deposit ? '+' : '−'}
                    {formatMoney(t.amount)}
                  </p>
                  <div className="flex shrink-0 gap-0.5">
                    <Button variant="ghost" size="icon-sm" onClick={() => setForm({ open: true, transaction: t })} aria-label="Edit savings entry" title="Edit">
                      <Pencil className="size-4" />
                    </Button>
                    <Button variant="subtle-danger" size="icon-sm" onClick={() => removeTransaction(t)} aria-label="Delete savings entry" title="Delete">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title="Savings history" subtitle="Month by month, up to the selected month" bodyClassName="px-0 sm:px-0 pb-2">
        {history.length === 0 ? (
          <div className="px-5 sm:px-6">
            <EmptyState compact icon={<History className="size-5" />} title="No history yet" description="Once you have a salary, expenses or savings recorded, each month appears here." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[760px] text-[13px]">
              <thead>
                <tr className="border-y border-line bg-white/[0.025] text-left text-[11.5px] font-semibold tracking-wide text-fg-2 uppercase">
                  <th className="px-5 py-2.5 sm:px-6">Month</th>
                  <th className="px-3 py-2.5 text-right">Salary</th>
                  <th className="px-3 py-2.5 text-right">Expenses</th>
                  <th className="px-3 py-2.5 text-right">Monthly savings</th>
                  <th className="px-3 py-2.5 text-right">Rate</th>
                  <th className="px-3 py-2.5 text-right">Moved to savings</th>
                  <th className="px-3 py-2.5 text-right">Goal</th>
                  <th className="px-5 py-2.5 text-right sm:px-6">Accumulated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {history.map((h) => {
                  const met = h.savingsGoal > 0 && h.netSaved >= h.savingsGoal;
                  const empty = isEmptyMonth(h);
                  return (
                    <tr key={h.month} className={h.month === month ? 'bg-teal/10' : ''}>
                      <td className="px-5 py-3 font-medium text-fg sm:px-6">
                        {formatMonth(h.month, 'short')}
                        {empty && <span className="ml-2 text-xs font-normal text-fg-3">no activity</span>}
                      </td>
                      <td className="px-3 py-3 text-right text-fg-2">{formatMoney(h.salary)}</td>
                      <td className="px-3 py-3 text-right text-fg-2">{formatMoney(h.totalSpent)}</td>
                      <td className={`px-3 py-3 text-right font-medium ${h.monthlySavings < 0 ? 'text-negative' : 'text-fg'}`}>{formatMoney(h.monthlySavings)}</td>
                      <td className="px-3 py-3 text-right text-fg-2">{formatPercent(h.savingsRate)}</td>
                      <td className="px-3 py-3 text-right text-fg">{formatMoney(h.netSaved)}</td>
                      <td className="px-3 py-3 text-right">
                        {h.savingsGoal > 0 ? (
                          <span className={`inline-flex items-center gap-1 ${met ? 'text-positive' : 'text-fg-2'}`}>
                            {met && <CheckCircle2 className="size-3.5" aria-label="Goal met" />}
                            {formatMoney(h.savingsGoal)}
                          </span>
                        ) : (
                          <span className="text-fg-3">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-fg sm:px-6">{formatMoney(h.accumulatedSavings)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <SavingsTransactionModal state={form} month={month} onClose={() => setForm({ open: false })} />
      <SavingsGoalModal open={goalOpen} month={month} onClose={() => setGoalOpen(false)} />
    </div>
  );
}
