import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, UnsecuredJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { bearerToken, createTokenVerifier } from './auth';
import { readServerConfig } from './config';

const PROJECT = 'ledger-book-test';
const ISSUER = `https://securetoken.google.com/${PROJECT}`;

async function keys() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
  return { privateKey, jwks: createLocalJWKSet({ keys: [jwk] }) };
}

const sign = (privateKey: CryptoKey, claims: Record<string, unknown>, opts: { aud?: string; iss?: string; exp?: string } = {}) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(opts.iss ?? ISSUER)
    .setAudience(opts.aud ?? PROJECT)
    .setSubject('user-123')
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '1h')
    .sign(privateKey);

describe('Firebase ID token verification', () => {
  it('accepts a valid token and takes the uid from its subject', async () => {
    const { privateKey, jwks } = await keys();
    const verify = createTokenVerifier({ projectId: PROJECT, keys: jwks });
    await expect(verify(await sign(privateKey, { email: 'a@example.com' }))).resolves.toEqual({ uid: 'user-123', email: 'a@example.com' });
  });

  it('rejects tokens for another project, issuer, expired or tampered', async () => {
    const { privateKey, jwks } = await keys();
    const verify = createTokenVerifier({ projectId: PROJECT, keys: jwks });
    await expect(verify(await sign(privateKey, {}, { aud: 'other-project' }))).rejects.toMatchObject({ status: 401 });
    await expect(verify(await sign(privateKey, {}, { iss: 'https://evil.example' }))).rejects.toMatchObject({ status: 401 });
    await expect(verify(await sign(privateKey, {}, { exp: '-1m' }))).rejects.toThrow(/expired/);
    const token = await sign(privateKey, {});
    const tampered = `${token.split('.')[0]}.${Buffer.from(JSON.stringify({ sub: 'someone-else', aud: PROJECT, iss: ISSUER })).toString('base64url')}.${token.split('.')[2]}`;
    await expect(verify(tampered)).rejects.toMatchObject({ status: 401 });
  });

  it('rejects tokens signed by a different key', async () => {
    const real = await keys();
    const attacker = await keys();
    const verify = createTokenVerifier({ projectId: PROJECT, keys: real.jwks });
    await expect(verify(await sign(attacker.privateKey, {}))).rejects.toMatchObject({ status: 401 });
  });

  it('accepts unsigned tokens only in emulator mode', async () => {
    const unsigned = new UnsecuredJWT({}).setIssuer(ISSUER).setAudience(PROJECT).setSubject('emu-user').setExpirationTime('1h').encode();
    const { jwks } = await keys();
    await expect(createTokenVerifier({ projectId: PROJECT, keys: jwks })(unsigned)).rejects.toMatchObject({ status: 401 });
    await expect(createTokenVerifier({ projectId: PROJECT, emulator: true })(unsigned)).resolves.toMatchObject({ uid: 'emu-user' });
  });

  it('parses bearer headers strictly', () => {
    expect(bearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(() => bearerToken(undefined)).toThrow();
    expect(() => bearerToken('Basic xyz')).toThrow();
  });
});

describe('server configuration', () => {
  it('refuses unsafe settings in production', () => {
    expect(() => readServerConfig({ NODE_ENV: 'production', LEDGER_STORE: 'memory', FIREBASE_PROJECT_ID: 'p' })).toThrow(/development only/);
    expect(() =>
      readServerConfig({ VERCEL: '1', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: 'p', MONGODB_URI: 'mongodb+srv://u:p@h/x' }),
    ).toThrow(/never be set in production/);
    // Netlify Functions run on AWS Lambda.
    expect(() => readServerConfig({ NETLIFY: 'true', LEDGER_STORE: 'memory', FIREBASE_PROJECT_ID: 'p' })).toThrow(/development only/);
    expect(() =>
      readServerConfig({ AWS_LAMBDA_FUNCTION_NAME: 'api', LEDGER_STORE: 'memory', FIREBASE_PROJECT_ID: 'p' }),
    ).toThrow(/development only/);
  });

  it('reports missing variables by name and treats placeholders as missing', () => {
    try {
      readServerConfig({ MONGODB_URI: 'mongodb+srv://ledger_book_app:<db_password>@cluster.example.net/' });
      expect.unreachable();
    } catch (error) {
      expect((error as { missing: string[] }).missing).toEqual(['FIREBASE_PROJECT_ID', 'MONGODB_URI']);
    }
  });
});
