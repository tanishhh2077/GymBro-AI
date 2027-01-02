import type { Account } from '@/core/accountService';
import { Sha256 } from '@/core/sha256';

export const GUEST_LIBRARY = 'gymbro-workouts';
const KEY = 'gymbro-ai:account';
const KNOWN = 'gymbro-ai:known-libraries';
/** The most libraries asked about in one go; a list also holds the one from before signing in. */
const MOST_KNOWN = 9;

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

/**
 * Which libraries on this device belong to which address. Signing out forgets the account, and a deleted account that is
 * made again has another ID, so without this list its workouts would stay on the device where nobody could open them.
 * The address is kept as a hash, because it outlives the sign-in.
 */
function readKnown(): Map<string, readonly string[]> {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(KNOWN) ?? '{}');
    return new Map(value && typeof value === 'object' ? Object.entries(value).filter((entry): entry is [string, string[]] => isTextList(entry[1])) : []);
  } catch { return new Map(); }
}
function writeKnown(known: ReadonlyMap<string, readonly string[]>) {
  try { window.localStorage.setItem(KNOWN, JSON.stringify(Object.fromEntries([...known].filter(([, names]) => names.length)))); } catch { /* Only offering it later is lost. */ }
}
const ownerOf = (email: string) => Array.from(new Sha256().update(new TextEncoder().encode(email.trim().toLowerCase())).digest().slice(0, 16),
  byte => byte.toString(16).padStart(2, '0')).join('');
function noteLibraries(account: RememberedAccount) {
  const own = accountLibrary(account), all = readKnown(), owner = ownerOf(account.email);
  // An account that changed its address takes its library along: the next person with the old one must not be offered it.
  const moved = [...all].some(([other, names]) => other !== owner && names.includes(own));
  const known = moved ? new Map([...all].map(([other, names]) => [other, other === owner ? names : names.filter(name => name !== own)])) : all;
  const before = known.get(owner) ?? [];
  const names = [...new Set([...before, ...account.ask, ...account.left, own])].filter(name => name !== GUEST_LIBRARY).slice(-MOST_KNOWN);
  if (moved || names.length !== before.length || names.some(name => !before.includes(name))) writeKnown(known.set(owner, names));
}
/** The libraries of earlier accounts with this address that are still on this device. */
export function earlierLibraries(account: { namespace: string; id: string; email: string }): readonly string[] {
  return (readKnown().get(ownerOf(account.email)) ?? []).filter(name => name !== accountLibrary(account)).slice(-MOST_KNOWN);
}
export function forgetLibrary(libraryName: string): void {
  const known = readKnown();
  if ([...known.values()].some(names => names.includes(libraryName))) writeKnown(new Map([...known].map(([owner, names]) => [owner, names.filter(name => name !== libraryName)])));
}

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
  const before = readRememberedAccount();
  // An account being erased takes its libraries with it.
  if (before && !before.erase && (!account || accountLibrary(before) !== accountLibrary(account))) noteLibraries(before);
  if (account && !account.erase) noteLibraries(account);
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
