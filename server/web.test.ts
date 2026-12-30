import { UnsecuredJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createEmptyData } from '../src/data/schema';
import { handleWebRequest } from './web';

/** The Netlify adapter end to end, against the in-memory store and emulator-style tokens. */

const PROJECT = 'demo-web-adapter';
const ORIGIN = 'https://ledger.example';

const tokenFor = (uid: string) =>
  new UnsecuredJWT({})
    .setIssuer(`https://securetoken.google.com/${PROJECT}`)
    .setAudience(PROJECT)
    .setSubject(uid)
    .setIssuedAt()
    .setExpirationTime('1h')
    .encode();

const call = (path: string, init: RequestInit = {}, uid?: string) =>
  handleWebRequest(
    new Request(`${ORIGIN}${path}`, {
      ...init,
      headers: { ...(uid ? { authorization: `Bearer ${tokenFor(uid)}` } : {}), ...(init.body ? { 'content-type': 'application/json' } : {}) },
    }),
  );

describe('Netlify (web) adapter', () => {
  beforeAll(() => {
    vi.stubEnv('LEDGER_STORE', 'memory');
    vi.stubEnv('FIREBASE_PROJECT_ID', PROJECT);
    vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', '127.0.0.1:9099');
  });
  afterAll(() => vi.unstubAllEnvs());

  it('answers the health check with no-store JSON', async () => {
    const res = await call('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('requires a token for finance routes', async () => {
    expect((await call('/api/finance')).status).toBe(401);
  });

  it('rejects malformed and oversized bodies', async () => {
    expect((await call('/api/finance', { method: 'PUT', body: '{not json' }, 'alice')).status).toBe(400);
    expect((await call('/api/finance', { method: 'PUT', body: 'x'.repeat(5 * 1024 * 1024 + 1) }, 'alice')).status).toBe(413);
  });

  it('saves and reads back data for the token user only', async () => {
    const first = await call('/api/finance', {}, 'alice');
    expect(first.status).toBe(200);
    const { revision } = (await first.json()) as { revision: number };

    const data = createEmptyData();
    data.expenses.push({
      id: 'exp_web_1',
      amount: 120,
      categoryId: data.categories[0]?.id ?? 'food',
      date: '2026-12-01',
      description: 'Lunch',
      source: 'manual',
      status: 'paid',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    });

    const saved = await call('/api/finance', { method: 'PUT', body: JSON.stringify({ data, revision, userId: 'bob' }) }, 'alice');
    expect(saved.status).toBe(200);

    const alice = (await (await call('/api/finance', {}, 'alice')).json()) as { data: { expenses: { id: string }[] } };
    expect(alice.data.expenses.map((e) => e.id)).toEqual(['exp_web_1']);

    // The userId in the body is ignored: Bob still has no data at all.
    const bob = (await (await call('/api/finance', {}, 'bob')).json()) as { data: unknown; revision: number };
    expect(bob).toMatchObject({ data: null, revision: 0 });
  });

  it('returns 404 JSON for unknown API paths', async () => {
    const res = await call('/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toHaveProperty('error');
  });
});
