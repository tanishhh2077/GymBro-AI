import type { SupabaseClient, User } from '@supabase/supabase-js';
import { CLOUD_LIBRARY_BYTES, measureLibraryJson } from './librarySize';
import { emptyWorkoutData, WorkoutError } from './workouts';
import { CloudError, syncSnapshot, validateSharedSnapshot, type CloudProblem, type WorkoutCloud } from './workoutSync';

export interface Account { readonly id: string; readonly email: string }
export interface AccountConfiguration { readonly url: string; readonly key: string }
export interface AccountService {
  readonly namespace: string;
  getAccount: () => Promise<Account | null>;
  subscribe: (receive: (account: Account | null) => void) => () => void;
  sendCode: (email: string) => Promise<void>;
  verifyCode: (email: string, token: string) => Promise<Account>;
  /** Ends the sign-in on this device, also without a connection. */
  signOut: () => Promise<void>;
  /** Deletes the account and its synced library for good. The sign-in here is then useless; `signOut` ends it. */
  deleteAccount: (accountId: string) => Promise<void>;
  cloud: (accountId: string) => WorkoutCloud;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function fail(message: string): never { throw new WorkoutError('validation', message); }
function email(value: string): string {
  const clean = value.trim();
  if (clean.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) fail('Enter a valid email address.');
  return clean;
}
function account(user: Pick<User, 'id' | 'email'> | null | undefined): Account | null {
  if (!user) return null;
  if (!uuid.test(user.id) || !user.email) fail('The account session could not be opened. Sign in again.');
  return { id: user.id, email: email(user.email) };
}
const OFFLINE = 'Your workouts are saved on this device and will sync when you are back online.';
const TOO_MANY = 'Too many requests. Wait a minute before trying again.';
function check(error: unknown, message: string): void {
  if (!error) return;
  fail((error as { status?: number }).status === 429 ? TOO_MANY : message);
}
/** The SDK names a request that never reached the service, or met a gateway or server failure, retryable. */
const unreachable = (error: unknown) => (error as { name?: string } | null)?.name === 'AuthRetryableFetchError';
const refused = (problem: CloudProblem, message: string): never => { throw new CloudError(problem, message); };
/** PostgREST reports the HTTP status beside the error, and 0 when no response arrived. */
function checkCloud({ error, status }: { error: unknown; status?: number }, message: string): void {
  if (!error) return;
  const code = (error as { code?: string }).code, http = status ?? (error as { status?: number }).status;
  if (code === '40001') refused('stale', 'Another device saved first.');
  if (http === 429) refused('busy', TOO_MANY);
  if (http === 401) refused('signed-out', 'Your sign-in has expired. Sign in again to sync.');
  if (!http || http >= 500) refused('offline', message);
  refused('other', message);
}
export function accountConfiguration(env: Readonly<Record<string, unknown>>): AccountConfiguration | null {
  const url = env.VITE_SUPABASE_URL; const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url && !key) return null;
  if (typeof url !== 'string' || typeof key !== 'string') fail('Account setup needs a Supabase URL and publishable key.');
  let parsed: URL;
  try { parsed = new URL(url); } catch { return fail('Account setup needs a valid Supabase URL.'); }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') fail('Use the Supabase project origin as its URL.');
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname))) {
    fail('Use HTTPS for the Supabase service. Localhost HTTP is available for local development.');
  }
  let publicKey = key.startsWith('sb_publishable_');
  if (!publicKey) {
    try { publicKey = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'; }
    catch { /* An unsupported key is rejected below. */ }
  }
  if (!publicKey) fail('Use a Supabase publishable or legacy anon key. Keep secret and service-role keys on the server.');
  return { url: parsed.origin, key };
}

/** The signal stays attached while the SDK consumes the response body. */
export const deadlineFetch: typeof fetch = (input, init) => {
  const existing = init?.signal ?? (input instanceof Request ? input.signal : null);
  const deadline = AbortSignal.timeout(20_000);
  return fetch(input, { ...init, signal: existing ? AbortSignal.any([existing, deadline]) : deadline });
};
export const SESSION_KEY = 'gymbro-ai:sign-in';
/** Where a sign-in is kept between visits. */
export interface SignInStorage {
  readonly getItem: (key: string) => Promise<string | null>;
  readonly setItem: (key: string, value: string) => Promise<void>;
  readonly removeItem: (key: string) => Promise<void>;
}
/** Without `storage` the sign-in is kept in web storage. `forgetSession` removes it from wherever it is kept. */
export async function openAccountService(config: AccountConfiguration, forgetSession: () => void, storage?: SignInStorage): Promise<AccountService> {
  const { createClient } = await import('@supabase/supabase-js');
  return createAccountService(createClient(config.url, config.key, {
    auth: { persistSession: true, detectSessionInUrl: false, storageKey: SESSION_KEY, ...(storage && { storage }) },
    global: { fetch: deadlineFetch },
  }), new URL(config.url).host, forgetSession);
}
/** `forgetSession` removes the stored sign-in when the service cannot be reached to end it. */
export function createAccountService(client: SupabaseClient, namespace: string, forgetSession: () => void = () => {}): AccountService {
  async function getAccount(): Promise<Account | null> {
    const { data, error } = await client.auth.getSession();
    check(error, 'The saved sign-in could not be opened. Check your connection and try again.');
    return account(data.session?.user);
  }
  async function requireAccount(id: string) {
    // A keychain that can't be read for a moment is no sign-out.
    const { data, error } = await client.auth.getSession()
      .catch(() => refused('busy', 'Your sign-in could not be read just now. Sync will try again.'));
    if (error) {
      const status = (error as { status?: number }).status;
      refused(unreachable(error) ? 'offline' : status === 429 ? 'busy' : 'signed-out',
        unreachable(error) ? OFFLINE : status === 429 ? TOO_MANY : 'Your sign-in has expired. Sign in again to sync.');
    }
    if (!uuid.test(id) || account(data.session?.user)?.id !== id || !data.session?.access_token) {
      return refused('signed-out', 'You are signed out. Sign in again to sync.');
    }
    return data.session.access_token;
  }
  async function signOut() {
    // The SDK keeps the session when it cannot reach the service; the person still asked to be signed out here.
    try { if ((await client.auth.signOut({ scope: 'local' })).error) forgetSession(); }
    catch { forgetSession(); }
  }
  return {
    namespace, getAccount,
    subscribe: receive => {
      const { data } = client.auth.onAuthStateChange((_event, session) => receive(account(session?.user)));
      return () => data.subscription.unsubscribe();
    },
    sendCode: async value => {
      const { error } = await client.auth.signInWithOtp({ email: email(value), options: { shouldCreateUser: true } });
      check(error, 'The code could not be sent. Check your connection and try again.');
    },
    verifyCode: async (value, token) => {
      const cleanEmail = email(value);
      if (!/^\d{6,10}$/.test(token.trim())) fail('Enter the 6-digit code from your email.');
      const { data, error } = await client.auth.verifyOtp({ email: cleanEmail, token: token.trim(), type: 'email' });
      // The code was not checked when the service could not be reached. Requesting another replaces it and is rate
      // limited, so the advice is to try the same one again.
      if (unreachable(error)) fail('We could not check your code. Check your connection, then try the same code again.');
      check(error, 'That code did not work. Check it, or send a new one.');
      return account(data.user) ?? fail('The email code did not create a session. Request a new code.');
    },
    signOut,
    deleteAccount: async id => {
      const token = await requireAccount(id);
      checkCloud(await client.rpc('delete_account').setHeader('Authorization', `Bearer ${token}`),
        'We could not confirm the deletion. Check your connection and try again.');
    },
    cloud: id => ({
      read: async knownRevision => {
        const token = await requireAccount(id), message = 'Your synced workouts could not be opened. Sync will try again.';
        const select = async (columns: string) => {
          const response = await client.from('workout_libraries').select(columns).eq('user_id', id).maybeSingle()
            .setHeader('Authorization', `Bearer ${token}`);
          checkCloud(response, message);
          return response.data as unknown;
        };
        if (knownRevision !== undefined && ((await select('revision') as { revision?: unknown } | null)?.revision ?? 0) === knownRevision) return null;
        const data = await select('revision,data');
        await requireAccount(id);
        return data ? validateSharedSnapshot(data) : { revision: 0, data: emptyWorkoutData() };
      },
      write: async (expectedRevision, value) => {
        const payload = syncSnapshot(value);
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision === Number.MAX_SAFE_INTEGER) fail('The cloud revision is invalid.');
        // Only a library kept valid by the old character cap can reach this; say why instead of a server refusal.
        if (measureLibraryJson(JSON.stringify(payload)).cloudBytes > CLOUD_LIBRARY_BYTES) {
          refused('full', 'Your workout log is too large to sync. It is still saved on this device. Delete old workouts to make room.');
        }
        const token = await requireAccount(id), message = 'Your latest workouts could not be synced. Sync will try again.';
        const response = await client.rpc('save_workout_library', { expected_revision: expectedRevision, payload })
          .setHeader('Authorization', `Bearer ${token}`);
        checkCloud(response, message);
        await requireAccount(id);
        // Anything but the next revision means the save cannot be trusted; the next read shows what is stored.
        if (response.data !== expectedRevision + 1) refused('other', message);
        return expectedRevision + 1;
      },
    }),
  };
}
