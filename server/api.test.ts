import { describe, expect, it } from 'vitest';
import { createEmptyData } from '../src/data/schema';
import { addExpense, addSavingsTransaction, saveRecurring, setSalary } from '../src/domain/operations';
import { processRecurring } from '../src/domain/recurring';
import type { FinanceData } from '../src/domain/types';
import { handleApi, type ApiDeps } from './api';
import { unauthorized } from './errors';
import { MemoryPersistence } from './persistence';
import { FinanceStore } from './store';

const ctx = { now: '2026-12-30T10:00:00.000Z', today: '2026-12-30' };

/** Tokens map to users; anything else is rejected, like a failed signature check. */
function setup() {
  const store = new FinanceStore(new MemoryPersistence());
  const deps: ApiDeps = {
    store,
    verifyToken: async (token) => {
      if (token === 'token-alice') return { uid: 'alice', email: 'alice@example.com' };
      if (token === 'token-bob') return { uid: 'bob', email: 'bob@example.com' };
      throw unauthorized();
    },
  };
  const call = (method: string, url: string, token?: string, body?: unknown) =>
    handleApi({ method, url, headers: token ? { authorization: `Bearer ${token}` } : {}, body }, deps);
  return { call, store };
}

function sampleData(): FinanceData {
  let d = setSalary(createEmptyData(ctx.now), '2026-12', 22000, ctx);
  d = addExpense(d, { amount: 9000, categoryId: 'food', date: '2026-12-02', description: 'Groceries' }, ctx);
  d = addSavingsTransaction(d, { type: 'deposit', amount: 2000, date: '2026-12-20' }, ctx);
  d = saveRecurring(d, { name: 'Internet', amount: 1200, categoryId: 'internet', frequency: 'monthly', startDate: '2026-11-05', nextDueDate: '2026-11-05', autoMarkPaid: false }, ctx);
  return processRecurring(d, ctx.today, ctx.now).data;
}

describe('API authentication', () => {
  it('requires a valid token on every finance route', async () => {
    const { call } = setup();
    expect((await call('GET', '/api/finance')).status).toBe(401);
    expect((await call('GET', '/api/finance', 'forged')).status).toBe(401);
    expect((await call('PUT', '/api/finance', undefined, { data: {}, revision: 0 })).status).toBe(401);
    expect((await call('POST', '/api/finance/import', undefined, { data: {} })).status).toBe(401);
    expect((await call('DELETE', '/api/finance')).status).toBe(401);
    expect((await call('GET', '/api/health')).status).toBe(200);
  });
});

describe('API persistence', () => {
  it('returns null data for a new user, then round-trips a save', async () => {
    const { call } = setup();
    expect((await call('GET', '/api/finance', 'token-alice')).body).toEqual({ data: null, revision: 0 });
    const data = sampleData();
    const saved = await call('PUT', '/api/finance', 'token-alice', { data, revision: 0 });
    expect(saved).toEqual({ status: 200, body: { revision: 1 } });
    const loaded = (await call('GET', '/api/finance', 'token-alice')).body as { data: FinanceData; revision: number };
    expect(loaded.revision).toBe(1);
    expect(loaded.data.expenses).toHaveLength(3); // 1 manual + Nov & Dec recurring
    expect(loaded.data).toEqual(data);
  });

  it('rejects stale revisions with 409 so devices never silently overwrite each other', async () => {
    const { call } = setup();
    await call('PUT', '/api/finance', 'token-alice', { data: sampleData(), revision: 0 });
    const stale = await call('PUT', '/api/finance', 'token-alice', { data: createEmptyData(), revision: 0 });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ revision: 1 });
  });

  it('validates payloads', async () => {
    const { call } = setup();
    expect((await call('PUT', '/api/finance', 'token-alice', { data: sampleData() })).status).toBe(400); // no revision
    expect((await call('PUT', '/api/finance', 'token-alice', { data: 'nope', revision: 0 })).status).toBe(400);
    expect((await call('PUT', '/api/finance', 'token-alice', { data: { schemaVersion: 99 }, revision: 0 })).status).toBe(400);
    expect((await call('PATCH', '/api/finance', 'token-alice')).status).toBe(405);
    expect((await call('GET', '/api/other', 'token-alice')).status).toBe(404);
  });

  it('drops malformed records instead of storing them', async () => {
    const { call } = setup();
    const data = sampleData() as unknown as { expenses: unknown[] };
    data.expenses.push({ id: 'bad', amount: -5, categoryId: 'food', date: 'not-a-date' });
    await call('PUT', '/api/finance', 'token-alice', { data, revision: 0 });
    const loaded = (await call('GET', '/api/finance', 'token-alice')).body as { data: FinanceData };
    expect(loaded.data.expenses.map((e) => e.id)).not.toContain('bad');
  });
});

describe('user data isolation', () => {
  it("never shows one user's data to another", async () => {
    const { call } = setup();
    await call('PUT', '/api/finance', 'token-alice', { data: sampleData(), revision: 0 });
    expect((await call('GET', '/api/finance', 'token-bob')).body).toEqual({ data: null, revision: 0 });
  });

  it("ignores a user id in the body and cannot touch another user's records", async () => {
    const { call } = setup();
    await call('PUT', '/api/finance', 'token-alice', { data: sampleData(), revision: 0 });
    // Bob tries to overwrite Alice's data by claiming her id.
    const attack = await call('PUT', '/api/finance', 'token-bob', { data: createEmptyData(), revision: 1, userId: 'alice', uid: 'alice' });
    expect(attack.status).toBe(409); // Bob's own revision is 0
    await call('PUT', '/api/finance', 'token-bob', { data: createEmptyData(), revision: 0, userId: 'alice' });
    const alice = (await call('GET', '/api/finance', 'token-alice')).body as { data: FinanceData };
    expect(alice.data.expenses).toHaveLength(3);
    // Deleting is scoped to the caller too.
    await call('DELETE', '/api/finance', 'token-bob');
    expect(((await call('GET', '/api/finance', 'token-alice')).body as { data: FinanceData }).data.expenses).toHaveLength(3);
  });
});

describe('local data import', () => {
  it('imports into an empty account and is idempotent', async () => {
    const { call } = setup();
    const local = sampleData();
    const first = await call('POST', '/api/finance/import', 'token-alice', { data: local });
    expect(first.body).toMatchObject({ revision: 1, added: { expenses: 3, salaries: 1, savingsTransactions: 1, recurring: 1 } });
    const second = await call('POST', '/api/finance/import', 'token-alice', { data: local });
    expect(second.body).toMatchObject({ revision: 2, added: { expenses: 0, salaries: 0, savingsTransactions: 0, recurring: 0 } });
    const loaded = (await call('GET', '/api/finance', 'token-alice')).body as { data: FinanceData };
    expect(loaded.data.expenses).toHaveLength(3);
  });

  it('merges with existing account data without duplicating recurring occurrences', async () => {
    const { call } = setup();
    const account = sampleData();
    await call('PUT', '/api/finance', 'token-alice', { data: account, revision: 0 });
    // The browser copy has the same recurring occurrences plus one new expense.
    const local = addExpense(account, { amount: 300, categoryId: 'transport', date: '2026-12-05', description: 'Bus' }, ctx);
    const result = await call('POST', '/api/finance/import', 'token-alice', { data: local });
    expect(result.body).toMatchObject({ added: { expenses: 1 } });
    const loaded = (await call('GET', '/api/finance', 'token-alice')).body as { data: FinanceData };
    expect(loaded.data.expenses.filter((e) => e.source === 'recurring')).toHaveLength(2);
    expect(loaded.data.expenses).toHaveLength(4);
  });
});

describe('store writes', () => {
  it('rolls back a failed save atomically', async () => {
    const persistence = new MemoryPersistence();
    const store = new FinanceStore(persistence);
    await store.save('alice', undefined, sampleData(), 0);
    await expect(store.save('alice', undefined, createEmptyData(), 0)).rejects.toMatchObject({ status: 409 });
    expect((await store.load('alice')).data?.expenses).toHaveLength(3);
  });
});
