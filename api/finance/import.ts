import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleNodeRequest } from '../../server/node';

/** Vercel serverless function — routing, auth and validation live in server/api.ts. */
export default function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return handleNodeRequest(req, res);
}
