import { AlertTriangle } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { Field, MoneyInput, SegmentedControl, TextInput } from '../../components/ui/fields';
import { Modal } from '../../components/ui/Modal';
import { MonthPicker } from '../../components/ui/MonthPicker';
import { buildMonthSummary, effectiveMonthlyRecord, savingsBalanceAsOf } from '../../domain/monthly';
import { addSavingsTransaction, setSavingsGoal, updateSavingsTransaction, type SavingsInput } from '../../domain/operations';
import { validateSavingsChange } from '../../domain/savings';
import type { SavingsTransaction, SavingsTransactionType } from '../../domain/types';
import { formatMonth, isValidISODate, monthKeyOf, todayISO, type MonthKey } from '../../lib/date';
import { formatMoney, parseAmount } from '../../lib/money';
import { useFinance } from '../../state/FinanceProvider';

/* ───────────────────────── Deposit / withdrawal ───────────────────────── */

export interface SavingsFormState {
  open: boolean;
  type?: SavingsTransactionType;
  transaction?: SavingsTransaction;
  presetAmount?: number;
}

export function SavingsTransactionModal({ state, month, onClose }: { state: SavingsFormState; month: MonthKey; onClose: () => void }) {
  const editing = state.transaction;
  const title = editing ? 'Edit savings entry' : state.type === 'withdrawal' ? 'Withdraw from savings' : 'Move money to savings';
  return (
    <Modal
      open={state.open}
      onClose={onClose}
      title={title}
      description="Savings are tracked separately: they are never counted as an expense."
    >
      {state.open && <SavingsTransactionForm state={state} month={month} onDone={onClose} />}
    </Modal>
  );
}

function SavingsTransactionForm({ state, month, onDone }: { state: SavingsFormState; month: MonthKey; onDone: () => void }) {
  const { data, commit } = useFinance();
  const toast = useToast();
  const editing = state.transaction;
  const today = todayISO();

  const [type, setType] = useState<SavingsTransactionType>(editing?.type ?? state.type ?? 'deposit');
  const [amount, setAmount] = useState(editing ? String(editing.amount) : state.presetAmount ? String(state.presetAmount) : '');
  const [date, setDate] = useState(editing?.date ?? (monthKeyOf(today) === month ? today : `${month}-01`));
  const [note, setNote] = useState(editing?.note ?? '');
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const parsed = parseAmount(amount);
  const validDate = isValidISODate(date);

  const ruleError = useMemo(() => {
    if (parsed === null || parsed <= 0 || !validDate) return null;
    return validateSavingsChange(data.savingsTransactions, { id: editing?.id, type, amount: parsed, date });
  }, [data.savingsTransactions, editing?.id, type, parsed, date, validDate]);

  // Deposits larger than the month's remaining balance are allowed (e.g. a bonus or
  // money from elsewhere) but flagged, since the balance would go negative.
  const balanceWarning = useMemo(() => {
    if (type !== 'deposit' || parsed === null || !validDate) return null;
    const summary = buildMonthSummary(data, monthKeyOf(date));
    const editingOffset = editing && editing.type === 'deposit' && monthKeyOf(editing.date) === monthKeyOf(date) ? editing.amount : 0;
    const available = summary.remainingBalance + editingOffset;
    return parsed > available ? available : null;
  }, [type, parsed, validDate, data, date, editing]);

  const balanceNow = savingsBalanceAsOf(data.savingsTransactions);
  const amountError = submitted && (parsed === null || parsed <= 0) ? 'Enter an amount greater than zero.' : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (parsed === null || parsed <= 0 || !validDate || ruleError) return;
    const input: SavingsInput = { type, amount: parsed, date, note };
    const result = commit((d, ctx) => (editing ? updateSavingsTransaction(d, editing.id, input, ctx) : addSavingsTransaction(d, input, ctx)));
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    toast.success(
      editing ? 'Savings entry updated' : type === 'deposit' ? 'Moved to savings' : 'Withdrawn from savings',
      formatMoney(parsed),
    );
    onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <SegmentedControl
        label="Savings entry type"
        value={type}
        onChange={setType}
        options={[
          { value: 'deposit', label: 'Add to savings' },
          { value: 'withdrawal', label: 'Withdraw' },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount" error={amountError} hint={type === 'withdrawal' ? `Saved now: ${formatMoney(balanceNow)}` : undefined}>
          {({ id, describedBy, invalid }) => (
            <MoneyInput id={id} value={amount} onChange={(e) => setAmount(e.target.value)} aria-describedby={describedBy} aria-invalid={invalid} autoFocus />
          )}
        </Field>
        <Field label="Date" error={submitted && !validDate ? 'Choose a valid date.' : null}>
          {({ id, invalid }) => <TextInput id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-invalid={invalid} />}
        </Field>
      </div>
      <Field label="Note" optional>
        {({ id }) => <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === 'deposit' ? 'e.g. Emergency fund' : 'e.g. Laptop repair'} maxLength={120} />}
      </Field>

      {ruleError && (
        <p className="flex gap-2 rounded-xl bg-negative/12 px-3 py-2.5 text-[13px] font-medium text-negative" role="alert">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {ruleError}
        </p>
      )}
      {!ruleError && balanceWarning !== null && (
        <p className="flex gap-2 rounded-xl bg-warning/12 px-3 py-2.5 text-[13px] text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          This is more than the {formatMoney(Math.max(0, balanceWarning))} remaining balance for {formatMonth(monthKeyOf(date))}. You can still save it
          (for example from a bonus), but that month’s balance will show as negative.
        </p>
      )}
      {formError && (
        <p className="rounded-xl bg-negative/12 px-3 py-2.5 text-[13px] font-medium text-negative" role="alert">
          {formError}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={Boolean(ruleError)}>
          {editing ? 'Save changes' : type === 'deposit' ? 'Add to savings' : 'Withdraw'}
        </Button>
      </div>
    </form>
  );
}

/* ───────────────────────────── Goal ───────────────────────────── */

export function SavingsGoalModal({ open, month, onClose }: { open: boolean; month: MonthKey; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Monthly savings goal" description="How much you aim to move into savings each month.">
      {open && <SavingsGoalForm initialMonth={month} onDone={onClose} />}
    </Modal>
  );
}

function SavingsGoalForm({ initialMonth, onDone }: { initialMonth: MonthKey; onDone: () => void }) {
  const { data, commit } = useFinance();
  const toast = useToast();
  const [month, setMonth] = useState(initialMonth);
  const current = effectiveMonthlyRecord(data.savingsGoals, month);
  const [amount, setAmount] = useState(current ? String(current.amount) : '');
  const [error, setError] = useState<string | null>(null);
  const salary = buildMonthSummary(data, month).salary;
  const parsed = parseAmount(amount);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (parsed === null) {
      setError('Enter a goal amount (use 0 to remove the goal from this month on).');
      return;
    }
    const result = commit((d, ctx) => setSavingsGoal(d, month, parsed, ctx));
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success('Savings goal saved', `${formatMoney(parsed)} a month from ${formatMonth(month)}`);
    onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <p className="mb-1.5 text-[13px] font-medium text-fg-2">Applies from</p>
        <MonthPicker value={month} onChange={setMonth} align="left" label="Goal applies from" />
      </div>
      <Field
        label="Goal per month"
        error={error}
        hint={
          parsed && salary > 0
            ? `${Math.round((parsed / salary) * 100)}% of your ${formatMoney(salary)} salary. Applies to later months too, until changed.`
            : 'Applies to this and later months until you change it. Earlier months keep their goal.'
        }
      >
        {({ id, describedBy, invalid }) => (
          <MoneyInput id={id} value={amount} onChange={(e) => setAmount(e.target.value)} aria-describedby={describedBy} aria-invalid={invalid} autoFocus />
        )}
      </Field>
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button variant="primary" type="submit">
          Save goal
        </Button>
      </div>
    </form>
  );
}
