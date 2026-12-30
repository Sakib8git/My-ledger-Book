import { handleApi } from './api';
import { loadDeps, MAX_BODY_BYTES } from './deps';

/**
 * Web-standard adapter (Request → Response) used by the Netlify Function in
 * netlify/functions/api.ts. Routing, auth and validation live in server/api.ts.
 */

const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const tooLarge = () => respond(413, { error: 'The data is too large to save in one request.' });

export async function handleWebRequest(request: Request): Promise<Response> {
  const method = request.method.toUpperCase();

  let body: unknown;
  if (!['GET', 'HEAD', 'DELETE'].includes(method)) {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return tooLarge();
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return tooLarge();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        return respond(400, { error: 'The request body is not valid JSON.' });
      }
    }
  }

  const loaded = await loadDeps();
  if (!loaded.ok) return respond(loaded.status, loaded.body);

  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });

  const result = await handleApi({ method, url: request.url, headers, body }, loaded.deps);
  return respond(result.status, result.body);
}
