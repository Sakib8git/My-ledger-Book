import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useToast } from '../components/feedback/Toasts';
import { LocalStorageRepository } from '../data/localStorageRepository';
import type { FinanceRepository } from '../data/repository';
import { createEmptyData, normalizeData } from '../data/schema';
import { DomainError } from '../domain/errors';
import type { OpContext } from '../domain/operations';
import { processRecurring } from '../domain/recurring';
import type { Expense, FinanceData } from '../domain/types';
import { todayISO, type ISODate } from '../lib/date';
import { formatMoney, sumMoney } from '../lib/money';

export type CommitResult = { ok: true } | { ok: false; error: string };
export type Change = (data: FinanceData, ctx: OpContext) => FinanceData;

interface FinanceContextValue {
  data: FinanceData;
  today: ISODate;
  /** Applies a domain operation, runs recurring processing, and persists. */
  commit: (change: Change) => CommitResult;
  /** Replaces everything (backup import). */
  replaceAll: (data: FinanceData) => void;
  resetAll: () => Promise<void>;
  /** Re-reads the stored data (e.g. after importing into the account). */
  reload: () => Promise<void>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: FinanceData };

const makeContext = (): OpContext => ({ now: new Date().toISOString(), today: todayISO() });

export function FinanceProvider({
  children,
  repository,
  errorAction,
}: {
  children: ReactNode;
  repository?: FinanceRepository;
  /** Rendered under the error message, e.g. a sign-out button. */
  errorAction?: ReactNode;
}) {
  const repo = useMemo(() => repository ?? new LocalStorageRepository(), [repository]);
  const toast = useToast();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [today, setToday] = useState<ISODate>(() => todayISO());
  const dataRef = useRef<FinanceData | null>(null);

  const announceGenerated = useCallback(
    (created: Expense[]) => {
      if (created.length === 0) return;
      const names = [...new Set(created.map((e) => e.description))].slice(0, 3).join(', ');
      toast.info(
        created.length === 1
          ? 'Recurring expense added'
          : `${created.length} recurring expenses added`,
        `${names} · ${formatMoney(sumMoney(created.map((e) => e.amount)))} now in your expense history.`,
      );
    },
    [toast],
  );

  const persist = useCallback(
    (next: FinanceData) => {
      dataRef.current = next;
      setState({ status: 'ready', data: next });
      repo.save(next).catch((error: unknown) => {
        toast.error('Not saved', error instanceof Error ? error.message : String(error));
      });
    },
    [repo, toast],
  );

  /** Loads from storage and generates any recurring expenses that fell due. */
  const loadFromStorage = useCallback(
    async (isInitial: boolean) => {
      try {
        const raw = await repo.load();
        const loaded = raw === null ? createEmptyData() : normalizeData(raw);
        const result = processRecurring(loaded, todayISO());
        dataRef.current = result.data;
        setState({ status: 'ready', data: result.data });
        if (raw === null || result.data !== loaded) await repo.save(result.data);
        announceGenerated(result.created);
      } catch (error) {
        if (isInitial) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : 'Could not load your data.',
          });
        } else {
          toast.error('Could not sync changes from another tab');
        }
      }
    },
    [repo, announceGenerated, toast],
  );

  const loadStarted = useRef(false);
  useEffect(() => {
    if (loadStarted.current) return; // StrictMode mounts effects twice in development
    loadStarted.current = true;
    void loadFromStorage(true);
  }, [loadFromStorage]);

  // Another tab (or, later, another device) changed the data: reload it.
  useEffect(() => repo.subscribe?.(() => void loadFromStorage(false)), [repo, loadFromStorage]);

  const commit = useCallback(
    (change: Change): CommitResult => {
      const current = dataRef.current;
      if (!current) return { ok: false, error: 'Your data is still loading.' };
      const ctx = makeContext();
      let next: FinanceData;
      try {
        next = change(current, ctx);
      } catch (error) {
        if (error instanceof DomainError) return { ok: false, error: error.message };
        throw error;
      }
      const result = processRecurring(next, ctx.today, ctx.now);
      if (result.data !== current) persist(result.data);
      announceGenerated(result.created);
      return { ok: true };
    },
    [persist, announceGenerated],
  );

  // A local app may stay open past midnight: re-check recurring schedules when the
  // date changes or the window regains focus.
  const todayRef = useRef(today);
  useEffect(() => {
    const check = () => {
      const now = todayISO();
      if (now === todayRef.current) return;
      todayRef.current = now;
      setToday(now);
      commit((d) => d);
    };
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    const timer = window.setInterval(check, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
      window.clearInterval(timer);
    };
  }, [commit]);

  const replaceAll = useCallback(
    (data: FinanceData) => {
      const result = processRecurring(data, todayISO());
      persist(result.data);
      announceGenerated(result.created);
    },
    [persist, announceGenerated],
  );

  const resetAll = useCallback(async () => {
    await repo.clear();
    const fresh = createEmptyData();
    persist(fresh);
  }, [repo, persist]);

  if (state.status === 'loading') {
    return (
      <div className="grid min-h-dvh place-items-center">
        <p className="font-display text-lg font-semibold text-fg-2">Opening your ledger…</p>
      </div>
    );
  }

  if (state.status === 'error') {
    const remote = repo.kind === 'remote';
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <div className="card max-w-md p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-fg">We couldn’t open your ledger</h1>
          <p className="mt-3 text-fg-2">{state.message}</p>
          {remote ? (
            <button
              type="button"
              className="mt-6 rounded-xl bg-teal-deep px-5 py-2.5 text-sm font-semibold text-[#effaf6] hover:bg-teal-deep-hover"
              onClick={() => {
                setState({ status: 'loading' });
                void loadFromStorage(true);
              }}
            >
              Try again
            </button>
          ) : (
            <>
              <button
                type="button"
                className="mt-6 rounded-xl bg-teal-deep px-5 py-2.5 text-sm font-semibold text-[#effaf6] hover:bg-teal-deep-hover"
                onClick={async () => {
                  await repo.archive?.();
                  await repo.clear();
                  window.location.reload();
                }}
              >
                Start with a fresh ledger
              </button>
              <p className="mt-3 text-xs text-fg-3">Your current data is archived in browser storage first, not deleted.</p>
            </>
          )}
          {errorAction}
        </div>
      </div>
    );
  }

  return (
    <FinanceContext.Provider
      value={{ data: state.data, today, commit, replaceAll, resetAll, reload: () => loadFromStorage(false) }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
