import { useState, type FormEvent } from 'react';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { Field, MoneyInput } from '../../components/ui/fields';
import { Modal } from '../../components/ui/Modal';
import { MonthPicker } from '../../components/ui/MonthPicker';
import { effectiveMonthlyRecord } from '../../domain/monthly';
import { setSalary } from '../../domain/operations';
import { formatMonth, type MonthKey } from '../../lib/date';
import { formatMoney, parseAmount } from '../../lib/money';
import { useFinance } from '../../state/FinanceProvider';

interface Props {
  open: boolean;
  month: MonthKey;
  onClose: () => void;
}

export function SalaryFormModal({ open, month, onClose }: Props) {
  return (
    <Modal open={open} onClose={onClose} title="Monthly salary" description="Your income for the month, used for balance and savings.">
      {open && <SalaryForm initialMonth={month} onDone={onClose} />}
    </Modal>
  );
}

function SalaryForm({ initialMonth, onDone }: { initialMonth: MonthKey; onDone: () => void }) {
  const { data, commit } = useFinance();
  const toast = useToast();
  const [month, setMonth] = useState(initialMonth);
  const current = effectiveMonthlyRecord(data.salaries, month);
  const [amount, setAmount] = useState(current ? String(current.amount) : '');
  const [error, setError] = useState<string | null>(null);

  const later = data.salaries.filter((s) => s.month > month).sort((a, b) => a.month.localeCompare(b.month))[0];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = parseAmount(amount);
    if (value === null) {
      setError('Enter your salary as a number (0 or more).');
      return;
    }
    const result = commit((d, ctx) => setSalary(d, month, value, ctx));
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success('Salary saved', `${formatMoney(value)} from ${formatMonth(month)}`);
    onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <p className="mb-1.5 text-[13px] font-medium text-fg-2">Applies from</p>
        <MonthPicker value={month} onChange={setMonth} align="left" label="Salary applies from" />
      </div>
      <Field
        label="Salary amount"
        error={error}
        hint={
          later
            ? `Used for ${formatMonth(month)} until ${formatMonth(later.month)}, which has its own salary. Earlier months are not changed.`
            : `Used for ${formatMonth(month)} and every later month until you change it. Earlier months are not changed.`
        }
      >
        {({ id, describedBy, invalid }) => (
          <MoneyInput id={id} value={amount} onChange={(e) => setAmount(e.target.value)} aria-describedby={describedBy} aria-invalid={invalid} autoFocus />
        )}
      </Field>
      {current && current.month !== month && (
        <p className="text-[13px] text-fg-2">
          Currently {formatMoney(current.amount)}, carried over from {formatMonth(current.month)}.
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button variant="primary" type="submit">
          Save salary
        </Button>
      </div>
    </form>
  );
}
