import type { FinanceData } from '../domain/types';

/**
 * Storage boundary. The app only ever talks to this interface, so moving from the
 * browser to Firebase or a MongoDB-backed API means writing one new implementation:
 *
 *  - Firebase: `load` reads one Firestore document per collection item (each entity
 *    already has a string `id`), `save` writes the changed documents in a batch, and
 *    `subscribe` wraps `onSnapshot` so edits from another device flow in live.
 *  - MongoDB: `load`/`save` call a small REST API; each array in FinanceData is a
 *    collection, keyed by `id`.
 *
 * Calculation and validation rules live in `src/domain` and do not change.
 */
export interface FinanceRepository {
  /** 'remote' repositories must never offer to wipe data after a failed load. */
  readonly kind?: 'local' | 'remote';
  /** Returns stored data, or null when nothing has been saved yet. */
  load(): Promise<unknown | null>;
  save(data: FinanceData): Promise<void>;
  clear(): Promise<void>;
  /** Keeps a copy of the stored data aside before a destructive reset. */
  archive?(): Promise<void>;
  /** Notifies when the data was changed elsewhere (another tab or device). */
  subscribe?(onExternalChange: () => void): () => void;
}
