import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApi, type ApiDeps } from './api';
import { createTokenVerifier } from './auth';
import { ConfigError, readServerConfig } from './config';
import { connectMongo } from './mongoPersistence';
import { MemoryPersistence } from './persistence';
import { FinanceStore } from './store';

/**
 * Node adapter used by both the Vite dev server (see vite.config.ts) and the Vercel
 * functions in /api. Secrets are read from process.env on the server only.
 */

const MAX_BODY_BYTES = 5 * 1024 * 1024;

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
    depsPromise = undefined; // retry on the next request (e.g. after fixing .env.local)
    throw error;
  });
  return depsPromise;
}

class BodyTooLarge extends Error {}

async function readBody(req: IncomingMessage): Promise<unknown> {
  // Vercel's Node runtime may have parsed the body already.
  const preParsed = (req as IncomingMessage & { body?: unknown }).body;
  if (preParsed !== undefined) return typeof preParsed === 'string' ? JSON.parse(preParsed) : preParsed;

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new BodyTooLarge();
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return undefined;
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export async function handleNodeRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  // Connect strips its mount path from req.url; originalUrl keeps the full path.
  const url = (req as IncomingMessage & { originalUrl?: string }).originalUrl ?? req.url ?? '/';

  let body: unknown;
  if (req.method && !['GET', 'HEAD', 'DELETE'].includes(req.method.toUpperCase())) {
    try {
      body = await readBody(req);
    } catch (error) {
      if (error instanceof BodyTooLarge) return send(res, 413, { error: 'The data is too large to save in one request.' });
      return send(res, 400, { error: 'The request body is not valid JSON.' });
    }
  }

  let deps: ApiDeps;
  try {
    deps = await getDeps();
  } catch (error) {
    if (error instanceof ConfigError) {
      // Names of missing variables only — never their values.
      return send(res, 503, { error: error.message, missing: error.missing });
    }
    console.error('[ledger-api] Could not connect to the database', error);
    return send(res, 503, { error: 'The database is unavailable. Check MONGODB_URI and Atlas network access.' });
  }

  const result = await handleApi({ method: req.method ?? 'GET', url, headers: req.headers, body }, deps);
  send(res, result.status, result.body);
}
