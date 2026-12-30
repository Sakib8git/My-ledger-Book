import { createRemoteJWKSet, decodeJwt, errors as joseErrors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { unauthorized } from './errors';

/**
 * Firebase ID token verification without a service-account private key.
 *
 * Firebase signs ID tokens with Google-managed keys whose public halves are
 * published as a JWKS. Verifying the signature, issuer, audience and expiry needs
 * only the project ID — so there is no Admin SDK private key to store or leak.
 */

const GOOGLE_SECURETOKEN_JWKS = new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
);

export interface AuthUser {
  uid: string;
  email?: string;
}

export type TokenVerifier = (token: string) => Promise<AuthUser>;

interface VerifierOptions {
  projectId: string;
  /** Accept unsigned Auth-emulator tokens. Local development and tests only. */
  emulator?: boolean;
  /** Override the key set (tests). */
  keys?: JWTVerifyGetKey;
  now?: () => number;
}

let sharedRemoteKeys: JWTVerifyGetKey | undefined;

export function createTokenVerifier(options: VerifierOptions): TokenVerifier {
  const issuer = `https://securetoken.google.com/${options.projectId}`;
  const now = options.now ?? (() => Date.now());

  return async (token: string): Promise<AuthUser> => {
    let payload: JWTPayload;
    try {
      if (options.emulator) {
        payload = decodeJwt(token);
        const seconds = Math.floor(now() / 1000);
        if (payload.iss !== issuer || payload.aud !== options.projectId) throw unauthorized();
        if (typeof payload.exp !== 'number' || payload.exp < seconds) throw unauthorized('Your session has expired. Sign in again.');
      } else {
        const keys = options.keys ?? (sharedRemoteKeys ??= createRemoteJWKSet(GOOGLE_SECURETOKEN_JWKS));
        ({ payload } = await jwtVerify(token, keys, {
          issuer,
          audience: options.projectId,
          algorithms: ['RS256'],
          currentDate: new Date(now()),
        }));
      }
    } catch (error) {
      if (error instanceof joseErrors.JWTExpired) throw unauthorized('Your session has expired. Sign in again.');
      if (error instanceof Error && error.name === 'HttpError') throw error;
      throw unauthorized('Your sign-in could not be verified. Sign in again.');
    }

    const uid = payload.sub;
    if (typeof uid !== 'string' || uid.length === 0 || uid.length > 128) throw unauthorized();
    if (typeof payload.auth_time === 'number' && payload.auth_time * 1000 > now() + 60_000) throw unauthorized();
    return { uid, email: typeof payload.email === 'string' ? payload.email : undefined };
  };
}

/** Extracts the bearer token from an Authorization header. */
export function bearerToken(header: string | string[] | undefined): string {
  const value = Array.isArray(header) ? header[0] : header;
  const match = value ? /^Bearer\s+(\S+)$/i.exec(value) : null;
  if (!match) throw unauthorized();
  return match[1];
}
