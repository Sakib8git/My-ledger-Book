import { AlertTriangle, Copy, OctagonAlert, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useConfirm } from '../../components/feedback/ConfirmDialog';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { BudgetStatusBadge, EmptyState, PageHeader, ProgressBar, StatTile, budgetTone } from '../../components/ui/display';
import { Field, MoneyInput, SelectInput } from '../../components/ui/fields';
import { Modal } from '../../components/ui/Modal';
import { BUDGET_WARNING_PERCENT, budgetsForMonth, latestBudgetMonthBefore } from '../../domain/budgets';
import { copyBudgets, deleteBudget, setBudget } from '../../domain/operations';
import type { CategoryBudget } from '../../domain/types';
import { formatMonth, type MonthKey } from '../../lib/date';
import { formatMoney, formatPercent, parseAmount } from '../../lib/money';
import { useAppUI } from '../../state/AppUI';
import { useFinance } from '../../state/FinanceProvider';
import { useBudgetReport, useCategoryMap, useMonthSummary, useSortedCategories } from '../../state/hooks';

interface FormState {
  open: boolean;
  budget?: CategoryBudget;
  categoryId?: string;
}

export function BudgetsPage() {
  const { data, commit } = useFinance();
  const { month } = useAppUI();
  const confirm = useConfirm();
  const toast = useToast();
  const report = useBudgetReport(month);
  const categories = useCategoryMap();
  const [form, setForm] = useState<FormState>({ open: false });

  const sourceMonth = latestBudgetMonthBefore(data.budgets, month);
  const copyable = useMemo(() => {
    if (!sourceMonth) return 0;
    const existing = new Set(budgetsForMonth(data.budgets, month).map((b) => b.categoryId));
    return budgetsForMonth(data.budgets, sourceMonth).filter((b) => !existing.has(b.categoryId)).length;
  }, [data.budgets, month, sourceMonth]);

  const copy = () => {
    if (!sourceMonth) return;
    let copied = 0;
    const result = commit((d, ctx) => {
      const r = copyBudgets(d, sourceMonth, month, ctx);
      copied = r.copied;
      return r.data;
    });
    if (result.ok) toast.success(`${copied} budget${copied === 1 ? '' : 's'} copied`, `From ${formatMonth(sourceMonth)} to ${formatMonth(month)}`);
  };

  const remove = async (budget: CategoryBudget) => {
    const name = categories.get(budget.categoryId)?.name ?? 'this category';
    const { confirmed } = await confirm({
      title: 'Remove this budget?',
      message: (
        <p>
          The {formatMoney(budget.amount)} budget for <strong>{name}</strong> in {formatMonth(month)} will be removed. Expenses are not affected,
          and other months keep their budgets.
        </p>
      ),
      confirmLabel: 'Remove budget',
    });
    if (!confirmed) return;
    const result = commit((d) => deleteBudget(d, budget.id));
    if (result.ok) toast.success('Budget removed');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Budgets"
        description={`Category spending limits for ${formatMonth(month)}, measured against actual expenses.`}
        actions={
          <>
            {sourceMonth && copyable > 0 && (
              <Button icon={<Copy className="size-4" />} onClick={copy}>
                Copy from {formatMonth(sourceMonth, 'short')}
              </Button>
            )}
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setForm({ open: true })}>
              Add budget
            </Button>
          </>
        }
      />

      {report.rows.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Total budget" value={formatMoney(report.totalBudget)} caption={`${report.rows.length} categor${report.rows.length === 1 ? 'y' : 'ies'}`} />
          <StatTile label="Spent in budgeted categories" value={formatMoney(report.totalSpentInBudgeted)} caption={`${formatPercent(report.overallPercent, { digits: 0 })} of total budget`}>
            <ProgressBar
              value={report.overallPercent ?? 0}
              tone={(report.overallPercent ?? 0) > 100 ? 'danger' : (report.overallPercent ?? 0) >= BUDGET_WARNING_PERCENT ? 'warning' : 'neutral'}
              size="sm"
              label="Total budget used"
            />
          </StatTile>
          <StatTile
            label={report.totalRemaining < 0 ? 'Over total budget' : 'Remaining budget'}
            value={formatMoney(Math.abs(report.totalRemaining))}
            tone={report.totalRemaining < 0 ? 'danger' : 'default'}
            caption="Across all budgeted categories"
          />
          <StatTile
            label="Alerts"
            value={report.exceededCount + report.warningCount === 0 ? 'All on track' : `${report.exceededCount + report.warningCount}`}
            caption={
              report.exceededCount + report.warningCount === 0
                ? `Warnings start at ${BUDGET_WARNING_PERCENT}% of a budget`
                : `${report.exceededCount} over budget · ${report.warningCount} at ${BUDGET_WARNING_PERCENT}%+`
            }
            tone={report.exceededCount > 0 ? 'danger' : 'default'}
          />
        </div>
      )}

      {report.exceededCount > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-negative/30 bg-negative/12 p-4 text-sm text-negative" role="alert">
          <OctagonAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>
            <strong>Over budget:</strong>{' '}
            {report.rows
              .filter((r) => r.status === 'exceeded')
              .map((r) => `${r.categoryName} by ${formatMoney(-r.remaining)}`)
              .join(', ')}
            .
          </p>
        </div>
      )}
      {report.exceededCount === 0 && report.warningCount > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning/12 p-4 text-sm text-warning" role="status">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>
            <strong>Approaching limits:</strong>{' '}
            {report.rows
              .filter((r) => r.status === 'warning' || r.status === 'reached')
              .map((r) => `${r.categoryName} (${formatPercent(r.percent, { digits: 0 })})`)
              .join(', ')}
            .
          </p>
        </div>
      )}

      <Card title="Category budgets" subtitle={formatMonth(month)}>
        {report.rows.length === 0 ? (
          <EmptyState
            icon={<Target className="size-5" />}
            title={`No budgets for ${formatMonth(month)}`}
            description="Each month has its own budgets. Set limits per category and progress updates automatically as expenses are added."
            action={
              <>
                {sourceMonth && copyable > 0 && (
                  <Button icon={<Copy className="size-4" />} onClick={copy}>
                    Copy {copyable} from {formatMonth(sourceMonth, 'short')}
                  </Button>
                )}
                <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setForm({ open: true })}>
                  Add budget
                </Button>
              </>
            }
          />
        ) : (
          <ul className="-my-1 divide-y divide-line">
            {report.rows.map((row) => (
              <li key={row.budget.id} className="py-4">
                <div className="flex items-center gap-3">
                  <CategoryIcon category={categories.get(row.budget.categoryId)} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14px] font-medium text-fg">{row.categoryName}</p>
                      <BudgetStatusBadge status={row.status} />
                    </div>
                    <p className="num mt-0.5 text-[12.5px] text-fg-2">
                      {formatMoney(row.spent)} of {formatMoney(row.budget.amount)} · {formatPercent(row.percent, { digits: 0 })} used
                    </p>
                  </div>
                  <div className="hidden text-right sm:block">
                    <p className={`num text-[15px] font-semibold ${row.remaining < 0 ? 'text-negative' : 'text-fg'}`}>
                      {formatMoney(Math.abs(row.remaining))}
                    </p>
                    <p className="text-[12px] text-fg-2">{row.remaining < 0 ? 'over budget' : 'remaining'}</p>
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    <Button variant="ghost" size="icon-sm" onClick={() => setForm({ open: true, budget: row.budget })} aria-label={`Edit ${row.categoryName} budget`} title="Edit">
                      <Pencil className="size-4" />
                    </Button>
                    <Button variant="subtle-danger" size="icon-sm" onClick={() => remove(row.budget)} aria-label={`Remove ${row.categoryName} budget`} title="Remove">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
                <div className="mt-3 sm:pl-[52px]">
                  <ProgressBar value={row.percent} tone={budgetTone(row.status)} label={`${row.categoryName} budget used`} />
                  <p className={`num mt-1.5 text-[12px] sm:hidden ${row.remaining < 0 ? 'text-negative' : 'text-fg-2'}`}>
                    {row.remaining < 0 ? `Over by ${formatMoney(-row.remaining)}` : `${formatMoney(row.remaining)} remaining`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {report.unbudgeted.length > 0 && (
        <Card title="Spending without a budget" subtitle="Categories you spent in this month that have no limit set">
          <ul className="-my-1 divide-y divide-line">
            {report.unbudgeted.map((u) => (
              <li key={u.categoryId} className="flex items-center gap-3 py-3">
                <CategoryIcon category={categories.get(u.categoryId)} size="sm" />
                <p className="min-w-0 flex-1 truncate text-[14px] text-fg">{u.categoryName}</p>
                <p className="num text-[14px] font-semibold text-fg">{formatMoney(u.spent)}</p>
                <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => setForm({ open: true, categoryId: u.categoryId })}>
                  Set budget
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <BudgetFormModal state={form} month={month} onClose={() => setForm({ open: false })} />
    </div>
  );
}

function BudgetFormModal({ state, month, onClose }: { state: FormState; month: MonthKey; onClose: () => void }) {
  return (
    <Modal open={state.open} onClose={onClose} title={state.budget ? 'Edit budget' : 'Add budget'} description={`Spending limit for ${formatMonth(month)}.`}>
      {state.open && <BudgetForm state={state} month={month} onDone={onClose} />}
    </Modal>
  );
}

function BudgetForm({ state, month, onDone }: { state: FormState; month: MonthKey; onDone: () => void }) {
  const { data, commit } = useFinance();
  const toast = useToast();
  const categories = useSortedCategories();
  const summary = useMonthSummary(month);
  const taken = new Set(budgetsForMonth(data.budgets, month).map((b) => b.categoryId));
  const available = categories.filter((c) => !taken.has(c.id) || c.id === state.budget?.categoryId);

  const [categoryId, setCategoryId] = useState(state.budget?.categoryId ?? state.categoryId ?? '');
  const [amount, setAmount] = useState(state.budget ? String(state.budget.amount) : '');
  const [errors, setErrors] = useState<{ category?: string; amount?: string; form?: string }>({});
  const spent = categoryId ? (summary.byCategory[categoryId] ?? 0) : 0;
  const parsed = parseAmount(amount);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    if (!categoryId) next.category = 'Choose a category.';
    if (parsed === null || parsed <= 0) next.amount = 'Enter a budget greater than zero.';
    setErrors(next);
    if (next.category || next.amount) return;
    const result = commit((d, ctx) => setBudget(d, { month, categoryId, amount: parsed as number }, ctx));
    if (!result.ok) {
      setErrors({ form: result.error });
      return;
    }
    toast.success(state.budget ? 'Budget updated' : 'Budget added', `${data.categories.find((c) => c.id === categoryId)?.name}: ${formatMoney(parsed as number)}`);
    onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Category" error={errors.category}>
        {({ id, invalid }) => (
          <SelectInput id={id} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} disabled={Boolean(state.budget)} aria-invalid={invalid}>
            <option value="" disabled>
              {available.length ? 'Choose a category' : 'Every category already has a budget'}
            </option>
            {available.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectInput>
        )}
      </Field>
      <Field
        label="Monthly budget"
        error={errors.amount}
        hint={categoryId ? `Already spent in ${formatMonth(month)}: ${formatMoney(spent)}${parsed ? ` (${Math.round((spent / parsed) * 100)}% of this budget)` : ''}` : undefined}
      >
        {({ id, describedBy, invalid }) => (
          <MoneyInput id={id} value={amount} onChange={(e) => setAmount(e.target.value)} aria-describedby={describedBy} aria-invalid={invalid} autoFocus />
        )}
      </Field>
      {errors.form && (
        <p className="rounded-xl bg-negative/12 px-3 py-2.5 text-[13px] font-medium text-negative" role="alert">
          {errors.form}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button variant="primary" type="submit">
          {state.budget ? 'Save budget' : 'Add budget'}
        </Button>
      </div>
    </form>
  );
}
