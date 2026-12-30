import type { ApiDeps } from './api';
import { createTokenVerifier } from './auth';
import { ConfigError, readServerConfig } from './config';
import { connectMongo } from './mongoPersistence';
import { MemoryPersistence } from './persistence';
import { FinanceStore } from './store';

/**
 * Builds the API's dependencies once per server instance, shared by every adapter
 * (Vite dev server, Vercel, Netlify). Secrets are read from process.env on the server only.
 */

export const MAX_BODY_BYTES = 5 * 1024 * 1024;

// The database connection lives on globalThis (see connectMongo); the API objects are
// per module instance, so editing server code in development takes effect immediately.
const memory = globalThis as unknown as { __ledgerMemory?: MemoryPersistence };
let depsPromise: Promise<ApiDeps> | undefined;

async function createDeps(): Promise<ApiDeps> {
  const config = readServerConfig();
  const persistence = config.store === 'memory' ? (memory.__ledgerMemory ??= new MemoryPersistence()) : await connectMongo(config);
  return {
    store: new FinanceStore(persistence),
    verifyToken: createTokenVerifier({ projectId: config.firebaseProjectId, emulator: Boolean(config.authEmulatorHost) }),
    log: (message, error) => console.error(`[ledger-api] ${message}`, error),
  };
}

function getDeps(): Promise<ApiDeps> {
  depsPromise ??= createDeps().catch((error) => {
    depsPromise = undefined; // retry on the next request (e.g. after fixing the configuration)
    throw error;
  });
  return depsPromise;
}

export type DepsResult = { ok: true; deps: ApiDeps } | { ok: false; status: number; body: unknown };

/** Resolves the dependencies, or the 503 response to send when the server is not configured. */
export async function loadDeps(): Promise<DepsResult> {
  try {
    return { ok: true, deps: await getDeps() };
  } catch (error) {
    if (error instanceof ConfigError) {
      // Names of missing variables only — never their values.
      return { ok: false, status: 503, body: { error: error.message, missing: error.missing } };
    }
    console.error('[ledger-api] Could not connect to the database', error);
    return { ok: false, status: 503, body: { error: 'The database is unavailable. Check MONGODB_URI and Atlas network access.' } };
  }
}
