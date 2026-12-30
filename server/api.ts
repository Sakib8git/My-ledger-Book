import { bearerToken, type TokenVerifier } from './auth';
import { badRequest, HttpError, methodNotAllowed, notFound } from './errors';
import type { FinanceStore } from './store';

/**
 * HTTP API, independent of any framework:
 *
 *   GET    /api/health            liveness (no auth)
 *   GET    /api/finance           the signed-in user's data and revision
 *   PUT    /api/finance           { data, revision } → saves if revision is current (else 409)
 *   DELETE /api/finance           deletes all of the signed-in user's data
 *   POST   /api/finance/import    { data } → merges local browser data into the account
 *
 * Every finance route derives the user from the verified Firebase ID token. Any user
 * id in the request body is ignored.
 */

export interface ApiRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

export interface ApiDeps {
  verifyToken: TokenVerifier;
  store: FinanceStore;
  log?: (message: string, error?: unknown) => void;
}

const json = (status: number, body: unknown): ApiResponse => ({ status, body });

function readRevision(body: unknown): number {
  const revision = (body as { revision?: unknown } | undefined)?.revision;
  if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0) {
    throw badRequest('A numeric revision is required.');
  }
  return revision;
}

export async function handleApi(req: ApiRequest, deps: ApiDeps): Promise<ApiResponse> {
  const path = new URL(req.url, 'http://local').pathname.replace(/\/+$/, '');
  const method = req.method.toUpperCase();
  try {
    if (path === '/api/health') {
      if (method !== 'GET') throw methodNotAllowed();
      return json(200, { ok: true });
    }

    if (path === '/api/finance' || path === '/api/finance/import') {
      const user = await deps.verifyToken(bearerToken(req.headers.authorization));

      if (path === '/api/finance/import') {
        if (method !== 'POST') throw methodNotAllowed();
        const data = (req.body as { data?: unknown } | undefined)?.data;
        const result = await deps.store.importData(user.uid, user.email, data);
        return json(200, result);
      }

      switch (method) {
        case 'GET': {
          const snapshot = await deps.store.load(user.uid);
          return json(200, snapshot);
        }
        case 'PUT': {
          const body = req.body as { data?: unknown } | undefined;
          const revision = readRevision(body);
          const result = await deps.store.save(user.uid, user.email, body?.data, revision);
          return json(200, result);
        }
        case 'DELETE': {
          await deps.store.deleteAll(user.uid);
          return json(200, { revision: 0 });
        }
        default:
          throw methodNotAllowed();
      }
    }

    throw notFound();
  } catch (error) {
    if (error instanceof HttpError) {
      return json(error.status, { error: error.message, ...error.extra });
    }
    deps.log?.('Unexpected API error', error);
    return json(500, { error: 'Something went wrong on the server. Please try again.' });
  }
}
