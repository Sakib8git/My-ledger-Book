import { createHash } from 'node:crypto';
import { createEmptyData, normalizeData, SchemaError } from '../src/data/schema';
import { DEFAULT_CATEGORIES } from '../src/domain/categories';
import { countRecords, mergeFinanceData, type MergeResult } from '../src/domain/merge';
import type { FinanceData } from '../src/domain/types';
import { badRequest, conflict, payloadTooLarge } from './errors';
import type { DataCollection, Persistence, PersistenceTx, StoredRecord, UserRecord } from './persistence';

/** Maximum number of records one account can hold (well above a lifetime of personal use). */
export const MAX_RECORDS = 100_000;

/** Which FinanceData array lives in which collection. */
const COLLECTION_FIELDS: Record<DataCollection, keyof FinanceData> = {
  expenses: 'expenses',
  monthly_finances: 'salaries',
  savings_goals: 'savingsGoals',
  savings_transactions: 'savingsTransactions',
  category_budgets: 'budgets',
  recurring_expenses: 'recurring',
};

const hashOf = (doc: unknown) => createHash('sha256').update(JSON.stringify(doc)).digest('base64url');

export interface Snapshot {
  data: FinanceData | null;
  revision: number;
}

/**
 * Per-user financial data on top of the storage port. The user id always comes from
 * the verified token (passed in by the API layer) — never from the request body.
 */
export class FinanceStore {
  constructor(private readonly db: Persistence) {}

  async load(uid: string): Promise<Snapshot> {
    return this.db.read(async (tx) => {
      const user = await tx.getUser(uid);
      if (!user) return { data: null, revision: 0 };
      return { data: await this.assemble(tx, user), revision: user.revision };
    });
  }

  /** Replaces the user's data with `incoming` if `expectedRevision` is still current. */
  async save(uid: string, email: string | undefined, incoming: unknown, expectedRevision: number): Promise<{ revision: number }> {
    const data = this.validate(incoming);
    return this.db.write(async (tx) => {
      const user = await tx.getUser(uid);
      const current = user?.revision ?? 0;
      if (current !== expectedRevision) throw conflict(current);
      await this.writeRecords(tx, uid, data);
      const revision = current + 1;
      await tx.putUser(this.userRecord(uid, email, data, revision, user));
      return { revision };
    });
  }

  /**
   * Imports data from a browser's local storage. Records are merged by id and by
   * natural key with the account's existing data winning, so importing the same
   * data twice — or data that overlaps — never creates duplicates.
   */
  async importData(uid: string, email: string | undefined, incoming: unknown): Promise<{ revision: number; added: MergeResult['added'] }> {
    const data = this.validate(incoming);
    return this.db.write(async (tx) => {
      const user = await tx.getUser(uid);
      const existing = user ? await this.assemble(tx, user) : createEmptyData();
      const merged = mergeFinanceData(existing, data, 'base');
      if (countRecords(merged.data) > MAX_RECORDS) throw payloadTooLarge();
      await this.writeRecords(tx, uid, merged.data);
      const revision = (user?.revision ?? 0) + 1;
      await tx.putUser(this.userRecord(uid, email, merged.data, revision, user));
      return { revision, added: merged.added };
    });
  }

  /** Permanently deletes every record of the user. */
  async deleteAll(uid: string): Promise<void> {
    await this.db.write(async (tx) => tx.removeAll(uid));
  }

  private validate(incoming: unknown): FinanceData {
    if (typeof incoming !== 'object' || incoming === null || Array.isArray(incoming)) {
      throw badRequest('Expected the ledger data as a JSON object.');
    }
    let data: FinanceData;
    try {
      data = normalizeData(incoming);
    } catch (error) {
      throw badRequest(error instanceof SchemaError ? error.message : 'The ledger data is not valid.');
    }
    if (countRecords(data) > MAX_RECORDS) throw payloadTooLarge();
    return data;
  }

  private async assemble(tx: PersistenceTx, user: UserRecord): Promise<FinanceData> {
    const raw: Record<string, unknown> = {
      schemaVersion: 1,
      categories: [...DEFAULT_CATEGORIES, ...user.customCategories],
      meta: { createdAt: user.dataCreatedAt },
    };
    await Promise.all(
      (Object.keys(COLLECTION_FIELDS) as DataCollection[]).map(async (collection) => {
        raw[COLLECTION_FIELDS[collection]] = (await tx.list(collection, user.uid)).map((r) => r.doc);
      }),
    );
    // Re-validate on the way out too, so a malformed document can never reach the app.
    return normalizeData(raw);
  }

  /** Writes only new or changed records and deletes the ones that were removed. */
  private async writeRecords(tx: PersistenceTx, uid: string, data: FinanceData): Promise<void> {
    for (const collection of Object.keys(COLLECTION_FIELDS) as DataCollection[]) {
      const items = data[COLLECTION_FIELDS[collection]] as unknown as { id: string }[];
      const existing = new Map((await tx.list(collection, uid)).map((r) => [r.id, r.hash]));
      const incoming: StoredRecord[] = items.map((item) => ({ id: item.id, hash: hashOf(item), doc: { ...item } }));
      const keep = new Set(incoming.map((r) => r.id));
      // Delete first so a record replaced under a new id never collides with the old one.
      await tx.remove(collection, uid, [...existing.keys()].filter((id) => !keep.has(id)));
      await tx.upsert(collection, uid, incoming.filter((r) => existing.get(r.id) !== r.hash));
    }
  }

  private userRecord(uid: string, email: string | undefined, data: FinanceData, revision: number, previous: UserRecord | null): UserRecord {
    const now = new Date().toISOString();
    return {
      uid,
      email: email ?? previous?.email,
      revision,
      customCategories: data.categories.filter((c) => !c.isDefault),
      dataCreatedAt: previous?.dataCreatedAt ?? data.meta.createdAt,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    };
  }
}
