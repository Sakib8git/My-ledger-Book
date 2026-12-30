import { Check, Clock, Pencil, Repeat, Trash2 } from 'lucide-react';
import { useConfirm } from '../../components/feedback/ConfirmDialog';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { Badge } from '../../components/ui/display';
import { deleteExpense, setExpenseStatus } from '../../domain/operations';
import type { Category, Expense } from '../../domain/types';
import { formatDate } from '../../lib/date';
import { formatMoney } from '../../lib/money';
import { useFinance } from '../../state/FinanceProvider';

export function expenseTitle(expense: Expense, category?: Category): string {
  return expense.description || category?.name || 'Expense';
}

export function useExpenseActions() {
  const { commit } = useFinance();
  const confirm = useConfirm();
  const toast = useToast();

  const remove = async (expense: Expense, category?: Category) => {
    const { confirmed } = await confirm({
      title: 'Delete this expense?',
      message: (
        <>
          <p>
            <strong>{expenseTitle(expense, category)}</strong> — {formatMoney(expense.amount)} on {formatDate(expense.date)} will be
            removed, and every total, budget and report will update.
          </p>
          {expense.source === 'recurring' && (
            <p className="mt-2 text-fg-2">This recurring occurrence won’t be generated again.</p>
          )}
        </>
      ),
      confirmLabel: 'Delete expense',
    });
    if (!confirmed) return;
    const result = commit((d, ctx) => deleteExpense(d, expense.id, ctx));
    if (result.ok) toast.success('Expense deleted');
    else toast.error('Could not delete', result.error);
  };

  const markPaid = (expense: Expense) => {
    const result = commit((d, ctx) => setExpenseStatus(d, expense.id, 'paid', ctx));
    if (result.ok) toast.success('Marked as paid', expenseTitle(expense));
  };

  return { remove, markPaid };
}

interface ExpenseRowProps {
  expense: Expense;
  category?: Category;
  onEdit?: (expense: Expense) => void;
  showDate?: boolean;
  showActions?: boolean;
}

export function ExpenseRow({ expense, category, onEdit, showDate = true, showActions = true }: ExpenseRowProps) {
  const { remove, markPaid } = useExpenseActions();
  const title = expenseTitle(expense, category);
  const meta = [category?.name, showDate ? formatDate(expense.date) : null, expense.paymentMethod].filter(Boolean).join(' · ');

  return (
    <div className="group flex items-center gap-3 py-3">
      <CategoryIcon category={category} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="truncate text-[14px] font-medium text-fg">{title}</p>
          {expense.source === 'recurring' && (
            <Badge tone="accent" icon={<Repeat className="size-3" aria-hidden />}>
              Recurring
            </Badge>
          )}
          {expense.status === 'pending' && (
            <Badge tone="warning" icon={<Clock className="size-3" aria-hidden />}>
              Pending
            </Badge>
          )}
        </div>
        <p className="mt-0.5 truncate text-[12.5px] text-fg-2">
          {meta}
          {expense.note ? <span className="text-fg-3"> — {expense.note}</span> : null}
        </p>
      </div>
      {/* Phones: amount above the actions, leaving the title room to breathe. */}
      <div className="flex shrink-0 flex-col items-end gap-0.5 sm:flex-row sm:items-center sm:gap-3">
      <p className="num text-[15px] font-semibold text-fg">{formatMoney(expense.amount)}</p>
      {showActions && (
        <div className="-mr-1.5 flex items-center gap-0.5 sm:mr-0">
          {expense.status === 'pending' && (
            <Button variant="ghost" size="icon-sm" onClick={() => markPaid(expense)} aria-label={`Mark ${title} as paid`} title="Mark as paid">
              <Check className="size-4 text-positive" />
            </Button>
          )}
          {onEdit && (
            <Button variant="ghost" size="icon-sm" onClick={() => onEdit(expense)} aria-label={`Edit ${title}`} title="Edit">
              <Pencil className="size-4" />
            </Button>
          )}
          <Button variant="subtle-danger" size="icon-sm" onClick={() => remove(expense, category)} aria-label={`Delete ${title}`} title="Delete">
            <Trash2 className="size-4" />
          </Button>
        </div>
      )}
      </div>
    </div>
  );
}
