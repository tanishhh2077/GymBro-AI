import type { Account } from '@/core/accountService';

export const GUEST_LIBRARY = 'gymbro-workouts';
const KEY = 'gymbro-ai:account';

/**
 * The account whose library this device opens. It is kept apart from the sign-in, so workouts open without a
 * connection and after a sign-in expires; only signing out or deleting the account removes it.
 */
export interface RememberedAccount extends Account {
  readonly namespace: string;
  /** Libraries on this device whose workouts may belong in this account: not asked about yet. */
  readonly ask: readonly string[];
  /** Libraries the person chose to leave out for now. */
  readonly left: readonly string[];
  /** The account is gone and its library on this device still has to be removed. */
  readonly erase?: true;
}
export const accountScope = (account: { namespace: string; id: string }) => `${account.namespace}:${account.id}`;
export const LIBRARY_PREFIX = 'gymbro-account:';
export const accountLibrary = (account: { namespace: string; id: string }) => LIBRARY_PREFIX + accountScope(account);

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 400;
const isTextList = (value: unknown): value is string[] => Array.isArray(value) && value.length <= 10 && value.every(isText);
let session: RememberedAccount | null = null;

export function readRememberedAccount(): RememberedAccount | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === null) return session;
    const value = JSON.parse(raw) as Partial<RememberedAccount> | null;
    if (!value || !isText(value.namespace) || !isText(value.id) || !isText(value.email) || !isTextList(value.ask) || !isTextList(value.left)) return null;
    return { namespace: value.namespace, id: value.id, email: value.email, ask: value.ask, left: value.left, ...(value.erase === true ? { erase: true } : {}) };
  } catch { return session; }
}
export function writeRememberedAccount(account: RememberedAccount | null): void {
  // Without device storage the choice lasts until the app closes; the stored sign-in then opens the account again.
  session = account;
  try {
    if (account) window.localStorage.setItem(KEY, JSON.stringify(account)); else window.localStorage.removeItem(KEY);
    session = null;
  } catch { /* Kept for this session. */ }
}
/** Calls back when another tab signs in, signs out or deletes the account. */
export function onRememberedAccountChange(receive: (account: RememberedAccount | null) => void): () => void {
  const listen = (event: StorageEvent) => { if (event.key === KEY || event.key === null) receive(readRememberedAccount()); };
  window.addEventListener('storage', listen);
  return () => window.removeEventListener('storage', listen);
}
