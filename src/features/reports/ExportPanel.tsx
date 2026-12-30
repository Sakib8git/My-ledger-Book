import { Download, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../components/feedback/Toasts';
import { Button } from '../../components/ui/Button';
import { MonthPicker } from '../../components/ui/MonthPicker';
import { buildMonthlyReportCsv, buildTransactionsCsv, monthlyReportFilename, transactionsFilename } from '../../domain/exports';
import { formatMonth, type MonthKey } from '../../lib/date';
import { downloadTextFile } from '../../lib/download';
import { formatMoney } from '../../lib/money';
import { useFinance } from '../../state/FinanceProvider';
import { useMonthSummary } from '../../state/hooks';

const CSV_MIME = 'text/csv;charset=utf-8';

/**
 * Monthly CSV downloads. Defaults to the month being viewed in the comparison, but
 * any month — current or historical — can be chosen independently.
 */
export function ExportPanel({ viewedMonth }: { viewedMonth: MonthKey }) {
  const { data } = useFinance();
  const toast = useToast();
  // A month picked here applies until the viewed month changes, then it follows again.
  const [override, setOverride] = useState<{ viewed: MonthKey; month: MonthKey } | null>(null);
  const month = override && override.viewed === viewedMonth ? override.month : viewedMonth;
  const summary = useMonthSummary(month);

  const download = (kind: 'summary' | 'transactions') => {
    try {
      const filename = kind === 'summary' ? monthlyReportFilename(month) : transactionsFilename(month);
      const csv = kind === 'summary' ? buildMonthlyReportCsv(data, month) : buildTransactionsCsv(data, month);
      downloadTextFile(filename, csv, CSV_MIME);
      toast.success(kind === 'summary' ? 'Monthly report downloaded' : 'Transaction history downloaded', filename);
    } catch (error) {
      toast.error('Could not create the CSV file', error instanceof Error ? error.message : undefined);
    }
  };

  return (
    <section className="card relative overflow-hidden p-5 sm:p-6" aria-labelledby="export-heading">
      <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-teal/40 to-transparent" aria-hidden />
      <div className="flex flex-col gap-5 xl:flex-row xl:items-center">
        <div className="flex items-start gap-3.5 xl:flex-1">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal/10 text-teal ring-1 ring-teal/20">
            <FileSpreadsheet className="size-5" aria-hidden />
          </span>
          <div>
            <h2 id="export-heading" className="font-display text-[19px] font-semibold tracking-tight text-fg">
              Download CSV
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-fg-3">
              Export any month from your saved data. Opens in Excel and Google Sheets, with Bangla text intact.
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <MonthPicker value={month} onChange={(m) => setOverride({ viewed: viewedMonth, month: m })} label="Month to export" align="left" />
          <Button variant="primary" icon={<Download className="size-4" />} onClick={() => download('summary')}>
            Monthly summary CSV
          </Button>
          <Button
            icon={<Download className="size-4" />}
            onClick={() => download('transactions')}
            disabled={summary.transactionCount === 0}
            title={summary.transactionCount === 0 ? 'No expense transactions in this month' : undefined}
          >
            Transaction history CSV
          </Button>
        </div>
      </div>
      <p className="mt-5 border-t border-line pt-3.5 text-[12.5px] text-fg-3">
        <span className="font-medium text-fg-2">{formatMonth(month)}</span>
        {' · '}
        {summary.transactionCount} expense transaction{summary.transactionCount === 1 ? '' : 's'}
        {' · '}
        <span className="num">{formatMoney(summary.totalSpent)}</span> spent
        {' · '}salary <span className="num">{formatMoney(summary.salary)}</span>
        {summary.transactionCount === 0 && ' — the summary can still be exported; there are no transactions to list.'}
      </p>
    </section>
  );
}
