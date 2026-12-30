import { CalendarCheck, History } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { Field, MoneyInput, SegmentedControl, SelectInput, Switch, TextInput } from '../../components/ui/fields';
import { Modal } from '../../components/ui/Modal';
import { PAYMENT_METHODS } from '../../domain/categories';
import { saveRecurring, validateRecurringInput, type RecurringInput } from '../../domain/operations';
import {
  deriveAnchorDay,
  firstOccurrenceOnOrAfter,
  FREQUENCY_LABELS,
  previewImmediateGeneration,
  projectOccurrences,
} from '../../domain/recurring';
import type { RecurrenceFrequency, RecurringExpense } from '../../domain/types';
import { addYearsClamped, formatDate, isValidISODate, relativeDay, todayISO } from '../../lib/date';
import { formatMoney, parseAmount } from '../../lib/money';
import { useFinance } from '../../state/FinanceProvider';
import { useSortedCategories } from '../../state/hooks';

interface Props {
  open: boolean;
  schedule?: RecurringExpense;
  onClose: () => void;
}

export function RecurringFormModal({ open, schedule, onClose }: Props) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={schedule ? 'Edit recurring expense' : 'Add recurring expense'}
      description="Recorded automatically in your expense history each time it falls due."
      width="38rem"
    >
      {open && <RecurringForm schedule={schedule} onDone={onClose} />}
    </Modal>
  );
}

function RecurringForm({ schedule, onDone }: { schedule?: RecurringExpense; onDone: () => void }) {
  const { data, commit } = useFinance();
  const toast = useToast();
  const categories = useSortedCategories();
  const today = todayISO();

  const [name, setName] = useState(schedule?.name ?? '');
  const [amount, setAmount] = useState(schedule ? String(schedule.amount) : '');
  const [categoryId, setCategoryId] = useState(schedule?.categoryId ?? '');
  const [frequency, setFrequency] = useState<RecurrenceFrequency>(schedule?.frequency ?? 'monthly');
  const [startDate, setStartDate] = useState(schedule?.startDate ?? today);
  const [nextDueDate, setNextDueDate] = useState(schedule?.nextDueDate ?? today);
  const [nextTouched, setNextTouched] = useState(Boolean(schedule));
  const [hasEnd, setHasEnd] = useState(Boolean(schedule?.endDate));
  const [endDate, setEndDate] = useState(schedule?.endDate ?? addYearsClamped(today, 1));
  const [autoMarkPaid, setAutoMarkPaid] = useState(schedule?.autoMarkPaid ?? false);
  const [paymentMethod, setPaymentMethod] = useState(schedule?.paymentMethod ?? '');
  const [note, setNote] = useState(schedule?.note ?? '');
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const parsedAmount = parseAmount(amount);
  const input: RecurringInput = {
    name,
    amount: parsedAmount ?? NaN,
    categoryId,
    frequency,
    startDate,
    nextDueDate,
    endDate: hasEnd ? endDate : undefined,
    autoMarkPaid,
    paymentMethod,
    note,
  };
  const validation = validateRecurringInput(data, input);
  const datesValid = isValidISODate(startDate) && isValidISODate(nextDueDate) && (!hasEnd || isValidISODate(endDate));

  const preview = useMemo(() => {
    if (!datesValid || nextDueDate < startDate) return null;
    const shape = {
      id: schedule?.id,
      frequency,
      nextDueDate,
      endDate: hasEnd ? endDate : undefined,
      anchorDay: deriveAnchorDay(startDate, nextDueDate),
      skippedOccurrences: schedule?.skippedOccurrences,
    };
    const immediate = previewImmediateGeneration(shape, today, data.expenses);
    const firstFromToday = firstOccurrenceOnOrAfter(shape, today);
    const upcoming = projectOccurrences({ ...shape, nextDueDate: firstFromToday }, today, addYearsClamped(today, 3), 3);
    return { immediate, firstFromToday, upcoming };
  }, [datesValid, nextDueDate, startDate, schedule, frequency, hasEnd, endDate, today, data.expenses]);

  const paused = schedule?.status === 'paused';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (validation) return;
    const result = commit((d, ctx) => saveRecurring(d, input, ctx, schedule?.id));
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    toast.success(schedule ? 'Recurring expense updated' : 'Recurring expense added', `${input.name.trim()} · ${formatMoney(input.amount)} ${FREQUENCY_LABELS[frequency].toLowerCase()}`);
    onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
        <Field label="Name">
          {({ id }) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Internet Bill" maxLength={80} autoFocus />}
        </Field>
        <Field label="Amount">
          {({ id }) => <MoneyInput id={id} value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">
          {({ id }) => (
            <SelectInput id={id} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="" disabled>
                Choose a category
              </option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-fg-2">Repeats</p>
          <SegmentedControl
            label="Frequency"
            value={frequency}
            onChange={setFrequency}
            options={(['weekly', 'monthly', 'yearly'] as const).map((f) => ({ value: f, label: FREQUENCY_LABELS[f] }))}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Start date">
          {({ id }) => (
            <TextInput
              id={id}
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (!nextTouched) setNextDueDate(e.target.value);
              }}
            />
          )}
        </Field>
        <Field label="Next due date" hint="The next occurrence that hasn’t been recorded yet.">
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              type="date"
              value={nextDueDate}
              min={startDate}
              aria-describedby={describedBy}
              onChange={(e) => {
                setNextDueDate(e.target.value);
                setNextTouched(true);
              }}
            />
          )}
        </Field>
      </div>

      <div className="space-y-3 rounded-xl border border-line bg-white/[0.035] p-3.5">
        <Switch checked={hasEnd} onChange={setHasEnd} label="Ends on a date" description="Stop generating after this date (e.g. a loan or a fixed contract)." />
        {hasEnd && (
          <Field label="End date">
            {({ id }) => <TextInput id={id} type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />}
          </Field>
        )}
        <div className="border-t border-line pt-3">
          <Switch
            checked={autoMarkPaid}
            onChange={setAutoMarkPaid}
            label="Mark as paid automatically"
            description="For auto-debit and subscriptions. Otherwise each one is recorded as pending until you mark it paid."
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Payment method" optional>
          {({ id }) => (
            <SelectInput id={id} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
              <option value="">Not specified</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
        <Field label="Note" optional>
          {({ id }) => <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />}
        </Field>
      </div>

      {preview && !paused && (
        <div
          className={`rounded-xl border p-3.5 text-[13px] ${
            preview.immediate.count > 0 ? 'border-warning/30 bg-warning/12 text-warning' : 'border-line bg-white/[0.05] text-fg'
          }`}
        >
          {preview.immediate.count > 0 ? (
            <div className="flex gap-2.5">
              <History className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div>
                <p>
                  Saving will record <strong>{preview.immediate.count}</strong> past-due expense{preview.immediate.count === 1 ? '' : 's'} right away
                  {preview.immediate.first && (
                    <>
                      {' '}
                      ({formatDate(preview.immediate.first)}
                      {preview.immediate.last !== preview.immediate.first && <> – {formatDate(preview.immediate.last as string)}</>})
                    </>
                  )}
                  , each in its own month.
                </p>
                {preview.firstFromToday !== nextDueDate && (
                  <button
                    type="button"
                    className="mt-2 font-semibold underline underline-offset-2 hover:no-underline"
                    onClick={() => {
                      setNextDueDate(preview.firstFromToday);
                      setNextTouched(true);
                    }}
                  >
                    Skip past dates — start from {formatDate(preview.firstFromToday)}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex gap-2.5">
              <CalendarCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>
                {preview.upcoming.length > 0 ? (
                  <>
                    Next: <strong>{formatDate(preview.upcoming[0])}</strong> ({relativeDay(preview.upcoming[0], today).toLowerCase()})
                    {preview.upcoming.length > 1 && <>, then {preview.upcoming.slice(1).map((d) => formatDate(d)).join(', ')}</>}.
                  </>
                ) : (
                  'No further occurrences before the end date.'
                )}
              </p>
            </div>
          )}
        </div>
      )}
      {paused && <p className="text-[13px] text-fg-2">This schedule is paused. Nothing is generated until you resume it.</p>}

      {submitted && validation && (
        <p className="rounded-xl bg-negative/12 px-3 py-2.5 text-[13px] font-medium text-negative" role="alert">
          {validation}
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
        <Button variant="primary" type="submit">
          {schedule ? 'Save changes' : 'Add recurring expense'}
        </Button>
      </div>
    </form>
  );
}
