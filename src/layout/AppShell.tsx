import {
  BarChart3,
  LayoutDashboard,
  LogOut,
  Menu,
  HandCoins,
  Plus,
  ReceiptText,
  Repeat,
  Settings,
  ShieldCheck,
  Target,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ErrorBoundary } from '../components/feedback/ErrorBoundary';
import { MonthPicker } from '../components/ui/MonthPicker';
import { Button } from '../components/ui/Button';
import { useAppUI } from '../state/AppUI';
import { useCloud } from '../state/CloudContext';
import { useFinance } from '../state/FinanceProvider';
import { useBudgetReport } from '../state/hooks';
import { routeHref, type Route } from '../state/router';

interface NavItem {
  route: Route;
  label: string;
  icon: LucideIcon;
}

const NAV: NavItem[] = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: 'expenses', label: 'Expenses', icon: ReceiptText },
  { route: 'savings', label: 'Savings', icon: HandCoins },
  { route: 'budgets', label: 'Budgets', icon: Target },
  { route: 'recurring', label: 'Recurring', icon: Repeat },
  { route: 'reports', label: 'Reports', icon: BarChart3 },
  { route: 'settings', label: 'Settings', icon: Settings },
];

/** Pages scoped to the globally selected month. */
const MONTH_SCOPED: Route[] = ['dashboard', 'expenses', 'savings', 'budgets', 'recurring'];

function Brand() {
  return (
    <a href={routeHref('dashboard')} className="flex items-center gap-3">
      <span className="grid size-10 place-items-center rounded-xl border border-teal/35 bg-gradient-to-br from-teal/25 to-teal/5 font-display text-lg font-bold text-teal shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]">
        L
      </span>
      <span>
        <span className="block font-display text-[18px] leading-none font-bold tracking-tight text-fg">Ledger Book</span>
        <span className="mt-1.5 block text-[10.5px] font-medium tracking-[0.2em] text-fg-3 uppercase">Personal finance</span>
      </span>
    </a>
  );
}

function NavLinks({ route, onNavigate }: { route: Route; onNavigate?: () => void }) {
  const { data } = useFinance();
  const { month } = useAppUI();
  const budgetReport = useBudgetReport(month);
  const pendingCount = useMemo(() => data.expenses.filter((e) => e.status === 'pending').length, [data.expenses]);

  const badges: Partial<Record<Route, ReactNode>> = {
    recurring: pendingCount > 0 && (
      <span
        className="num min-w-5 rounded-full bg-teal/15 px-1.5 py-px text-center text-[11px] font-bold text-teal ring-1 ring-teal/25"
        aria-label={`${pendingCount} pending payments`}
      >
        {pendingCount}
      </span>
    ),
    budgets: budgetReport.exceededCount > 0 && (
      <span
        className="num min-w-5 rounded-full bg-negative/15 px-1.5 py-px text-center text-[11px] font-bold text-negative ring-1 ring-negative/25"
        aria-label={`${budgetReport.exceededCount} budgets exceeded`}
      >
        {budgetReport.exceededCount}
      </span>
    ),
  };

  return (
    <nav aria-label="Main" className="space-y-1">
      {NAV.map(({ route: r, label, icon: Icon }) => {
        const active = r === route;
        return (
          <a
            key={r}
            href={routeHref(r)}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={`group relative flex h-11 items-center gap-3 rounded-xl px-3.5 text-[14px] font-medium transition-colors duration-150 ${
              active
                ? 'bg-gradient-to-r from-teal/[0.13] to-teal/[0.02] text-fg ring-1 ring-teal/15'
                : 'text-fg-2 hover:bg-white/[0.04] hover:text-fg'
            }`}
          >
            {active && <span className="absolute inset-y-2.5 -left-4 w-[3px] rounded-r-full bg-teal-deep" aria-hidden />}
            <Icon
              className={`size-[18px] transition-colors ${active ? 'text-teal' : 'text-fg-3 group-hover:text-fg-2'}`}
              strokeWidth={1.75}
            />
            <span className="flex-1">{label}</span>
            {badges[r]}
          </a>
        );
      })}
    </nav>
  );
}

function SidebarFooter() {
  const { user, signOut } = useCloud();
  const label = user.displayName || user.email || 'Signed in';
  return (
    <div className="panel p-3.5">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-teal/15 font-display text-sm font-bold text-teal uppercase ring-1 ring-teal/25">
          {label.slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-fg" title={user.email ?? undefined}>
            {label}
          </p>
          <p className="flex items-center gap-1 text-[11.5px] text-fg-3">
            <ShieldCheck className="size-3 text-teal" aria-hidden /> Synced to your account
          </p>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="grid size-9 shrink-0 place-items-center rounded-lg text-fg-3 transition-colors hover:bg-white/[0.06] hover:text-fg"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function AppShell({ route, children }: { route: Route; children: ReactNode }) {
  const { month, setMonth, openExpenseForm } = useAppUI();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const monthScoped = MONTH_SCOPED.includes(route);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  return (
    <div className="min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] flex-col border-r border-line bg-bg-2/60 px-4 py-7 backdrop-blur-xl lg:flex">
        <div className="px-2">
          <Brand />
        </div>
        <p className="eyebrow mt-10 mb-3 px-3.5">Menu</p>
        <div className="flex-1">
          <NavLinks route={route} />
        </div>
        <SidebarFooter />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-[#04070e]/70 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[288px] max-w-[85vw] flex-col border-r border-line bg-bg-2/95 px-4 py-6 backdrop-blur-xl">
            <div className="flex items-center justify-between px-2">
              <Brand />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="grid size-10 place-items-center rounded-xl text-fg-2 hover:bg-white/[0.06] hover:text-fg"
                aria-label="Close navigation"
              >
                <X className="size-5" />
              </button>
            </div>
            <p className="eyebrow mt-9 mb-3 px-3.5">Menu</p>
            <div className="flex-1">
              <NavLinks route={route} onNavigate={() => setDrawerOpen(false)} />
            </div>
            <SidebarFooter />
          </div>
        </div>
      )}

      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-20 border-b border-line bg-bg/70 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-3 sm:px-6 lg:px-10">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="-ml-1 grid size-11 place-items-center rounded-xl text-fg-2 hover:bg-white/[0.06] hover:text-fg lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="size-5" />
            </button>
            <span className="font-display text-lg font-bold tracking-tight text-fg lg:hidden">Ledger Book</span>
            <div className="flex-1" />
            {monthScoped && (
              <div className="hidden sm:block">
                <MonthPicker value={month} onChange={setMonth} label="Month shown" />
              </div>
            )}
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openExpenseForm()} className="max-sm:hidden">
              Add expense
            </Button>
            <Button variant="primary" size="icon" onClick={() => openExpenseForm()} className="sm:hidden" aria-label="Add expense">
              <Plus className="size-5" />
            </Button>
          </div>
          {monthScoped && (
            <div className="flex justify-center border-t border-line px-4 py-2 sm:hidden">
              <MonthPicker value={month} onChange={setMonth} label="Month shown" align="left" />
            </div>
          )}
        </header>
        <main className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 sm:py-9 lg:px-10">
          {/* Keyed by route: navigating to another page clears a previous error. */}
          <ErrorBoundary key={route}>{children}</ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
