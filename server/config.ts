/**
 * Server-only configuration. These variables are read on the server and are never
 * bundled into the browser build (Vite only exposes variables prefixed VITE_).
 */

export interface ServerConfig {
  store: 'mongo' | 'memory';
  mongoUri: string;
  dbName: string;
  firebaseProjectId: string;
  /** Set only for local testing against the Firebase Auth emulator. */
  authEmulatorHost?: string;
  isProduction: boolean;
}

export class ConfigError extends Error {
  constructor(
    message: string,
    readonly missing: string[] = [],
  ) {
    super(message);
    this.name = 'ConfigError';
  }
}

type Env = Record<string, string | undefined>;

/** Treats empty values and template placeholders like `<db_password>` as missing. */
function value(env: Env, name: string): string | undefined {
  const v = env[name]?.trim();
  if (!v || /<[^>]+>|REPLACE_ME|your[-_]/i.test(v)) return undefined;
  return v;
}

export function readServerConfig(env: Env = process.env): ServerConfig {
  // Hosted functions (Vercel, Netlify, any AWS Lambda) always count as production.
  const isProduction = env.NODE_ENV === 'production' || Boolean(env.VERCEL || env.NETLIFY || env.AWS_LAMBDA_FUNCTION_NAME);
  const store = env.LEDGER_STORE === 'memory' ? 'memory' : 'mongo';
  const authEmulatorHost = value(env, 'FIREBASE_AUTH_EMULATOR_HOST');

  if (isProduction && store === 'memory') {
    throw new ConfigError('LEDGER_STORE=memory is for local development only.');
  }
  if (isProduction && authEmulatorHost) {
    throw new ConfigError('FIREBASE_AUTH_EMULATOR_HOST must never be set in production.');
  }

  const missing: string[] = [];
  const firebaseProjectId = value(env, 'FIREBASE_PROJECT_ID') ?? value(env, 'VITE_FIREBASE_PROJECT_ID');
  if (!firebaseProjectId) missing.push('FIREBASE_PROJECT_ID');
  const mongoUri = value(env, 'MONGODB_URI');
  if (store === 'mongo' && !mongoUri) missing.push('MONGODB_URI');
  if (store === 'mongo' && mongoUri && !/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
    throw new ConfigError('MONGODB_URI must start with mongodb+srv:// or mongodb://.');
  }
  if (missing.length) throw new ConfigError('The server is missing configuration.', missing);

  return {
    store,
    mongoUri: mongoUri ?? '',
    dbName: value(env, 'MONGODB_DB_NAME') ?? 'ledger_book',
    firebaseProjectId: firebaseProjectId as string,
    authEmulatorHost,
    isProduction,
  };
}
