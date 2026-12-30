import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, Minus, OctagonAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { BudgetStatus } from '../../domain/budgets';
import type { Change } from '../../domain/reports';
import { formatMoney, formatPercent } from '../../lib/money';

/* ───────────────────────────── Badge ───────────────────────────── */

type Tone = 'neutral' | 'subtle' | 'accent' | 'success' | 'warning' | 'danger';

const BADGE_TONES: Record<Tone, string> = {
  neutral: 'bg-white/[0.06] text-fg-2 ring-line',
  subtle: 'bg-white/[0.05] text-fg ring-line-strong',
  accent: 'bg-teal/10 text-teal ring-teal/25',
  success: 'bg-positive/12 text-positive ring-positive/25',
  warning: 'bg-warning/12 text-warning ring-warning/25',
  danger: 'bg-negative/12 text-negative ring-negative/25',
};

export function Badge({ tone = 'neutral', icon, children }: { tone?: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ring-1 ring-inset ${BADGE_TONES[tone]}`}
    >
      {icon}
      {children}
    </span>
  );
}

/* ─────────────────────────── Progress bar ─────────────────────────── */

export type BarTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const BAR_FILL: Record<BarTone, string> = {
  neutral: 'bg-gradient-to-r from-[#6f8a80] to-[#a3bab0]',
  accent: 'bg-gradient-to-r from-teal-deep to-teal',
  success: 'bg-positive',
  warning: 'bg-warning',
  danger: 'bg-negative',
};

interface ProgressBarProps {
  /** Percentage; values above 100 render a full bar. */
  value: number;
  tone?: BarTone;
  size?: 'sm' | 'md' | 'lg';
  label: string;
}

export function ProgressBar({ value, tone = 'neutral', size = 'md', label }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const height = size === 'sm' ? 'h-1.5' : size === 'lg' ? 'h-2.5' : 'h-2';
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-valuetext={`${Math.round(value)}%`}
      className={`w-full overflow-hidden rounded-full bg-white/[0.07] ${height}`}
    >
      <div className={`h-full rounded-full transition-[width] duration-500 ${BAR_FILL[tone]}`} style={{ width: `${clamped}%` }} />
    </div>
  );
}

/** Budgets: silver while on track, amber near the limit, red when over. */
export function budgetTone(status: BudgetStatus): BarTone {
  if (status === 'exceeded') return 'danger';
  if (status === 'warning' || status === 'reached') return 'warning';
  return 'neutral';
}

/** Status is always icon + words, never colour alone. */
export function BudgetStatusBadge({ status }: { status: BudgetStatus }) {
  switch (status) {
    case 'exceeded':
      return (
        <Badge tone="danger" icon={<OctagonAlert className="size-3" aria-hidden />}>
          Over budget
        </Badge>
      );
    case 'reached':
      return (
        <Badge tone="warning" icon={<AlertTriangle className="size-3" aria-hidden />}>
          Limit reached
        </Badge>
      );
    case 'warning':
      return (
        <Badge tone="warning" icon={<AlertTriangle className="size-3" aria-hidden />}>
          Near limit
        </Badge>
      );
    default:
      return (
        <Badge tone="success" icon={<CheckCircle2 className="size-3" aria-hidden />}>
          On track
        </Badge>
      );
  }
}

/* ────────────────────────── Change indicator ────────────────────────── */

interface DeltaProps {
  change: Change;
  /** Whether an increase is good news (savings, salary) or bad news (spending). */
  increaseIs: 'good' | 'bad' | 'neutral';
  format?: 'money' | 'count';
  showDifference?: boolean;
  size?: 'sm' | 'md';
}

export function Delta({ change, increaseIs, format = 'money', showDifference = true, size = 'sm' }: DeltaProps) {
  const { direction, difference, percent } = change;
  const good =
    direction === 'flat' || increaseIs === 'neutral'
      ? null
      : (direction === 'up') === (increaseIs === 'good');
  const color = good === null ? 'text-fg-2' : good ? 'text-positive' : 'text-negative';
  const Icon = direction === 'up' ? ArrowUpRight : direction === 'down' ? ArrowDownRight : Minus;
  const diffText =
    format === 'money'
      ? formatMoney(difference, { sign: true })
      : `${difference > 0 ? '+' : ''}${difference}`;
  const percentText = percent === null ? 'New' : formatPercent(percent, { sign: true });
  const text = size === 'sm' ? 'text-xs' : 'text-sm';

  if (direction === 'flat') {
    return (
      <span className={`inline-flex items-center gap-1 font-medium ${text} ${color}`}>
        <Minus className="size-3.5" aria-hidden /> No change
      </span>
    );
  }
  return (
    <span className={`num inline-flex items-center gap-1 font-semibold ${text} ${color}`}>
      <Icon className="size-3.5 shrink-0" aria-label={direction === 'up' ? 'Increase' : 'Decrease'} />
      {showDifference && <span>{diffText}</span>}
      <span className={showDifference ? 'font-medium opacity-80' : ''}>
        {showDifference ? `(${percentText})` : percentText}
      </span>
    </span>
  );
}

/* ──────────────────────────── Empty state ──────────────────────────── */

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}

export function EmptyState({ icon, title, description, action, compact }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center text-center ${compact ? 'py-6' : 'py-12'}`}>
      <div className="grid size-12 place-items-center rounded-2xl bg-teal/10 text-teal ring-1 ring-teal/20">{icon}</div>
      <h3 className="mt-4 font-display text-[17px] font-semibold text-fg">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-fg-2">{description}</p>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/* ───────────────────────────── Stat tile ───────────────────────────── */

interface StatTileProps {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  caption?: ReactNode;
  tone?: 'default' | 'danger' | 'success';
  action?: ReactNode;
  children?: ReactNode;
}

export function StatTile({ label, value, icon, caption, tone = 'default', action, children }: StatTileProps) {
  const valueColor = tone === 'danger' ? 'text-negative' : tone === 'success' ? 'text-positive' : 'text-fg';
  return (
    <div className="card flex min-w-0 flex-col p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && (
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-teal/10 text-teal ring-1 ring-teal/15">{icon}</span>
          )}
          <span className="truncate text-[13px] font-medium text-fg-2">{label}</span>
        </div>
        {action}
      </div>
      <div className={`figure mt-4 text-[28px] leading-none sm:text-[30px] ${valueColor}`}>{value}</div>
      {caption && <div className="mt-2 text-[13px] leading-snug text-fg-3">{caption}</div>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

/* ──────────────────────────── Page header ──────────────────────────── */

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-[30px] leading-tight font-bold tracking-tight text-fg sm:text-[34px]">{title}</h1>
        {description && <p className="mt-1.5 text-[15px] text-fg-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
