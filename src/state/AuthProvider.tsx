import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getFirebaseAuth } from '../lib/firebase';

type AuthState = { status: 'loading' } | { status: 'signedOut' } | { status: 'signedIn'; user: User };

interface AuthContextValue {
  state: AuthState;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName?: string) => Promise<void>;
  /** Signs in with Google, creating the account on first use. */
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  /** Fresh Firebase ID token for API calls (refreshed automatically when near expiry). */
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** The person closed or replaced the Google window: not an error worth showing. */
export function isAuthCancellation(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  return code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled';
}

/** Firebase error codes → messages a person can act on. */
export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-login-credentials':
      return 'That email and password don’t match an account.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Sign in instead.';
    case 'auth/weak-password':
      return 'Choose a stronger password — at least 8 characters.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes, then try again.';
    case 'auth/network-request-failed':
      return 'Couldn’t reach the sign-in service. Check your connection.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method isn’t enabled for this Firebase project.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then try again.';
    case 'auth/account-exists-with-different-credential':
      return 'This email already has an account with a different sign-in method. Sign in with your email and password.';
    case 'auth/unauthorized-domain':
      return 'Google sign-in isn’t allowed on this domain yet. Add it under Firebase → Authentication → Settings → Authorized domains.';
    case 'auth/internal-error':
      return 'Google sign-in couldn’t finish. Please try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  useEffect(() => {
    const auth = getFirebaseAuth();
    return onAuthStateChanged(auth, (user) => setState(user ? { status: 'signedIn', user } : { status: 'signedOut' }));
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName?: string) => {
    const credential = await createUserWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
    if (displayName?.trim()) await updateProfile(credential.user, { displayName: displayName.trim() });
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    // Always show the account chooser, so people with several Google accounts can pick one.
    provider.setCustomParameters({ prompt: 'select_account' });
    // A popup rather than a redirect: redirects break in browsers that block third-party
    // storage when the app isn't served from the Firebase auth domain.
    await signInWithPopup(getFirebaseAuth(), provider);
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(getFirebaseAuth());
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
  }, []);

  const getIdToken = useCallback(async (forceRefresh = false) => {
    const user = getFirebaseAuth().currentUser;
    if (!user) throw new Error('Not signed in.');
    return user.getIdToken(forceRefresh);
  }, []);

  const value = useMemo(
    () => ({ state, signIn, signUp, signInWithGoogle, signOut, sendPasswordReset, getIdToken }),
    [state, signIn, signUp, signInWithGoogle, signOut, sendPasswordReset, getIdToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
