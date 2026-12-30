import { Plus, ReceiptText, Search, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { EmptyState, PageHeader } from '../../components/ui/display';
import { SelectInput, TextInput } from '../../components/ui/fields';
import { expensesForMonth } from '../../domain/monthly';
import { formatDate, formatMonth, weekdayOf } from '../../lib/date';
import { formatMoney, sumMoney } from '../../lib/money';
import { useAppUI } from '../../state/AppUI';
import { useFinance } from '../../state/FinanceProvider';
import { useCategoryMap, useSortedCategories } from '../../state/hooks';
import { ExpenseRow } from './ExpenseRow';

type SourceFilter = 'all' | 'manual' | 'recurring';
type StatusFilter = 'all' | 'paid' | 'pending';

export function ExpensesPage() {
  const { data } = useFinance();
  const { month, openExpenseForm } = useAppUI();
  const categoryMap = useCategoryMap();
  const categories = useSortedCategories();

  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [source, setSource] = useState<SourceFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');

  const monthExpenses = useMemo(() => expensesForMonth(data.expenses, month), [data.expenses, month]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return monthExpenses
      .filter((e) => categoryId === 'all' || e.categoryId === categoryId)
      .filter((e) => source === 'all' || e.source === source)
      .filter((e) => status === 'all' || e.status === status)
      .filter((e) => {
        if (!q) return true;
        const category = categoryMap.get(e.categoryId)?.name ?? '';
        return [e.description, e.note, e.paymentMethod, category, String(e.amount)].some((v) => v?.toLowerCase().includes(q));
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [monthExpenses, query, categoryId, source, status, categoryMap]);

  const groups = useMemo(() => {
    const byDate = new Map<string, typeof filtered>();
    for (const e of filtered) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
    return [...byDate.entries()];
  }, [filtered]);

  const filtersActive = query !== '' || categoryId !== 'all' || source !== 'all' || status !== 'all';
  const clearFilters = () => {
    setQuery('');
    setCategoryId('all');
    setSource('all');
    setStatus('all');
  };

  const total = sumMoney(filtered.map((e) => e.amount));
  const recurringCount = filtered.filter((e) => e.source === 'recurring').length;

  return (
    <div>
      <PageHeader
        title="Expenses"
        description={`Expense history for ${formatMonth(month)}.`}
        actions={
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openExpenseForm()}>
            Add expense
          </Button>
        }
      />

      {/* Filters: one row above the list they scope */}
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
          <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search description, note, amount…" className="pl-10" aria-label="Search expenses" />
        </div>
        <SelectInput value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Filter by category">
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectInput>
        <SelectInput value={source} onChange={(e) => setSource(e.target.value as SourceFilter)} aria-label="Filter by type">
          <option value="all">Manual & recurring</option>
          <option value="manual">Manual only</option>
          <option value="recurring">Recurring only</option>
        </SelectInput>
        <SelectInput value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="Filter by payment status">
          <option value="all">Paid & pending</option>
          <option value="paid">Paid</option>
          <option value="pending">Pending</option>
        </SelectInput>
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5 sm:px-6">
          <p className="text-[13px] text-fg-2">
            <span className="font-semibold text-fg">{filtered.length}</span> transaction{filtered.length === 1 ? '' : 's'}
            {recurringCount > 0 && <> · {recurringCount} recurring</>}
            {filtersActive && monthExpenses.length !== filtered.length && <> (of {monthExpenses.length})</>}
          </p>
          <p className="num text-[14px] font-semibold text-fg">{formatMoney(total)}</p>
        </div>

        {monthExpenses.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="size-5" />}
            title={`No expenses in ${formatMonth(month)}`}
            description="Record what you spend to see where your money goes. Recurring bills are added automatically when due."
            action={
              <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openExpenseForm()}>
                Add your first expense
              </Button>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<SearchX className="size-5" />}
            title="No expenses match these filters"
            description="Try a different search or clear the filters."
            action={<Button onClick={clearFilters}>Clear filters</Button>}
          />
        ) : (
          <div>
            {groups.map(([date, items]) => (
              <section key={date} aria-label={formatDate(date)}>
                <div className="flex items-center justify-between bg-white/[0.025] px-5 py-2 text-[12px] font-medium text-fg-2 sm:px-6">
                  <span>
                    {weekdayOf(date)}, {formatDate(date)}
                  </span>
                  <span className="num">{formatMoney(sumMoney(items.map((e) => e.amount)))}</span>
                </div>
                <div className="divide-y divide-line px-5 sm:px-6">
                  {items.map((e) => (
                    <ExpenseRow
                      key={e.id}
                      expense={e}
                      category={categoryMap.get(e.categoryId)}
                      onEdit={openExpenseForm}
                      showDate={false}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
