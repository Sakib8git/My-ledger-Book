import { mergeFinanceData, type MergeResult } from '../domain/merge';
import type { FinanceData } from '../domain/types';
import type { FinanceRepository } from './repository';
import { normalizeData } from './schema';

/** An API failure with a message that is safe to show. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type TokenSource = (forceRefresh?: boolean) => Promise<string>;

interface Snapshot {
  data: FinanceData | null;
  revision: number;
}

/**
 * Stores the signed-in user's ledger through the server API (MongoDB Atlas).
 *
 * - Saves are queued and coalesced: rapid edits send only the latest snapshot.
 * - Every save carries the revision it was based on. If another device saved first
 *   (409), the two copies are merged — the newer edit of a record wins, new records
 *   from both sides are kept — and saved again, then the app reloads the result.
 */
export class ApiRepository implements FinanceRepository {
  readonly kind = 'remote' as const;
  private revision = 0;
  private queue: Promise<void> = Promise.resolve();
  private latest: FinanceData | null = null;
  private busy = 0;
  private listeners = new Set<() => void>();

  constructor(private readonly getToken: TokenSource) {}

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const send = async (forceRefresh: boolean) =>
      fetch(path, {
        method,
        headers: {
          Authorization: `Bearer ${await this.getToken(forceRefresh)}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

    let response: Response;
    try {
      response = await send(false);
      if (response.status === 401) response = await send(true); // token may have just expired
    } catch {
      throw new ApiError(0, 'Couldn’t reach the Ledger Book server. Check your connection.');
    }
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      const missing = Array.isArray(payload.missing) && payload.missing.length ? ` Missing: ${payload.missing.join(', ')}.` : '';
      throw new ApiError(response.status, `${String(payload.error ?? `Request failed (${response.status}).`)}${missing}`);
    }
    return payload as T;
  }

  private async fetchSnapshot(): Promise<Snapshot> {
    const snapshot = await this.request<Snapshot>('GET', '/api/finance');
    return { data: snapshot.data ? normalizeData(snapshot.data) : null, revision: snapshot.revision };
  }

  async load(): Promise<unknown | null> {
    const snapshot = await this.fetchSnapshot();
    this.revision = snapshot.revision;
    return snapshot.data;
  }

  save(data: FinanceData): Promise<void> {
    this.latest = data;
    this.busy += 1;
    const run = this.queue.then(async () => {
      const snapshot = this.latest;
      if (!snapshot) return; // an earlier run already sent a newer snapshot
      this.latest = null;
      await this.put(snapshot);
    });
    this.queue = run.catch(() => undefined);
    return run.finally(() => {
      this.busy -= 1;
    });
  }

  private async put(snapshot: FinanceData): Promise<void> {
    try {
      const { revision } = await this.request<{ revision: number }>('PUT', '/api/finance', { data: snapshot, revision: this.revision });
      this.revision = revision;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      const server = await this.fetchSnapshot();
      const merged = server.data ? mergeFinanceData(server.data, snapshot, 'newer').data : snapshot;
      const { revision } = await this.request<{ revision: number }>('PUT', '/api/finance', { data: merged, revision: server.revision });
      this.revision = revision;
      this.notify(); // show the merged result
    }
  }

  async clear(): Promise<void> {
    await this.queue;
    await this.request('DELETE', '/api/finance');
    this.revision = 0;
  }

  /** Merges data saved in this browser into the account (see server import rules). */
  async importLocal(data: FinanceData): Promise<{ revision: number; added: MergeResult['added'] }> {
    await this.queue;
    const result = await this.request<{ revision: number; added: MergeResult['added'] }>('POST', '/api/finance/import', { data });
    this.revision = result.revision;
    return result;
  }

  /** Current server copy, for verifying an import. */
  async fetchLatest(): Promise<FinanceData | null> {
    const snapshot = await this.fetchSnapshot();
    this.revision = snapshot.revision;
    return snapshot.data;
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }

  /** Reloads when the window regains focus (picks up edits made on other devices). */
  subscribe(onExternalChange: () => void): () => void {
    this.listeners.add(onExternalChange);
    const onFocus = () => {
      if (this.busy === 0 && document.visibilityState === 'visible') onExternalChange();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      this.listeners.delete(onExternalChange);
      window.removeEventListener('focus', onFocus);
    };
  }
}
