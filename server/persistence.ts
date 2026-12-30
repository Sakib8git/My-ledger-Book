import type { Category } from '../src/domain/types';

/**
 * Storage port used by the finance store. Every method is scoped by `uid`, so code
 * above this layer cannot read or write another user's records by construction.
 */

/** MongoDB collections holding per-user financial records. */
export const DATA_COLLECTIONS = [
  'expenses',
  'monthly_finances',
  'savings_goals',
  'savings_transactions',
  'category_budgets',
  'recurring_expenses',
] as const;

export type DataCollection = (typeof DATA_COLLECTIONS)[number];

export interface StoredRecord {
  id: string;
  /** Content hash, used to write only records that changed. */
  hash: string;
  doc: Record<string, unknown>;
}

export interface UserRecord {
  uid: string;
  email?: string;
  /** Increments on every successful save (optimistic concurrency). */
  revision: number;
  customCategories: Category[];
  dataCreatedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersistenceTx {
  getUser(uid: string): Promise<UserRecord | null>;
  putUser(user: UserRecord): Promise<void>;
  list(collection: DataCollection, uid: string): Promise<StoredRecord[]>;
  upsert(collection: DataCollection, uid: string, records: StoredRecord[]): Promise<void>;
  remove(collection: DataCollection, uid: string, ids: string[]): Promise<void>;
  removeAll(uid: string): Promise<void>;
}

export interface Persistence {
  read<T>(fn: (tx: PersistenceTx) => Promise<T>): Promise<T>;
  /** Runs `fn` atomically (a transaction in MongoDB). */
  write<T>(fn: (tx: PersistenceTx) => Promise<T>): Promise<T>;
  close?(): Promise<void>;
}

/* ───────────────────────── In-memory implementation ───────────────────────── */

/** For unit tests and offline development (LEDGER_STORE=memory). Never used in production. */
export class MemoryPersistence implements Persistence {
  private users = new Map<string, UserRecord>();
  private data = new Map<string, Map<string, StoredRecord>>(); // `${collection}|${uid}` → id → record

  private bucket(collection: DataCollection, uid: string): Map<string, StoredRecord> {
    const key = `${collection}|${uid}`;
    let bucket = this.data.get(key);
    if (!bucket) {
      bucket = new Map();
      this.data.set(key, bucket);
    }
    return bucket;
  }

  private tx(): PersistenceTx {
    const clone = <T>(v: T): T => structuredClone(v);
    return {
      getUser: async (uid) => (this.users.has(uid) ? clone(this.users.get(uid) as UserRecord) : null),
      putUser: async (user) => void this.users.set(user.uid, clone(user)),
      list: async (collection, uid) => [...this.bucket(collection, uid).values()].map(clone),
      upsert: async (collection, uid, records) => {
        const bucket = this.bucket(collection, uid);
        for (const r of records) bucket.set(r.id, clone(r));
      },
      remove: async (collection, uid, ids) => {
        const bucket = this.bucket(collection, uid);
        for (const id of ids) bucket.delete(id);
      },
      removeAll: async (uid) => {
        this.users.delete(uid);
        for (const key of [...this.data.keys()]) if (key.endsWith(`|${uid}`)) this.data.delete(key);
      },
    };
  }

  async read<T>(fn: (tx: PersistenceTx) => Promise<T>): Promise<T> {
    return fn(this.tx());
  }

  /** Atomic: changes are applied to a snapshot and committed only if `fn` succeeds. */
  async write<T>(fn: (tx: PersistenceTx) => Promise<T>): Promise<T> {
    const usersBefore = structuredClone(this.users);
    const dataBefore = structuredClone(this.data);
    try {
      return await fn(this.tx());
    } catch (error) {
      this.users = usersBefore;
      this.data = dataBefore;
      throw error;
    }
  }
}
