import { CloudUpload, Download, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { useCloud } from '../../state/CloudContext';
import { useFinance } from '../../state/FinanceProvider';
import {
  downloadLocalBackup,
  getImportStatus,
  importedByAnotherAccount,
  ImportVerificationError,
  importLocalLedger,
  readLocalLedger,
  setImportStatus,
} from './localData';

/** Offers, once, to move data saved in this browser into the signed-in account. */
export function LocalImportBanner() {
  const { user, repository } = useCloud();
  const { reload } = useFinance();
  const toast = useToast();
  const local = useMemo(() => readLocalLedger(), []);
  const [status, setStatus] = useState(() => getImportStatus(user.uid));
  const [busy, setBusy] = useState(false);

  if (!local || status || importedByAnotherAccount(user.uid)) return null;

  const runImport = async () => {
    setBusy(true);
    try {
      const result = await importLocalLedger(user.uid, local, repository);
      setStatus(result);
      await reload();
      const added = result.state === 'verified' ? Object.values(result.added).reduce((a, b) => a + b, 0) : 0;
      toast.success('Browser data imported and verified', `${added} new record${added === 1 ? '' : 's'} added to your account. The local copy is kept until you remove it in Settings.`);
    } catch (error) {
      toast.error(
        'Import not completed',
        error instanceof ImportVerificationError || error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const dismiss = () => {
    const next = { state: 'dismissed' as const, at: new Date().toISOString() };
    setImportStatus(user.uid, next);
    setStatus(next);
  };

  return (
    <section className="card relative mb-6 overflow-hidden border-teal/25 p-5 sm:p-6" aria-labelledby="import-heading">
      <div className="pointer-events-none absolute -top-16 -left-10 size-56 rounded-full bg-teal/10 blur-3xl" aria-hidden />
      <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal/10 text-teal ring-1 ring-teal/20">
          <CloudUpload className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="import-heading" className="font-display text-[18px] font-semibold tracking-tight text-fg">
            Move your existing data into your account
          </h2>
          <p className="mt-1 text-[13.5px] leading-relaxed text-fg-2">
            This browser holds <strong className="text-fg">{local.records}</strong> records saved before sign-in. Import them so they’re stored securely
            and available on every device. A backup is kept, nothing is duplicated, and the local copy isn’t removed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={<CloudUpload className="size-4" />} onClick={runImport} disabled={busy}>
            {busy ? 'Importing…' : 'Import into my account'}
          </Button>
          <Button icon={<Download className="size-4" />} onClick={() => downloadLocalBackup(local)} disabled={busy}>
            Backup
          </Button>
          <Button variant="ghost" size="icon" onClick={dismiss} disabled={busy} aria-label="Not now" title="Not now — you can import later in Settings">
            <X className="size-4" />
          </Button>
        </div>
      </div>
    </section>
  );
}
