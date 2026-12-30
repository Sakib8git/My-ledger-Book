import type { User } from 'firebase/auth';
import { useMemo } from 'react';
import { ConfirmProvider } from './components/feedback/ConfirmDialog';
import { ToastProvider } from './components/feedback/Toasts';
import { ApiRepository } from './data/apiRepository';
import { AuthScreen } from './features/auth/AuthScreen';
import { SetupRequired } from './features/auth/SetupRequired';
import { BudgetsPage } from './features/budgets/BudgetsPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { ExpensesPage } from './features/expenses/ExpensesPage';
import { LocalImportBanner } from './features/migration/LocalImportBanner';
import { RecurringPage } from './features/recurring/RecurringPage';
import { ReportsPage } from './features/reports/ReportsPage';
import { SavingsPage } from './features/savings/SavingsPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { AppShell } from './layout/AppShell';
import { missingFirebaseConfig } from './lib/firebase';
import { AppUIProvider } from './state/AppUI';
import { AuthProvider, useAuth } from './state/AuthProvider';
import { CloudProvider } from './state/CloudContext';
import { FinanceProvider } from './state/FinanceProvider';
import { useHashRoute, type Route } from './state/router';

const PAGES: Record<Route, () => React.JSX.Element> = {
  dashboard: DashboardPage,
  expenses: ExpensesPage,
  savings: SavingsPage,
  budgets: BudgetsPage,
  recurring: RecurringPage,
  reports: ReportsPage,
  settings: SettingsPage,
};

export function App() {
  const missing = missingFirebaseConfig();
  if (missing.length > 0) return <SetupRequired missing={missing} />;
  return (
    <ToastProvider>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
    </ToastProvider>
  );
}

/** Every page is behind sign-in. */
function AuthGate() {
  const { state } = useAuth();
  if (state.status === 'loading') {
    return (
      <div className="grid min-h-dvh place-items-center">
        <p className="font-display text-lg font-semibold text-fg-2">Opening your ledger…</p>
      </div>
    );
  }
  if (state.status === 'signedOut') return <AuthScreen />;
  // Keyed by uid: switching accounts discards every bit of the previous user's state.
  return <SignedInApp key={state.user.uid} user={state.user} />;
}

function SignedInApp({ user }: { user: User }) {
  const { getIdToken, signOut, sendPasswordReset } = useAuth();
  const repository = useMemo(() => new ApiRepository(getIdToken), [getIdToken]);
  const route = useHashRoute();
  const Page = PAGES[route];

  return (
    <CloudProvider value={{ user, repository, signOut, sendPasswordReset }}>
      <FinanceProvider
        repository={repository}
        errorAction={
          <button type="button" onClick={() => void signOut()} className="mt-4 block w-full text-sm font-medium text-fg-2 hover:text-fg">
            Sign out
          </button>
        }
      >
        <ConfirmProvider>
          <AppUIProvider>
            <AppShell route={route}>
              <LocalImportBanner />
              <Page />
            </AppShell>
          </AppUIProvider>
        </ConfirmProvider>
      </FinanceProvider>
    </CloudProvider>
  );
}
