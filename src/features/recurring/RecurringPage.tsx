import { CalendarClock, CircleDollarSign, Clock, ListChecks, Pause, Pencil, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useConfirm } from '../../components/feedback/ConfirmDialog';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { Badge, EmptyState, PageHeader, StatTile } from '../../components/ui/display';
import { SegmentedControl } from '../../components/ui/fields';
import { deleteRecurring, pauseRecurring, resumeRecurring } from '../../domain/operations';
import { FREQUENCY_LABELS, monthlyEquivalent, upcomingRecurring } from '../../domain/recurring';
import type { RecurringExpense } from '../../domain/types';
import { formatDate, formatMonth, relativeDay } from '../../lib/date';
import { formatMoney, sumMoney } from '../../lib/money';
import { useAppUI } from '../../state/AppUI';
import { useFinance } from '../../state/FinanceProvider';
import { useCategoryMap } from '../../state/hooks';
import { ExpenseRow } from '../expenses/ExpenseRow';
import { RecurringFormModal } from './RecurringFormModal';

const STATUS_ORDER = { active: 0, paused: 1, ended: 2 } as const;

function StatusBadge({ schedule }: { schedule: RecurringExpense }) {
  if (schedule.status === 'paused') return <Badge tone="neutral" icon={<Pause className="size-3" aria-hidden />}>Paused</Badge>;
  if (schedule.status === 'ended') return <Badge tone="neutral">Ended</Badge>;
  return <Badge tone="success" icon={<Repeat className="size-3" aria-hidden />}>Active</Badge>;
}

export function RecurringPage() {
  const { data, today, commit } = useFinance();
  const { month, openExpenseForm } = useAppUI();
  const categories = useCategoryMap();
  const confirm = useConfirm();
  const toast = useToast();
  const [form, setForm] = useState<{ open: boolean; schedule?: RecurringExpense }>({ open: false });
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');

  const schedules = useMemo(
    () => [...data.recurring].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.nextDueDate.localeCompare(b.nextDueDate)),
    [data.recurring],
  );
  const active = schedules.filter((s) => s.status === 'active');
  const upcoming = useMemo(() => upcomingRecurring(data, today, 30), [data, today]);
  const pending = useMemo(
    () => data.expenses.filter((e) => e.status === 'pending').sort((a, b) => a.date.localeCompare(b.date)),
    [data.expenses],
  );
  const generatedThisMonth = useMemo(
    () =>
      data.expenses
        .filter((e) => e.source === 'recurring' && e.date.startsWith(month))
        .filter((e) => statusFilter === 'all' || e.status === statusFilter)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [data.expenses, month, statusFilter],
  );
  const generatedCounts = useMemo(() => {
    const inMonth = data.expenses.filter((e) => e.source === 'recurring' && e.date.startsWith(month));
    return { paid: inMonth.filter((e) => e.status === 'paid').length, pending: inMonth.filter((e) => e.status === 'pending').length };
  }, [data.expenses, month]);

  const commitment = sumMoney(active.map(monthlyEquivalent));
  const nextDue = upcoming[0];

  const togglePause = (schedule: RecurringExpense) => {
    if (schedule.status === 'active') {
      const result = commit((d, ctx) => pauseRecurring(d, schedule.id, ctx));
      if (result.ok) toast.success(`${schedule.name} paused`, 'No expenses are generated while it is paused.');
      return;
    }
    let nextDate = '';
    const result = commit((d, ctx) => {
      const updated = resumeRecurring(d, schedule.id, ctx);
      nextDate = updated.recurring.find((s) => s.id === schedule.id)?.nextDueDate ?? '';
      return updated;
    });
    if (result.ok) toast.success(`${schedule.name} resumed`, nextDate ? `Next due ${formatDate(nextDate)}. Dates missed while paused were skipped.` : undefined);
  };

  const remove = async (schedule: RecurringExpense) => {
    const generatedCount = data.expenses.filter((e) => e.recurringId === schedule.id).length;
    const { confirmed, optionChecked } = await confirm({
      title: `Delete “${schedule.name}”?`,
      message: (
        <p>
          The schedule stops and no further expenses will be generated.
          {generatedCount > 0 && <> The {generatedCount} expense{generatedCount === 1 ? '' : 's'} it already recorded stay in your history unless you choose otherwise.</>}
        </p>
      ),
      confirmLabel: 'Delete schedule',
      option: generatedCount > 0 ? { label: `Also delete the ${generatedCount} expense${generatedCount === 1 ? '' : 's'} it recorded (totals will change)` } : undefined,
    });
    if (!confirmed) return;
    const result = commit((d) => deleteRecurring(d, schedule.id, { keepTransactions: !optionChecked }));
    if (result.ok) toast.success('Recurring expense deleted');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recurring expenses"
        description="Bills and subscriptions that are recorded automatically each time they fall due."
        actions={
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setForm({ open: true })}>
            Add recurring expense
          </Button>
        }
      />

      {data.recurring.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Repeat className="size-5" />}
            title="No recurring expenses yet"
            description="Add house rent, internet, electricity, mobile recharge or subscriptions once. Each time one falls due it is added to your expense history automatically — never twice."
            action={
              <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setForm({ open: true })}>
                Add recurring expense
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile label="Active schedules" icon={<Repeat className="size-4" />} value={active.length} caption={`${schedules.length - active.length} paused or ended`} />
            <StatTile label="Monthly commitment" icon={<CircleDollarSign className="size-4" />} value={formatMoney(commitment)} caption="Average per month across active schedules" />
            <StatTile
              label="Awaiting payment"
              icon={<Clock className="size-4" />}
              value={pending.length}
              caption={pending.length ? `${formatMoney(sumMoney(pending.map((e) => e.amount)))} recorded, not yet paid` : 'Everything is paid'}
            />
            <StatTile
              label="Next due"
              icon={<CalendarClock className="size-4" />}
              value={nextDue ? formatDate(nextDue.date, 'short') : '—'}
              caption={nextDue ? `${nextDue.schedule.name} · ${formatMoney(nextDue.schedule.amount)}` : 'Nothing in the next 30 days'}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Awaiting payment" subtitle="Recorded and counted in spending — mark each one paid once you’ve paid it">
              {pending.length === 0 ? (
                <EmptyState compact icon={<ListChecks className="size-5" />} title="All caught up" description="Recurring expenses waiting to be paid will appear here." />
              ) : (
                <div className="-my-3 divide-y divide-line">
                  {pending.map((e) => (
                    <ExpenseRow key={e.id} expense={e} category={categories.get(e.categoryId)} onEdit={openExpenseForm} />
                  ))}
                </div>
              )}
            </Card>
            <Card title="Upcoming" subtitle="Due in the next 30 days">
              {upcoming.length === 0 ? (
                <EmptyState compact icon={<CalendarClock className="size-5" />} title="Nothing due soon" description="No active schedule falls due in the next 30 days." />
              ) : (
                <ul className="-my-1 divide-y divide-line">
                  {upcoming.map(({ schedule, date }) => (
                    <li key={`${schedule.id}-${date}`} className="flex items-center gap-3 py-3">
                      <CategoryIcon category={categories.get(schedule.categoryId)} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-medium text-fg">{schedule.name}</p>
                        <p className="text-[12.5px] text-fg-2">
                          {formatDate(date)} · {relativeDay(date, today)}
                        </p>
                      </div>
                      <span className="num text-[14px] font-semibold text-fg">{formatMoney(schedule.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title="Schedules" subtitle={`${schedules.length} recurring expense${schedules.length === 1 ? '' : 's'}`}>
            <ul className="-my-1 divide-y divide-line">
              {schedules.map((s) => (
                <li key={s.id} className={`flex flex-wrap items-center gap-3 py-4 sm:flex-nowrap ${s.status !== 'active' ? 'opacity-75' : ''}`}>
                  <CategoryIcon category={categories.get(s.categoryId)} />
                  {/* On phones the details take the full row; amount and actions wrap below. */}
                  <div className="min-w-0 flex-1 basis-[calc(100%-52px)] sm:basis-auto">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14px] font-medium text-fg">{s.name}</p>
                      <StatusBadge schedule={s} />
                      {s.autoMarkPaid && <Badge tone="subtle">Auto-paid</Badge>}
                    </div>
                    <p className="mt-0.5 text-[12.5px] text-fg-2">
                      {categories.get(s.categoryId)?.name} · {FREQUENCY_LABELS[s.frequency]}
                      {s.status === 'active' && <> · Next {formatDate(s.nextDueDate)}</>}
                      {s.status === 'ended' && s.endDate && <> · Ended {formatDate(s.endDate)}</>}
                      {s.status === 'paused' && <> · Paused</>}
                      {s.endDate && s.status !== 'ended' && <> · Until {formatDate(s.endDate)}</>}
                    </p>
                  </div>
                  <div className="max-sm:ml-[52px] sm:text-right">
                    <p className="num text-[15px] font-semibold text-fg">{formatMoney(s.amount)}</p>
                    {s.frequency !== 'monthly' && <p className="num text-[12px] text-fg-2">≈ {formatMoney(monthlyEquivalent(s))}/month</p>}
                  </div>
                  <div className="flex shrink-0 gap-0.5 max-sm:ml-auto">
                    <Button variant="ghost" size="icon-sm" onClick={() => setForm({ open: true, schedule: s })} aria-label={`Edit ${s.name}`} title="Edit">
                      <Pencil className="size-4" />
                    </Button>
                    {s.status !== 'ended' && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => togglePause(s)}
                        aria-label={s.status === 'active' ? `Pause ${s.name}` : `Resume ${s.name}`}
                        title={s.status === 'active' ? 'Pause' : 'Resume'}
                      >
                        {s.status === 'active' ? <Pause className="size-4" /> : <Play className="size-4" />}
                      </Button>
                    )}
                    <Button variant="subtle-danger" size="icon-sm" onClick={() => remove(s)} aria-label={`Delete ${s.name}`} title="Delete">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <Card
            title={`Recorded in ${formatMonth(month)}`}
            subtitle={`${generatedCounts.paid} paid · ${generatedCounts.pending} pending`}
            action={
              <SegmentedControl
                label="Payment status"
                size="sm"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'paid', label: 'Paid' },
                  { value: 'pending', label: 'Pending' },
                ]}
              />
            }
          >
            {generatedThisMonth.length === 0 ? (
              <EmptyState
                compact
                icon={<Repeat className="size-5" />}
                title={statusFilter === 'all' ? `Nothing recorded in ${formatMonth(month)}` : `No ${statusFilter} recurring expenses this month`}
                description="Generated recurring expenses for the selected month appear here and in your expense history."
              />
            ) : (
              <div className="-my-3 divide-y divide-line">
                {generatedThisMonth.map((e) => (
                  <ExpenseRow key={e.id} expense={e} category={categories.get(e.categoryId)} onEdit={openExpenseForm} />
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      <RecurringFormModal open={form.open} schedule={form.schedule} onClose={() => setForm({ open: false })} />
    </div>
  );
}
