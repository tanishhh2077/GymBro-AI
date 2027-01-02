import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, expect, it, vi } from 'vitest';
import { createAccountService, SESSION_KEY } from '@/core/accountService';
import { createKeychainStorage, forgetStoredSignIn, MARK_KEY, signInStorage } from './signInStorage';

/** A keychain that outlives the app, and can refuse. */
function fakeKeychain(session?: string) {
  const state = { session, refuse: '' };
  const act = <T>(name: string, run: () => T) => vi.fn(async () => { await Promise.resolve(); if (state.refuse.includes(name)) throw new Error('FAILED'); return run(); });
  const save = vi.fn(async ({ session: next }: { session: string }) => { await Promise.resolve(); if (state.refuse.includes('save')) throw new Error('FAILED'); state.session = next; });
  return { state, save, read: act('read', () => state.session === undefined ? {} : { session: state.session }), remove: act('remove', () => { state.session = undefined; }) };
}
beforeEach(() => localStorage.clear());

it('moves a sign-in from an earlier version into the keychain, and keeps it over the next openings', async () => {
  localStorage.setItem(SESSION_KEY, 'old');
  const keychain = fakeKeychain();
  expect(await createKeychainStorage(keychain).getItem(SESSION_KEY)).toBe('old');
  expect(keychain.state.session).toBe('old');
  expect(JSON.stringify(localStorage)).not.toContain('old');
  expect(await createKeychainStorage(keychain).getItem(SESSION_KEY)).toBe('old');
});
it('keeps a new and a renewed sign-in only in the keychain', async () => {
  const keychain = fakeKeychain(), storage = createKeychainStorage(keychain);
  await storage.setItem(SESSION_KEY, 'first'); await storage.setItem(SESSION_KEY, 'renewed');
  expect(keychain.state.session).toBe('renewed');
  expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  expect(await storage.getItem(SESSION_KEY)).toBe('renewed');
});
it('removes what an earlier installation left behind, and opens signed out', async () => {
  const keychain = fakeKeychain('someone'), storage = createKeychainStorage(keychain);
  expect(await storage.getItem(SESSION_KEY)).toBeNull();
  expect(keychain.state.session).toBeUndefined();
  await storage.getItem(SESSION_KEY);
  expect(keychain.remove).toHaveBeenCalledTimes(1);
});
it('never uses what was left behind, also when it can not be removed', async () => {
  const keychain = fakeKeychain('someone'), storage = createKeychainStorage(keychain);
  keychain.state.refuse = 'remove';
  expect(await storage.getItem(SESSION_KEY)).toBeNull();
  keychain.state.refuse = '';
  expect(await storage.getItem(SESSION_KEY)).toBeNull();
  expect(keychain.state.session).toBeUndefined();
});
it('stays signed in with the newest sign-in when the keychain refuses a save, and moves it later', async () => {
  const keychain = fakeKeychain(), storage = createKeychainStorage(keychain);
  await storage.setItem(SESSION_KEY, 'first');
  keychain.state.refuse = 'save';
  await storage.setItem(SESSION_KEY, 'renewed');
  expect(await storage.getItem(SESSION_KEY)).toBe('renewed');
  keychain.state.refuse = '';
  expect(await createKeychainStorage(keychain).getItem(SESSION_KEY)).toBe('renewed');
  expect(keychain.state.session).toBe('renewed');
  expect(localStorage.getItem(SESSION_KEY)).toBeNull();
});
it('says so when the keychain can not be read, and loses nothing', async () => {
  const keychain = fakeKeychain(), storage = createKeychainStorage(keychain);
  await storage.setItem(SESSION_KEY, 'kept');
  keychain.state.refuse = 'read';
  const next = createKeychainStorage(keychain);
  await expect(next.getItem(SESSION_KEY)).rejects.toThrow();
  keychain.state.refuse = '';
  expect(await next.getItem(SESSION_KEY)).toBe('kept');
  // Once it was read, a refusal in the middle of a renewal changes nothing.
  keychain.state.refuse = 'read';
  expect(await next.getItem(SESSION_KEY)).toBe('kept');
  await next.removeItem(SESSION_KEY);
  expect(await next.getItem(SESSION_KEY)).toBeNull();
});
it('signs out also when the keychain refuses, in this and the next opening', async () => {
  const keychain = fakeKeychain(), storage = createKeychainStorage(keychain);
  await storage.setItem(SESSION_KEY, 'mine');
  keychain.state.refuse = 'remove';
  await storage.removeItem(SESSION_KEY);
  expect(await storage.getItem(SESSION_KEY)).toBeNull();
  keychain.state.refuse = '';
  expect(await createKeychainStorage(keychain).getItem(SESSION_KEY)).toBeNull();
  expect(keychain.state.session).toBeUndefined();
});
it('lets a sign-out win over a renewal still being saved, and a new sign-in over the sign-out', async () => {
  const keychain = fakeKeychain(), storage = createKeychainStorage(keychain);
  const renewal = storage.setItem(SESSION_KEY, 'renewed'), out = storage.removeItem(SESSION_KEY);
  await Promise.all([renewal, out]);
  expect(keychain.state.session).toBeUndefined();
  expect(await storage.getItem(SESSION_KEY)).toBeNull();
  await Promise.all([storage.removeItem(SESSION_KEY), storage.setItem(SESSION_KEY, 'next')]);
  expect(await storage.getItem(SESSION_KEY)).toBe('next');
});
it('opens signed out when the sign-out came while the keychain was being read', async () => {
  const keychain = fakeKeychain();
  await createKeychainStorage(keychain).setItem(SESSION_KEY, 'deleted');
  const storage = createKeychainStorage(keychain), opening = storage.getItem(SESSION_KEY);
  await Promise.resolve();
  const out = storage.removeItem(SESSION_KEY);
  expect(await opening).toBeNull();
  await out;
  expect(await storage.getItem(SESSION_KEY)).toBeNull();
});
it('does not mark an earlier installation’s sign-in as its own', async () => {
  const keychain = fakeKeychain('someone'), storage = createKeychainStorage(keychain);
  keychain.state.refuse = 'remove';
  await storage.setItem(SESSION_KEY, 'mine');
  expect(localStorage.getItem(MARK_KEY)).toBeNull();
  expect(await createKeychainStorage(keychain).getItem(SESSION_KEY)).toBe('mine');
  keychain.state.refuse = '';
  expect(await createKeychainStorage(keychain).getItem(SESSION_KEY)).toBe('mine');
  expect(keychain.state.session).toBe('mine');
});
it('leaves everything but the sign-in in web storage', async () => {
  const keychain = fakeKeychain(), storage = createKeychainStorage(keychain);
  await storage.setItem('other', '1');
  expect(localStorage.getItem('other')).toBe('1');
  expect(await storage.getItem('other')).toBe('1');
  await storage.removeItem('other');
  expect(localStorage.getItem('other')).toBeNull();
  expect(keychain.save).not.toHaveBeenCalled();
});
it('uses web storage on the web, as before', () => {
  expect(signInStorage()).toBeUndefined();
  localStorage.setItem(SESSION_KEY, '{}');
  forgetStoredSignIn();
  expect(localStorage.getItem(SESSION_KEY)).toBeNull();
});

// The real Supabase client on top: an existing sign-in opens, and signing out offline leaves nothing.
it('carries an existing Supabase sign-in over, and signs out offline', async () => {
  const user = { id: '00000000-0000-4000-8000-000000000001', email: 'a@example.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' };
  const session = { access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  const keychain = fakeKeychain(), storage = createKeychainStorage(keychain);
  const client = createClient('http://localhost:1', 'sb_publishable_test', {
    auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, storageKey: SESSION_KEY, storage },
    global: { fetch: async () => { throw new TypeError('offline'); } },
  });
  const service = createAccountService(client, 'localhost', () => { void storage.removeItem(SESSION_KEY); });
  expect(await service.getAccount()).toEqual({ id: user.id, email: user.email });
  expect(keychain.state.session).toContain('a.b.c');
  expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  expect(await service.getAccount()).not.toBeNull();
  await service.signOut();
  expect(await service.getAccount()).toBeNull();
  expect(keychain.state.session).toBeUndefined();
  expect(localStorage.getItem(MARK_KEY)).toBeNull();
});
it('treats a sign-in that can not be read as a wait, not as signed out', async () => {
  const client = { auth: { getSession: () => Promise.reject(new Error('FAILED')) } } as unknown as SupabaseClient;
  await expect(createAccountService(client, 'localhost').cloud('00000000-0000-4000-8000-000000000001').read()).rejects.toMatchObject({ problem: 'busy' });
});
