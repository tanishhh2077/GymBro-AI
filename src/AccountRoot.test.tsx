import { prepareNavigation, settleLoadingScreen } from './testNavigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Account, AccountService } from '@/core/accountService';
import { emptyWorkoutData } from '@/core/workouts';
import { CloudError, type SharedWorkoutSnapshot } from '@/core/workoutSync';
import { readRememberedAccount, writeRememberedAccount } from '@/store/rememberedAccount';
import { useSessionStore } from '@/store/useSessionStore';
import { createWorkoutRepository } from '@/store/workoutRepository';
import type { WorkoutData } from '@/types/workout';
import { AccountRoot } from './AccountRoot';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement; let factory: IDBFactory;
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'synthetic@example.invalid' };
const other = { id: '22222222-2222-4222-8222-222222222222', email: 'other@example.invalid' };
const libraryOf = (id: string) => `gymbro-account:test:${id}`;
const routine = (name: string): WorkoutData => ({ ...emptyWorkoutData(), routines: [{ id: 'r', name, unit: 'kg', exercises: [{ id: 'e', name: 'Bench press' }] }] });

function service(initial: Account | null = null) {
  let current = initial; const listeners = new Set<(value: Account | null) => void>();
  let shared: SharedWorkoutSnapshot = { revision: 0, data: emptyWorkoutData() };
  const emit = (value: Account | null) => { current = value; listeners.forEach(callback => callback(value)); };
  const api: AccountService = { namespace: 'test', getAccount: vi.fn(async () => current),
    subscribe: callback => { listeners.add(callback); return () => { listeners.delete(callback); }; },
    sendCode: vi.fn(async () => {}), verifyCode: vi.fn(async () => { emit(user); return user; }),
    signOut: vi.fn(async () => { emit(null); }), deleteAccount: vi.fn(async () => { emit(null); }),
    cloud: id => ({
      read: async known => {
        if (current?.id !== id) throw new CloudError('signed-out', 'You are signed out. Sign in again to sync.');
        return known === shared.revision ? null : shared;
      },
      write: async (revision, data) => {
        if (revision !== shared.revision) throw new CloudError('stale', 'Another device saved first.');
        shared = { revision: revision + 1, data }; return shared.revision;
      },
    }),
  };
  return { api, emit, listeners, cloud: () => shared, setCloud: (value: SharedWorkoutSnapshot) => { shared = value; } };
}
beforeEach(() => {
  localStorage.clear(); writeRememberedAccount(null);
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  factory = new IDBFactory(); container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });
async function settle(check: () => boolean | Promise<boolean>) {
  let met = await check();
  for (let i = 0; i < 200 && !met; i++) { await act(async () => new Promise(resolve => setTimeout(resolve, 5))); met = await check(); }
  if (!met) throw new Error(`Never settled. The page says: ${document.body.textContent}`);
}
const says = (text: string) => settle(() => document.body.textContent!.includes(text));
const find = (text: string) => [...document.querySelectorAll('button')].find(item => item.getAttribute('aria-label') === text || item.textContent?.trim() === text);
const mount = (api: AccountService | null) => act(async () => root.render(<AccountRoot loadService={async () => api} factory={factory} />));
const homeIsOpen = () => settle(() => [find('Lift'), find('Resume workout')].some(item => item && !item.disabled));
async function click(text: string) {
  const target = await prepareNavigation(text);
  if (target === null) return;
  const found = find(target);
  if (!found) throw new Error(`Missing button ${target}`);
  await act(async () => found.click());
  await settleLoadingScreen();
}
async function confirmIn(text: string) {
  const found = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(item => item.textContent === text)!;
  await act(async () => found.click());
}
async function fill(label: string, value: string) {
  const item = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(item, value);
    item.dispatchEvent(new Event('input', { bubbles: true })); });
}
async function signUp() {
  await says('Sign up');
  await click('Continue with email'); await fill('Email', user.email); await click('Send code');
  await says('Enter the code'); await fill('6-digit code', '123456'); await click('Continue');
}
const saved = async (name: string) => createWorkoutRepository(factory, name).load();

it('opens the library on this device, without an account page, in a build that has no account service', async () => {
  await createWorkoutRepository(factory).save(0, routine('Local plan'));
  await mount(null); await homeIsOpen();
  await act(async () => find('Settings')!.click());
  expect(find('Account')).toBeUndefined();
  expect(document.body.textContent).toContain('Backup and restore');
});
it('starts at sign-up and opens Home after the emailed code, with its heading focused', async () => {
  const { api } = service(); await mount(api);
  await signUp(); await homeIsOpen();
  await says(`Signed in as ${user.email}.`);
  expect(document.activeElement).toBe(container.querySelector('main h1'));
  expect(readRememberedAccount()).toMatchObject({ id: user.id, ask: [], left: [] });
});
it('offers workouts saved before the sign-in once, moves them into the account and syncs them', async () => {
  await createWorkoutRepository(factory).save(0, routine('Old plan'));
  const fake = service(); await mount(fake.api);
  await signUp(); await says('Keep these workouts?');
  expect(container.textContent).toContain('1 routine was saved here before you signed in.');
  expect(fake.cloud().revision).toBe(0);
  await click('Add to my account'); await homeIsOpen();
  await settle(() => fake.cloud().data.routines?.length === 1);
  expect((await saved(libraryOf(user.id))).routines?.[0].name).toBe('Old plan');
  expect((await saved('gymbro-workouts')).routines ?? []).toHaveLength(0);
});
it('leaves declined workouts out of the account and offers them again on the account page', async () => {
  await createWorkoutRepository(factory).save(0, routine('Someone else'));
  const fake = service(); await mount(fake.api);
  await signUp(); await says('Keep these workouts?'); await click('Not now'); await homeIsOpen();
  await settle(() => !fake.cloud().data.routines);
  expect((await saved('gymbro-workouts')).routines).toHaveLength(1);
  await click('Account'); await click('Add earlier workoutsSaved here before you signed in'); await says('Keep these workouts?');
  await click('Add to my account'); await homeIsOpen(); await says('Your workouts are in your account.');
  expect((await saved(libraryOf(user.id))).routines).toHaveLength(1);
});
it('opens the remembered account while the service cannot be reached, and says so on the account page', async () => {
  writeRememberedAccount({ ...user, namespace: 'test', ask: [], left: [] });
  await createWorkoutRepository(factory, libraryOf(user.id)).save(0, routine('My plan'));
  await act(async () => root.render(<AccountRoot loadService={async () => { throw new Error('offline'); }} factory={factory} />));
  await homeIsOpen();
  await click('Account'); await says('Waiting to sync');
  expect(container.textContent).toContain(user.email);
});
it('keeps the library open when the sign-in is lost, and continues after signing in again', async () => {
  const fake = service(user); await mount(fake.api); await homeIsOpen();
  await act(async () => fake.emit(null));
  expect(find('Lift')).toBeDefined();
  await click('Account'); await settle(() => !!find('Sync now') && !find('Sync now')!.disabled); await click('Sync now');
  await says('Sign in again to sync');
  await click('Email me a code');
  await act(async () => { const item = container.querySelector('input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(item, '123456'); item.dispatchEvent(new Event('input', { bubbles: true })); });
  await click('Sign in'); await says('Synced at');
});
it('signs out to the first screen, clears the open clip and keeps the library for the next sign-in', async () => {
  await createWorkoutRepository(factory, libraryOf(user.id)).save(0, routine('My plan'));
  const fake = service(user); await mount(fake.api); await homeIsOpen();
  const reset = vi.spyOn(useSessionStore.getState(), 'reset');
  await click('Account'); await click('Sign out'); await confirmIn('Sign out');
  await says('You are signed out.'); await says('Sign up');
  expect(reset).toHaveBeenCalled();
  expect(readRememberedAccount()).toBeNull();
  expect((await saved(libraryOf(user.id))).routines).toHaveLength(1);
});
it('never offers one person\'s library to the next person on the device', async () => {
  await createWorkoutRepository(factory, libraryOf(user.id)).save(0, routine('My plan'));
  const fake = service(user); await mount(fake.api); await homeIsOpen();
  fake.setCloud({ revision: 0, data: emptyWorkoutData() });
  await act(async () => fake.emit(other)); await homeIsOpen();
  expect(readRememberedAccount()).toMatchObject({ id: other.id, ask: [], left: [] });
  expect((await saved(libraryOf(other.id))).routines ?? []).toHaveLength(0);
});
it('offers the old library when the same address has a new account', async () => {
  await createWorkoutRepository(factory, libraryOf(user.id)).save(0, routine('My plan'));
  const fake = service(user); await mount(fake.api); await homeIsOpen();
  await act(async () => fake.emit({ ...other, email: user.email }));
  await says('Keep these workouts?');
});
it('offers workouts left behind by a deleted account after signing out and signing up again with the same address', async () => {
  await createWorkoutRepository(factory, libraryOf(user.id)).save(0, routine('My plan'));
  const fake = service(user); await mount(fake.api); await homeIsOpen();
  await click('Account'); await click('Sign out'); await confirmIn('Sign out'); await says('Sign up');
  // Another person on this device is never offered them.
  fake.setCloud({ revision: 0, data: emptyWorkoutData() });
  await act(async () => fake.emit(other)); await homeIsOpen();
  await click('Account'); await click('Sign out'); await confirmIn('Sign out'); await says('Sign up');
  await act(async () => fake.emit({ id: '33333333-3333-4333-8333-333333333333', email: user.email.toUpperCase() }));
  await says('Keep these workouts?'); await click('Add to my account'); await homeIsOpen();
  expect((await saved(libraryOf('33333333-3333-4333-8333-333333333333'))).routines?.[0].name).toBe('My plan');
  expect(localStorage.getItem('gymbro-ai:known-libraries')).not.toContain('@');
});
it('sends what is still waiting before it signs out', async () => {
  await createWorkoutRepository(factory, libraryOf(user.id)).save(0, routine('Last plan'));
  const fake = service(user), { cloud } = fake.api; let online = false;
  fake.api.cloud = id => ({ ...cloud(id), read: async known => { if (!online) throw new CloudError('offline', 'No connection.'); return cloud(id).read(known); } });
  await mount(fake.api); await homeIsOpen(); await click('Account'); await says('Waiting to sync');
  online = true; expect(fake.cloud().revision).toBe(0);
  await click('Sign out'); await confirmIn('Sign out'); await says('You are signed out.');
  expect(fake.cloud().data.routines?.[0].name).toBe('Last plan');
});
it('says so when workouts saved before the sign-in cannot be read, and leaves them in place', async () => {
  await createWorkoutRepository(factory).save(0, routine('Old plan'));
  const database = await new Promise<IDBDatabase>((resolve, reject) => { const open = factory.open('gymbro-workouts'); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
  const put = (value: unknown) => new Promise<void>((resolve, reject) => { const tx = database.transaction('library', 'readwrite'); tx.objectStore('library').put(value, 'current'); tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error); });
  await put({ broken: true });
  const fake = service(); await mount(fake.api); await signUp(); await says('Some workouts can’t be opened');
  // Repaired, for example by an app update, they are offered as usual.
  await put(routine('Old plan')); database.close();
  await click('Try again'); await says('Keep these workouts?'); await click('Not now'); await homeIsOpen();
  expect(readRememberedAccount()).toMatchObject({ left: ['gymbro-workouts'] });
});
it('deletes the account and everything this device holds for it', async () => {
  await createWorkoutRepository(factory, libraryOf(user.id)).save(0, routine('My plan'));
  const fake = service(user); await mount(fake.api); await homeIsOpen();
  await click('Account'); await click('Delete account'); await confirmIn('Delete');
  await says('Your account was deleted.');
  expect(fake.api.deleteAccount).toHaveBeenCalledWith(user.id);
  expect(readRememberedAccount()).toBeNull();
  expect((await factory.databases()).map(item => item.name)).not.toContain(libraryOf(user.id));
});
it('marks the deletion before ending the sign-in, so closing the app in between cannot reopen the account', async () => {
  const fake = service(user); fake.api.signOut = vi.fn(() => new Promise<void>(() => {}));
  await mount(fake.api); await homeIsOpen();
  await click('Account'); await click('Delete account'); await confirmIn('Delete');
  await settle(() => readRememberedAccount()?.erase === true);
});
it('finishes a deletion that the app closed on', async () => {
  localStorage.setItem('gymbro-ai:sign-in', '{}');
  await createWorkoutRepository(factory, libraryOf(user.id)).save(0, routine('My plan'));
  writeRememberedAccount({ ...user, namespace: 'test', ask: [], left: [], erase: true });
  await mount(service(user).api); await says('Your account was deleted.');
  expect(localStorage.getItem('gymbro-ai:sign-in')).toBeNull();
  expect((await factory.databases()).map(item => item.name)).not.toContain(libraryOf(user.id));
});
it('names a workout that sync closed because a newer one is open here', async () => {
  const active = (id: string, name: string, startedAt: number) => ({ id, name, unit: 'kg' as const, startedAt, finishedAt: null,
    exercises: [{ id: `${id}-e`, name: 'Row', sets: [{ id: `${id}-s`, reps: 5, weight: 50 }] }] });
  await createWorkoutRepository(factory, libraryOf(user.id)).save(0, { ...emptyWorkoutData(), active: active('here', 'Today', 2_000) });
  const fake = service(user); fake.setCloud({ revision: 1, data: { ...emptyWorkoutData(), active: active('there', 'Yesterday', 1_000) } });
  await mount(fake.api);
  await says('“Yesterday” was still open on another device. It is now in History.');
});
it('explains a sign-in service that cannot be opened and tries again', async () => {
  const fake = service(); let failures = 1;
  const load = async () => { if (failures-- > 0) throw new Error('chunk load failed'); return fake.api; };
  await act(async () => root.render(<AccountRoot loadService={load} factory={factory} />));
  await says('Sign-in could not be opened.');
  await click('Try again'); await says('Sign up');
});
it('does not restore an older identity over a more recent auth event', async () => {
  const fake = service(user); let finish!: (value: Account | null) => void;
  fake.api.getAccount = () => new Promise(resolve => { finish = resolve; });
  await mount(fake.api);
  await act(async () => { fake.emit(other); finish(user); });
  await homeIsOpen();
  expect(readRememberedAccount()?.id).toBe(other.id);
  await act(async () => root.unmount());
  expect(fake.listeners.size).toBe(0);
  root = createRoot(container);
});
