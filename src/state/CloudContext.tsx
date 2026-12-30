import type { User } from 'firebase/auth';
import { createContext, useContext, type ReactNode } from 'react';
import type { ApiRepository } from '../data/apiRepository';

interface CloudValue {
  user: User;
  repository: ApiRepository;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
}

const CloudContext = createContext<CloudValue | null>(null);

export function CloudProvider({ value, children }: { value: CloudValue; children: ReactNode }) {
  return <CloudContext.Provider value={value}>{children}</CloudContext.Provider>;
}

/** The signed-in user and their server-backed repository. */
export function useCloud(): CloudValue {
  const ctx = useContext(CloudContext);
  if (!ctx) throw new Error('useCloud must be used inside CloudProvider');
  return ctx;
}
