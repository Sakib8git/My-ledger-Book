import { randomUUID } from 'node:crypto';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createEmptyData } from '../src/data/schema';
import { addExpense, saveRecurring, setSalary } from '../src/domain/operations';
import { processRecurring } from '../src/domain/recurring';
import { DATA_COLLECTIONS } from './persistence';
import { ensureIndexes, MongoPersistence } from './mongoPersistence';
import { FinanceStore } from './store';

/**
 * Runs against the real Atlas cluster, in the separate `ledger_book_test` database,
 * when MONGODB_URI is configured in .env.local. Skipped otherwise.
 */
const uri = process.env.MONGODB_URI ?? '';
const configured = /^mongodb(\+srv)?:\/\//.test(uri) && !/<[^>]+>/.test(uri);
const ctx = { now: '2026-12-30T10:00:00.000Z', today: '2026-12-30' };

describe.skipIf(!configured)('MongoDB Atlas integration (ledger_book_test)', () => {
  let client: MongoClient;
  let db: Db;
  let store: FinanceStore;
  const alice = `test-alice-${randomUUID()}`;
  const bob = `test-bob-${randomUUID()}`;

  const sample = () => {
    let d = setSalary(createEmptyData(ctx.now), '2026-12', 22000, ctx);
    d = addExpense(d, { amount: 450, categoryId: 'food', date: '2026-12-06', description: 'বাজার, "fresh"' }, ctx);
    d = saveRecurring(d, { name: 'Internet', amount: 1200, categoryId: 'internet', frequency: 'monthly', startDate: '2026-11-05', nextDueDate: '2026-11-05', autoMarkPaid: false }, ctx);
    return processRecurring(d, ctx.today, ctx.now).data;
  };

  beforeAll(async () => {
    client = new MongoClient(uri, { ignoreUndefined: true, appName: 'ledger-book-tests' });
    await client.connect();
    db = client.db('ledger_book_test');
    await ensureIndexes(db);
    store = new FinanceStore(new MongoPersistence(client, db));
  }, 30_000);

  afterAll(async () => {
    if (!db) return;
    for (const uid of [alice, bob]) {
      await Promise.all(DATA_COLLECTIONS.map((c) => db.collection(c).deleteMany({ userId: uid })));
      await db.collection<{ _id: string }>('users').deleteOne({ _id: uid });
    }
    await client.close();
  });

  it('saves and loads a ledger through a transaction', async () => {
    const data = sample();
    expect(await store.save(alice, 'alice@example.com', data, 0)).toEqual({ revision: 1 });
    const loaded = await store.load(alice);
    expect(loaded.revision).toBe(1);
    expect(loaded.data).toEqual(data);
    expect(loaded.data?.expenses.find((e) => e.description.startsWith('বাজার'))?.description).toBe('বাজার, "fresh"');
  }, 30_000);

  it('stores every record with its owner and keeps users isolated', async () => {
    const docs = await db.collection('expenses').find({ userId: alice }).toArray();
    expect(docs).toHaveLength(3);
    expect(docs.every((d) => String(d._id).startsWith(`${alice}:`))).toBe(true);
    expect((await store.load(bob)).data).toBeNull();
  }, 30_000);

  it('rejects a stale revision and leaves the data unchanged', async () => {
    await expect(store.save(alice, undefined, createEmptyData(), 0)).rejects.toMatchObject({ status: 409 });
    expect((await store.load(alice)).data?.expenses).toHaveLength(3);
  }, 30_000);

  it('enforces one expense per recurring occurrence at the database level', async () => {
    const existing = await db.collection('expenses').findOne({ userId: alice, recurringId: { $type: 'string' } });
    expect(existing).not.toBeNull();
    const { _id: _ignored, ...copy } = existing as Record<string, unknown>;
    await expect(db.collection('expenses').insertOne({ ...copy, _id: `${alice}:duplicate`, id: 'duplicate' } as never)).rejects.toThrow(/duplicate key/i);
  }, 30_000);

  it('imports idempotently and deletes only the caller’s data', async () => {
    // The same browser data imported twice (sample() creates new random ids on every call).
    const browserData = sample();
    const first = await store.importData(bob, undefined, browserData);
    const second = await store.importData(bob, undefined, browserData);
    expect(first.added.expenses).toBe(3);
    expect(second.added.expenses).toBe(0);
    await store.deleteAll(bob);
    expect((await store.load(bob)).data).toBeNull();
    expect((await store.load(alice)).data?.expenses).toHaveLength(3);
  }, 30_000);
});
