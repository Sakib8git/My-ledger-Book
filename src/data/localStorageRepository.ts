import type { FinanceData } from '../domain/types';
import type { FinanceRepository } from './repository';

export const STORAGE_KEY = 'ledger-book:data';

/** Browser storage implementation. Data never leaves this device. */
export class LocalStorageRepository implements FinanceRepository {
  readonly kind = 'local' as const;

  constructor(private readonly key: string = STORAGE_KEY) {}

  async load(): Promise<unknown | null> {
    const raw = window.localStorage.getItem(this.key);
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      // Keep the unreadable copy so nothing is ever silently lost.
      window.localStorage.setItem(`${this.key}:unreadable-${Date.now()}`, raw);
      throw new Error('Saved data could not be read. A copy was kept in browser storage.');
    }
  }

  async save(data: FinanceData): Promise<void> {
    try {
      window.localStorage.setItem(this.key, JSON.stringify(data));
    } catch (error) {
      throw new Error(
        error instanceof DOMException && error.name === 'QuotaExceededError'
          ? 'Browser storage is full. Export a backup and remove old data.'
          : 'Could not save your data in this browser.',
      );
    }
  }

  async clear(): Promise<void> {
    window.localStorage.removeItem(this.key);
  }

  async archive(): Promise<void> {
    const raw = window.localStorage.getItem(this.key);
    if (raw !== null) window.localStorage.setItem(`${this.key}:archived-${Date.now()}`, raw);
  }

  subscribe(onExternalChange: () => void): () => void {
    // The `storage` event fires in *other* tabs when this key changes.
    const handler = (event: StorageEvent) => {
      if (event.key === this.key) onExternalChange();
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }
}
