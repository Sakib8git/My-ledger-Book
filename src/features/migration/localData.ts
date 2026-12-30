import { STORAGE_KEY } from '../../data/localStorageRepository';
import { normalizeData } from '../../data/schema';
import { countRecords, missingRecords, type MergeResult } from '../../domain/merge';
import type { FinanceData } from '../../domain/types';
import type { ApiRepository } from '../../data/apiRepository';

/**
 * Data saved in this browser before accounts existed (localStorage), and its safe
 * migration into the signed-in account:
 *
 *   1. back up the raw local copy under a timestamped key,
 *   2. import it (merged by id / natural key — re-running never duplicates),
 *   3. re-read the account and verify every local record is there,
 *   4. only then mark it verified. The local copy is never deleted automatically.
 */

export interface LocalLedger {
  raw: string;
  data: FinanceData;
  records: number;
}

export type ImportStatus =
  | { state: 'verified'; at: string; backupKey: string; added: MergeResult['added'] }
  | { state: 'dismissed'; at: string };

const statusKey = (uid: string) => `ledger-book:import-status:${uid}`;
/** The account that imported this browser's data. Other accounts are never offered it. */
const OWNER_KEY = 'ledger-book:import-owner';

export function importedByAnotherAccount(uid: string): boolean {
  const owner = window.localStorage.getItem(OWNER_KEY);
  return owner !== null && owner !== uid;
}

export function readLocalLedger(): LocalLedger | null {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const data = normalizeData(JSON.parse(raw));
    const records = countRecords(data);
    return records > 0 ? { raw, data, records } : null;
  } catch {
    return null;
  }
}

export function getImportStatus(uid: string): ImportStatus | null {
  try {
    const raw = window.localStorage.getItem(statusKey(uid));
    return raw ? (JSON.parse(raw) as ImportStatus) : null;
  } catch {
    return null;
  }
}

export function setImportStatus(uid: string, status: ImportStatus): void {
  window.localStorage.setItem(statusKey(uid), JSON.stringify(status));
}

export function clearImportStatus(uid: string): void {
  window.localStorage.removeItem(statusKey(uid));
}

export class ImportVerificationError extends Error {
  constructor(readonly missing: string[]) {
    super(`${missing.length} record(s) could not be confirmed in your account. Your local data is untouched.`);
  }
}

export async function importLocalLedger(uid: string, local: LocalLedger, repository: ApiRepository): Promise<ImportStatus> {
  const backupKey = `ledger-book:backup-before-import:${Date.now()}`;
  window.localStorage.setItem(backupKey, local.raw);

  const { added } = await repository.importLocal(local.data);
  const server = await repository.fetchLatest();
  const missing = server ? missingRecords(local.data, server) : ['all'];
  if (missing.length) throw new ImportVerificationError(missing);

  const status: ImportStatus = { state: 'verified', at: new Date().toISOString(), backupKey, added };
  setImportStatus(uid, status);
  window.localStorage.setItem(OWNER_KEY, uid);
  return status;
}

/** Removes the pre-account local copy and its backups (only offered once verified). */
export function deleteLocalLedger(): number {
  const keys = Object.keys(window.localStorage).filter(
    (k) => k === STORAGE_KEY || k === OWNER_KEY || k.startsWith(`${STORAGE_KEY}:`) || k.startsWith('ledger-book:backup-before-import:'),
  );
  keys.forEach((k) => window.localStorage.removeItem(k));
  return keys.length;
}

export function downloadLocalBackup(local: LocalLedger): void {
  const blob = new Blob([local.raw], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ledger-book-browser-data-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
