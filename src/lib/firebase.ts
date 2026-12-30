import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, connectAuthEmulator, getAuth, setPersistence, type Auth } from 'firebase/auth';

/**
 * Firebase web configuration. These values identify the project to the browser SDK
 * and are public by design — they are protected by Firebase Authentication settings
 * and the project's authorized domains, not by secrecy. Server secrets never use the
 * VITE_ prefix, so they can't end up in this bundle.
 */
const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

const REQUIRED: [keyof typeof firebaseConfig, string][] = [
  ['apiKey', 'VITE_FIREBASE_API_KEY'],
  ['authDomain', 'VITE_FIREBASE_AUTH_DOMAIN'],
  ['projectId', 'VITE_FIREBASE_PROJECT_ID'],
  ['appId', 'VITE_FIREBASE_APP_ID'],
];

/** Names of required variables that are empty or still placeholders. */
export function missingFirebaseConfig(): string[] {
  return REQUIRED.filter(([key]) => {
    const v = firebaseConfig[key]?.trim();
    return !v || /<[^>]+>|REPLACE_ME|your[-_]/i.test(v);
  }).map(([, name]) => name);
}

let auth: Auth | undefined;

export function getFirebaseAuth(): Auth {
  if (!auth) {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    const emulator = env.VITE_FIREBASE_AUTH_EMULATOR_HOST;
    if (emulator) connectAuthEmulator(auth, `http://${emulator}`, { disableWarnings: true });
    // Stay signed in across refreshes and browser restarts until the user signs out.
    void setPersistence(auth, browserLocalPersistence);
  }
  return auth;
}
