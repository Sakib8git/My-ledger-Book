import { MongoClient, type ClientSession, type Db } from 'mongodb';
import type { ServerConfig } from './config';
import { DATA_COLLECTIONS, type DataCollection, type Persistence, type PersistenceTx, type StoredRecord, type UserRecord } from './persistence';

/**
 * MongoDB Atlas implementation of the storage port.
 *
 * Every record document carries `userId` and uses `_id = "<uid>:<recordId>"`, so a
 * record can only ever be addressed together with its owner. Writes run in a
 * multi-document transaction (Atlas clusters, including M0, are replica sets).
 */

type RecordDoc = { _id: string; userId: string; id: string; _hash: string } & Record<string, unknown>;
type UserDoc = { _id: string } & Omit<UserRecord, 'uid'>;

class MongoTx implements PersistenceTx {
  constructor(
    private readonly db: Db,
    private readonly session?: ClientSession,
  ) {}

  private records(collection: DataCollection) {
    return this.db.collection<RecordDoc>(collection);
  }

  async getUser(uid: string): Promise<UserRecord | null> {
    const doc = await this.db.collection<UserDoc>('users').findOne({ _id: uid }, { session: this.session });
    if (!doc) return null;
    const { _id, ...rest } = doc;
    return { uid: _id, ...rest };
  }

  async putUser(user: UserRecord): Promise<void> {
    const { uid, ...rest } = user;
    await this.db
      .collection<UserDoc>('users')
      .replaceOne({ _id: uid }, rest, { upsert: true, session: this.session });
  }

  async list(collection: DataCollection, uid: string): Promise<StoredRecord[]> {
    const docs = await this.records(collection)
      .find({ userId: uid }, { session: this.session, projection: { _id: 0, userId: 0 } })
      .toArray();
    return docs.map(({ _hash, ...doc }) => ({ id: String(doc.id), hash: String(_hash), doc }));
  }

  async upsert(collection: DataCollection, uid: string, records: StoredRecord[]): Promise<void> {
    if (records.length === 0) return;
    await this.records(collection).bulkWrite(
      records.map((r) => ({
        replaceOne: {
          filter: { _id: `${uid}:${r.id}` },
          replacement: { ...r.doc, id: r.id, userId: uid, _hash: r.hash } as RecordDoc,
          upsert: true,
        },
      })),
      { session: this.session, ordered: true },
    );
  }

  async remove(collection: DataCollection, uid: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.records(collection).deleteMany({ userId: uid, id: { $in: ids } }, { session: this.session });
  }

  async removeAll(uid: string): Promise<void> {
    for (const collection of DATA_COLLECTIONS) {
      await this.records(collection).deleteMany({ userId: uid }, { session: this.session });
    }
    await this.db.collection<UserDoc>('users').deleteOne({ _id: uid }, { session: this.session });
  }
}

export class MongoPersistence implements Persistence {
  constructor(
    private readonly client: MongoClient,
    private readonly db: Db,
  ) {}

  read<T>(fn: (tx: PersistenceTx) => Promise<T>): Promise<T> {
    return fn(new MongoTx(this.db));
  }

  async write<T>(fn: (tx: PersistenceTx) => Promise<T>): Promise<T> {
    const session = this.client.startSession();
    try {
      let result: T | undefined;
      await session.withTransaction(async () => {
        result = await fn(new MongoTx(this.db, session));
      });
      return result as T;
    } finally {
      await session.endSession();
    }
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}

/** Indexes: owner lookups, and a database-level guard against duplicate recurring occurrences. */
export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all(DATA_COLLECTIONS.map((c) => db.collection(c).createIndex({ userId: 1 }, { name: 'by_user' })));
  await db.collection('expenses').createIndex(
    { userId: 1, recurringId: 1, occurrenceDate: 1 },
    {
      name: 'unique_recurring_occurrence',
      unique: true,
      partialFilterExpression: { recurringId: { $type: 'string' }, occurrenceDate: { $type: 'string' } },
    },
  );
}

/** One client per process; reused across hot reloads and serverless invocations. */
const globalCache = globalThis as unknown as { __ledgerMongo?: Promise<MongoPersistence> };

export function connectMongo(config: ServerConfig): Promise<MongoPersistence> {
  globalCache.__ledgerMongo ??= (async () => {
    const client = new MongoClient(config.mongoUri, {
      appName: 'ledger-book',
      ignoreUndefined: true,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10_000,
    });
    try {
      await client.connect();
      const db = client.db(config.dbName);
      await ensureIndexes(db);
      return new MongoPersistence(client, db);
    } catch (error) {
      globalCache.__ledgerMongo = undefined; // allow a retry on the next request
      await client.close().catch(() => undefined);
      throw error;
    }
  })();
  return globalCache.__ledgerMongo;
}
