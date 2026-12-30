import { CheckCircle2, CloudUpload, Download, KeyRound, Landmark, LogOut, MonitorSmartphone, Plus, Tag, Trash2, Upload, X } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useConfirm } from '../../components/feedback/ConfirmDialog';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { EmptyState, PageHeader } from '../../components/ui/display';
import { TextInput } from '../../components/ui/fields';
import { normalizeData, SchemaError } from '../../data/schema';
import { addCategory, categoryUsage, deleteCategory, deleteSalaryRecord, deleteSavingsGoalRecord } from '../../domain/operations';
import type { MonthlyAmount } from '../../domain/types';
import { formatMonth, todayISO } from '../../lib/date';
import { downloadTextFile } from '../../lib/download';
import { formatMoney } from '../../lib/money';
import { useAppUI } from '../../state/AppUI';
import { useFinance } from '../../state/FinanceProvider';
import { useCloud } from '../../state/CloudContext';
import {
  deleteLocalLedger,
  downloadLocalBackup,
  getImportStatus,
  importedByAnotherAccount,
  importLocalLedger,
  readLocalLedger,
} from '../migration/localData';

export function SettingsPage() {
  const { data, commit } = useFinance();
  const { openSalaryForm, month } = useAppUI();
  const confirm = useConfirm();
  const toast = useToast();

  const removeMonthly = async (record: MonthlyAmount, kind: 'salary' | 'goal') => {
    const label = kind === 'salary' ? 'salary' : 'savings goal';
    const { confirmed } = await confirm({
      title: `Remove this ${label} entry?`,
      message: (
        <p>
          The {formatMoney(record.amount)} {label} set from {formatMonth(record.month)} will be removed. Months that used it fall back to the previous{' '}
          {label} entry (or zero), and all calculations update.
        </p>
      ),
      confirmLabel: 'Remove entry',
    });
    if (!confirmed) return;
    const result = commit((d) => (kind === 'salary' ? deleteSalaryRecord(d, record.id) : deleteSavingsGoalRecord(d, record.id)));
    if (result.ok) toast.success(`${kind === 'salary' ? 'Salary' : 'Goal'} entry removed`);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Salary history, categories and your data." />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Salary history"
          subtitle="Each entry applies from its month until the next one"
          action={
            <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => openSalaryForm(month)}>
              Set salary
            </Button>
          }
        >
          <MonthlyList records={data.salaries} emptyTitle="No salary set yet" emptyText="Set your monthly salary to calculate balance and savings." onRemove={(r) => removeMonthly(r, 'salary')} />
        </Card>
        <Card title="Savings goal history" subtitle="Change the goal from the Savings page">
          <MonthlyList records={data.savingsGoals} emptyTitle="No savings goal yet" emptyText="Set a monthly goal on the Savings page." onRemove={(r) => removeMonthly(r, 'goal')} />
        </Card>
      </div>

      <AccountCard />
      <CategoriesCard />
      <DataCard />
      <BrowserDataCard />
    </div>
  );
}

function MonthlyList({
  records,
  emptyTitle,
  emptyText,
  onRemove,
}: {
  records: MonthlyAmount[];
  emptyTitle: string;
  emptyText: string;
  onRemove: (record: MonthlyAmount) => void;
}) {
  const sorted = [...records].sort((a, b) => b.month.localeCompare(a.month));
  if (sorted.length === 0) return <EmptyState compact icon={<Landmark className="size-5" />} title={emptyTitle} description={emptyText} />;
  return (
    <ul className="-my-1 divide-y divide-line">
      {sorted.map((r, i) => (
        <li key={r.id} className="flex items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-medium text-fg">From {formatMonth(r.month)}</p>
            <p className="text-[12.5px] text-fg-2">
              {i === 0 ? 'Current — applies to all later months' : `Until ${formatMonth(sorted[i - 1].month)}`}
            </p>
          </div>
          <p className="num text-[15px] font-semibold text-fg">{formatMoney(r.amount)}</p>
          <Button variant="subtle-danger" size="icon-sm" onClick={() => onRemove(r)} aria-label={`Remove entry from ${formatMonth(r.month)}`} title="Remove">
            <Trash2 className="size-4" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function CategoriesCard() {
  const { data, commit } = useFinance();
  const confirm = useConfirm();
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const custom = data.categories.filter((c) => !c.isDefault);
  const builtIn = data.categories.filter((c) => c.isDefault);

  const add = (event: FormEvent) => {
    event.preventDefault();
    const result = commit((d) => addCategory(d, name));
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success('Category added', name.trim());
    setName('');
    setError(null);
  };

  const remove = async (id: string, categoryName: string) => {
    const usage = categoryUsage(data, id);
    if (usage.expenses || usage.budgets || usage.recurring) {
      toast.error(
        `“${categoryName}” is in use`,
        `${usage.expenses} expense(s), ${usage.budgets} budget(s) and ${usage.recurring} recurring expense(s) use it. Re-categorise them first.`,
      );
      return;
    }
    const { confirmed } = await confirm({ title: `Delete “${categoryName}”?`, message: <p>This category isn’t used anywhere, so nothing else changes.</p>, confirmLabel: 'Delete category' });
    if (!confirmed) return;
    const result = commit((d) => deleteCategory(d, id));
    if (result.ok) toast.success('Category deleted');
    else toast.error('Could not delete', result.error);
  };

  return (
    <Card title="Categories" subtitle="Built-in categories plus any of your own">
      <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row" noValidate>
        <div className="flex-1">
          <TextInput
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            placeholder="New category name, e.g. Pets"
            aria-label="New category name"
            aria-invalid={Boolean(error)}
            maxLength={40}
          />
          {error && (
            <p className="mt-1.5 text-xs font-medium text-negative" role="alert">
              {error}
            </p>
          )}
        </div>
        <Button type="submit" variant="primary" icon={<Plus className="size-4" />}>
          Add category
        </Button>
      </form>

      {custom.length > 0 && (
        <div className="mt-5">
          <p className="eyebrow mb-2">Your categories</p>
          <ul className="flex flex-wrap gap-2">
            {custom.map((c) => (
              <li key={c.id} className="flex items-center gap-2 rounded-xl border border-line bg-white/[0.035] py-1.5 pr-1.5 pl-2">
                <CategoryIcon category={c} size="sm" />
                <span className="text-[13px] font-medium text-fg">{c.name}</span>
                <button type="button" onClick={() => remove(c.id, c.name)} className="rounded-lg p-1 text-fg-3 hover:bg-negative/12 hover:text-negative" aria-label={`Delete ${c.name}`}>
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5">
        <p className="eyebrow mb-2">Built-in</p>
        <ul className="flex flex-wrap gap-2">
          {builtIn.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-xl border border-line bg-white/[0.025] py-1.5 pr-3 pl-2 text-[13px] text-fg-2">
              <CategoryIcon category={c} size="sm" />
              {c.name}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function DataCard() {
  const { data, replaceAll, resetAll } = useFinance();
  const confirm = useConfirm();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const exportBackup = () => {
    downloadTextFile(`ledger-book-backup-${todayISO()}.json`, JSON.stringify(data, null, 2), 'application/json');
    toast.success('Backup downloaded');
  };

  const importBackup = async (file: File) => {
    let imported;
    try {
      imported = normalizeData(JSON.parse(await file.text()));
    } catch (error) {
      toast.error('Could not import', error instanceof SchemaError ? error.message : 'The file is not a valid Ledger Book backup.');
      return;
    }
    const { confirmed } = await confirm({
      title: 'Replace all data with this backup?',
      message: (
        <p>
          The backup has {imported.expenses.length} expenses, {imported.savingsTransactions.length} savings entries, {imported.budgets.length} budgets and{' '}
          {imported.recurring.length} recurring expenses. Everything currently in your account will be replaced. Export a backup first if you might need it.
        </p>
      ),
      confirmLabel: 'Replace data',
    });
    if (!confirmed) return;
    replaceAll(imported);
    toast.success('Backup restored');
  };

  const reset = async () => {
    const { confirmed } = await confirm({
      title: 'Delete all data?',
      message: (
        <p>
          Every expense, salary, savings entry, budget and recurring expense will be permanently deleted from your account. This can’t be undone — export a backup
          first if you want to keep anything.
        </p>
      ),
      confirmLabel: 'Delete everything',
    });
    if (!confirmed) return;
    await resetAll();
    toast.success('All data deleted', 'You are starting with a fresh ledger.');
  };

  return (
    <Card title="Your data" subtitle="Stored securely in your Ledger Book account">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-white/[0.035] p-4">
          <p className="text-[14px] font-medium text-fg">Export backup</p>
          <p className="mt-1 text-[12.5px] text-fg-2">Download everything as a JSON file.</p>
          <Button className="mt-3" size="sm" icon={<Download className="size-3.5" />} onClick={exportBackup}>
            Download backup
          </Button>
        </div>
        <div className="rounded-xl border border-line bg-white/[0.035] p-4">
          <p className="text-[14px] font-medium text-fg">Restore backup</p>
          <p className="mt-1 text-[12.5px] text-fg-2">Replace current data with a backup file.</p>
          <Button className="mt-3" size="sm" icon={<Upload className="size-3.5" />} onClick={() => fileRef.current?.click()}>
            Choose file
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importBackup(file);
            }}
          />
        </div>
        <div className="rounded-xl border border-negative/30 bg-negative/12 p-4">
          <p className="text-[14px] font-medium text-negative">Delete all data</p>
          <p className="mt-1 text-[12.5px] text-fg-2">Start over with an empty ledger.</p>
          <Button className="mt-3" size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={reset}>
            Delete everything
          </Button>
        </div>
      </div>
      <p className="mt-4 flex items-center gap-2 text-[12px] text-fg-3">
        <Tag className="size-3.5" aria-hidden /> {data.expenses.length} expenses · {data.savingsTransactions.length} savings entries · {data.budgets.length} budgets ·{' '}
        {data.recurring.length} recurring
      </p>
    </Card>
  );
}

function AccountCard() {
  const { user, signOut, sendPasswordReset } = useCloud();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const providers = user.providerData.map((p) => p.providerId);
  const hasPassword = providers.includes('password');
  const method = hasPassword && providers.includes('google.com') ? 'Google or email and password' : hasPassword ? 'email and password' : providers.includes('google.com') ? 'Google' : 'Firebase Authentication';

  const reset = async () => {
    if (!user.email) return;
    setSending(true);
    try {
      await sendPasswordReset(user.email);
      toast.success('Password reset email sent', `Check ${user.email} for a link to choose a new password.`);
    } catch {
      toast.error('Could not send the email', 'Please try again in a few minutes.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Card title="Account" subtitle={`Signed in with ${method}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-teal/15 font-display text-base font-bold text-teal uppercase ring-1 ring-teal/25">
            {(user.displayName || user.email || '?').slice(0, 1)}
          </span>
          <div className="min-w-0">
            {user.displayName && <p className="truncate text-[15px] font-medium text-fg">{user.displayName}</p>}
            <p className="truncate text-[13.5px] text-fg-2">{user.email}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Google-only accounts have no password to reset. */}
          {hasPassword && (
            <Button size="sm" icon={<KeyRound className="size-3.5" />} onClick={reset} disabled={sending || !user.email}>
              {sending ? 'Sending…' : 'Reset password'}
            </Button>
          )}
          <Button size="sm" variant="ghost" icon={<LogOut className="size-3.5" />} onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** Data saved in this browser before accounts existed: import, back up, or remove once verified. */
function BrowserDataCard() {
  const { user, repository } = useCloud();
  const { reload } = useFinance();
  const confirm = useConfirm();
  const toast = useToast();
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  // Re-read after each action.
  const local = useMemo(() => readLocalLedger(), [version]);
  const status = useMemo(() => getImportStatus(user.uid), [user.uid, version]);
  const verified = status?.state === 'verified';

  if (!local || importedByAnotherAccount(user.uid)) return null;

  const runImport = async () => {
    setBusy(true);
    try {
      await importLocalLedger(user.uid, local, repository);
      await reload();
      toast.success('Browser data imported and verified');
    } catch (error) {
      toast.error('Import not completed', error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
      setVersion((v) => v + 1);
    }
  };

  const remove = async () => {
    const { confirmed } = await confirm({
      title: 'Remove the copy saved in this browser?',
      message: (
        <p>
          Its {local.records} records were imported into your account and verified on {new Date((status as { at: string }).at).toLocaleDateString()}. Removing
          the browser copy and its backup can’t be undone — your account keeps everything.
        </p>
      ),
      confirmLabel: 'Remove browser copy',
    });
    if (!confirmed) return;
    deleteLocalLedger();
    toast.success('Browser copy removed', 'Your data remains in your account.');
    setVersion((v) => v + 1);
  };

  return (
    <Card title="Data saved in this browser" subtitle="From before you signed in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/[0.045] text-teal ring-1 ring-line">
            <MonitorSmartphone className="size-[18px]" aria-hidden />
          </span>
          <div>
            <p className="text-[14px] font-medium text-fg">{local.records} records in this browser</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-fg-3">
              {verified ? (
                <>
                  <CheckCircle2 className="size-3.5 text-positive" aria-hidden /> Imported into your account and verified
                </>
              ) : (
                'Not yet imported into your account'
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!verified && (
            <Button size="sm" variant="primary" icon={<CloudUpload className="size-3.5" />} onClick={runImport} disabled={busy}>
              {busy ? 'Importing…' : 'Import into account'}
            </Button>
          )}
          <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => downloadLocalBackup(local)}>
            Download copy
          </Button>
          {verified && (
            <Button size="sm" variant="subtle-danger" icon={<Trash2 className="size-3.5" />} onClick={remove}>
              Remove browser copy
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
