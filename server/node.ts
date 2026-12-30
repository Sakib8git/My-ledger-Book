import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApi } from './api';
import { loadDeps, MAX_BODY_BYTES } from './deps';

/** Node adapter used by the Vite dev server (see vite.config.ts) and the Vercel functions in /api. */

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

  const loaded = await loadDeps();
  if (!loaded.ok) return send(res, loaded.status, loaded.body);

  const result = await handleApi({ method: req.method ?? 'GET', url, headers: req.headers, body }, loaded.deps);
  send(res, result.status, result.body);
}
