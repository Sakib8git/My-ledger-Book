import { handleWebRequest } from '../../server/web';

/** Netlify Function serving every /api/* route. Routing, auth and validation live in server/api.ts. */
export default (request: Request): Promise<Response> => handleWebRequest(request);

export const config = { path: '/api/*' };
