import { prepareNavigation, settleLoadingScreen } from './testNavigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Account, AccountService } from '@/core/accountService';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import type { SharedWorkoutSnapshot } from '@/core/workoutSync';
import { AccountRoot } from './AccountRoot';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement; let factory: IDBFactory;
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'synthetic@example.invalid' };
function service(initial: Account | null = null) {
  let current = initial; const listeners = new Set<(value: Account | null) => void>();
  let shared: SharedWorkoutSnapshot = { revision: 0, data: emptyWorkoutData() };
  const emit = (value: Account | null) => { current = value; listeners.forEach(callback => callback(value)); };
  const api: AccountService = { namespace: 'test', getAccount: async () => current,
    subscribe: callback => { listeners.add(callback); return () => { listeners.delete(callback); }; },
    sendCode: vi.fn(async () => {}), verifyCode: vi.fn(async () => { emit(user); return user; }),
    signOut: vi.fn(async () => { emit(null); }), cloud: () => ({
      read: async () => shared, write: vi.fn(async (revision, data) => {
        if (revision !== shared.revision) throw new Error('Preview sync again');
        shared = { revision: revision + 1, data }; return shared;
      }),
    }),
  };
  return { api, emit, listeners, cloud: () => shared, setCloud: (value: SharedWorkoutSnapshot) => { shared = value; } };
}
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  factory = new IDBFactory(); container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });
async function settle(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await act(async () => new Promise(resolve => setTimeout(resolve, 5)));
  expect(check()).toBe(true);
}
async function render(api: AccountService | null) {
  await act(async () => root.render(<AccountRoot loadService={async () => api} factory={factory} />));
  await settle(() => !!container.querySelector('h1'));
  await settle(() => [...document.querySelectorAll('button')].some(item =>
    ['Start workout', 'Resume workout'].includes(item.getAttribute('aria-label') ?? '') && !item.disabled));
}
function button(text: string) {
  const found = [...document.querySelectorAll('button')].find(item => item.getAttribute('aria-label') === text || item.textContent?.trim() === text);
  if (!found) throw new Error(`Missing button ${text}`); return found;
}
async function click(text: string) {
  const target = await prepareNavigation(text);
  if (target === null) return;
  await act(async () => button(target).click());
  await settleLoadingScreen();
}
async function fill(label: string, value: string) {
  const item = [...container.querySelectorAll('input')].find(input => input.getAttribute('aria-label') === label);
  expect(item).toBeDefined();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(item, value);
    item!.dispatchEvent(new Event('input', { bubbles: true })); });
}
it('keeps logging usable when accounts are unconfigured and explains setup in Account', async () => {
  await render(null); await settle(() => !button('Start workout').disabled);
  await click('Account and sync'); expect(container.textContent).toContain('Accounts are not configured');
  await click('Home'); expect(button('Start workout').disabled).toBe(false);
});
it('signs in with a code, opens a separate library and returns to the intact guest library', async () => {
  const guest = createWorkoutRepository(factory);
  await guest.save(0, { ...emptyWorkoutData(), active: { id: 'guest', name: 'Guest workout', unit: 'kg', startedAt: 1, finishedAt: null, exercises: [] } });
  const { api } = service(); await render(api); await click('Account and sync');
  await fill('Email address', user.email); await click('Send email code');
  await settle(() => container.textContent!.includes('Verify email code'));
  await fill('Email code', '123456'); await click('Verify email code');
  await settle(() => !![...document.querySelectorAll('button')].find(item => item.getAttribute('aria-label') === 'Start workout' && !item.disabled));
  expect(container.textContent).not.toContain('Guest workout');
  await act(async () => button('Settings').click());
  expect(document.body.textContent).toContain('Signed in');
  await click('Account and sync'); vi.spyOn(window, 'confirm').mockReturnValue(true); await click('Sign out');
  await settle(() => container.textContent!.includes('Guest workout'));
  expect((await guest.load()).active?.name).toBe('Guest workout');
});
it('says which library opened and focuses its heading after signing in and after signing out', async () => {
  // Each change of identity opens the other library on a fresh Workout screen; the pressed button goes with the
  // old screen, so nothing else would tell a screen reader user what happened or where focus is.
  const statusText = () => [...container.querySelectorAll('[role="status"]')].map(item => item.textContent).join(' | ');
  const { api } = service(); await render(api); await click('Account and sync');
  expect(statusText()).not.toContain('Signed in as');
  await fill('Email address', user.email); await click('Send email code');
  await settle(() => !!container.querySelector('input[aria-label="Email code"]'));
  await fill('Email code', '123456'); await click('Verify email code');
  await settle(() => statusText().includes(`Signed in as ${user.email}. This account's workout library is open.`));
  expect(document.activeElement).toBe(container.querySelector('main h1'));
  expect(document.activeElement?.textContent).toBe('Workout');
  await click('Account and sync'); vi.spyOn(window, 'confirm').mockReturnValue(true); await click('Sign out');
  await settle(() => statusText().includes('Signed out. The guest workout library is open.'));
  expect(document.activeElement).toBe(container.querySelector('main h1'));
  // Opening another screen clears the message, as it does every App notice.
  await click('Progress');
  expect(statusText()).not.toContain('Signed out.');
});
/** Stores a record that fails validation, so opening that library fails as a damaged one does. */
async function damage(name: string) {
  await new Promise<void>((resolve, reject) => {
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('library');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result; const transaction = database.transaction('library', 'readwrite');
      transaction.objectStore('library').put({ broken: true }, 'current');
      transaction.oncomplete = () => { database.close(); resolve(); }; transaction.onerror = () => reject(transaction.error);
    };
  });
}
it.each(['sign-in', 'sign-out'] as const)('says the library could not be opened after a %s and offers Reload', async step => {
  // The alert says the library could not be opened, so the arrival message must not say it is open, and focus goes to
  // Reload, the one control that can help, rather than to the heading of a screen that cannot be used.
  const statusText = () => [...container.querySelectorAll('[role="status"]')].map(item => item.textContent).join(' | ');
  const fake = service(step === 'sign-in' ? null : user);
  await damage(step === 'sign-in' ? `gymbro-account:test:${user.id}` : 'gymbro-workouts');
  await render(fake.api); await click('Account and sync');
  if (step === 'sign-in') {
    await fill('Email address', user.email); await click('Send email code');
    await settle(() => !!container.querySelector('input[aria-label="Email code"]'));
    await fill('Email code', '123456'); await click('Verify email code');
  } else { vi.spyOn(window, 'confirm').mockReturnValue(true); await click('Sign out'); }
  const message = step === 'sign-in' ? `Signed in as ${user.email}. This account's workout library could not be opened.`
    : 'Signed out. The guest workout library could not be opened.';
  await settle(() => statusText().includes(message));
  expect(statusText()).not.toContain('library is open');
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Saved workouts could not be opened');
  expect(document.activeElement).toBe(button('Reload saved workouts'));
});
it('opens the first library quietly, without moving focus or announcing a sign-in', async () => {
  const { api } = service(user); await render(api);
  expect([...container.querySelectorAll('[role="status"]')].some(item => item.textContent?.includes('Signed in as'))).toBe(false);
  expect(document.activeElement).toBe(document.body);
});
it('previews and explicitly copies guest records into the account before manual cloud sync', async () => {
  const guest = createWorkoutRepository(factory);
  await guest.save(0, { ...emptyWorkoutData(), routines: [{ id: 'r', name: 'Guest routine', unit: 'kg', exercises: [{ id: 'e', name: 'Bench press' }] }] });
  const fake = service(user); await render(fake.api); await click('Account and sync');
  await click('Preview guest copy'); await settle(() => container.textContent!.includes('Copy guest records'));
  expect(fake.cloud().revision).toBe(0);
  await click('Copy guest records'); await settle(() => container.textContent!.includes('Guest records copied'));
  expect((await createWorkoutRepository(factory, `gymbro-account:test:${user.id}`).load()).routines).toHaveLength(1);
  await click('Preview sync'); await settle(() => !!container.querySelector('[aria-label="Sync preview"]'));
  expect(fake.cloud().revision).toBe(0);
  await click('Confirm sync'); await settle(() => container.textContent!.includes('Sync complete'));
  expect(fake.cloud().data.routines).toHaveLength(1);
  expect((await guest.load()).routines).toHaveLength(1);
});
it('retains the account library and local logging after cloud reads fail', async () => {
  const fake = service(user); fake.api.cloud = () => ({ read: async () => { throw new Error('Connection unavailable'); }, write: vi.fn() });
  await render(fake.api); await click('Account and sync'); await click('Preview sync');
  await settle(() => container.textContent!.includes('Connection unavailable'));
  await click('Home'); expect(button('Start workout').disabled).toBe(false);
});
it('switches authenticated identities without displaying another account library', async () => {
  const fake = service(user); await render(fake.api);
  await act(async () => fake.emit({ ...user, id: '22222222-2222-4222-8222-222222222222' }));
  await settle(() => !button('Start workout').disabled);
  await act(async () => root.unmount());
  expect(fake.listeners.size).toBe(0);
  root = createRoot(container);
});
it('shows a failed code request and keeps the guest account usable', async () => {
  const fake = service(); fake.api.sendCode = async () => { throw new Error('Wait before requesting another code'); };
  await render(fake.api); await click('Account and sync'); await fill('Email address', user.email); await click('Send email code');
  await settle(() => container.textContent!.includes('Wait before requesting another code'));
  expect(button('Send email code').disabled).toBe(false);
});
it('shows both versions of a conflict and requires a deliberate selection before uploading', async () => {
  const fake = service(user);
  const routine = { id: 'r', name: 'Device plan', unit: 'kg' as const, exercises: [{ id: 'e', name: 'Bench press' }] };
  await createWorkoutRepository(factory, `gymbro-account:test:${user.id}`).save(0, { ...emptyWorkoutData(), routines: [routine] });
  fake.setCloud({ revision: 1, data: { ...emptyWorkoutData(), routines: [{ ...routine, name: 'Cloud plan' }] } });
  await render(fake.api); await click('Account and sync'); await click('Preview sync');
  await settle(() => !!container.querySelector('input[type="radio"]'));
  expect(container.textContent).toContain('Device plan'); expect(container.textContent).toContain('Cloud plan');
  expect(button('Confirm sync').disabled).toBe(true);
  await act(async () => (container.querySelector('input[value="cloud"]') as HTMLInputElement).click());
  expect(button('Confirm sync').disabled).toBe(false); await click('Confirm sync');
  await settle(() => container.textContent!.includes('Sync complete'));
  expect((await createWorkoutRepository(factory, `gymbro-account:test:${user.id}`).load()).routines?.[0].name).toBe('Cloud plan');
});
it('does not restore an older identity over a more recent auth event', async () => {
  const fake = service(user); let finish!: (value: Account | null) => void;
  fake.api.getAccount = () => new Promise(resolve => { finish = resolve; });
  await act(async () => root.render(<AccountRoot loadService={async () => fake.api} factory={factory} />));
  const other = { id: '22222222-2222-4222-8222-222222222222', email: 'other@example.invalid' };
  await act(async () => { fake.emit(other); finish(user); });
  await settle(() => !!container.querySelector('h1'));
  await click('Account and sync');
  expect(container.textContent).toContain(other.email);
  await settle(() => !!container.querySelector('button'));
});
it('offers full reload recovery after failed service initialization and keeps guest fallback explicit', async () => {
  await act(async () => root.render(<AccountRoot loadService={async () => { throw new Error('chunk load failed'); }} factory={factory} />));
  await settle(() => container.textContent!.includes('Sign-in could not be opened'));
  expect(button('Reload app')).toBeDefined();
  await click('Continue as guest'); await settle(() => !!container.querySelector('h1'));
  await settle(() => !button('Start workout').disabled);
});
it.each(['account', 'guest'] as const)('keeps a newer %s event usable when the initial session lookup later fails', async mode => {
  const fake = service(user);
  let rejectLookup!: (reason: Error) => void;
  fake.api.getAccount = () => new Promise((_resolve, reject) => { rejectLookup = reject; });
  const current = mode === 'account' ? user : null;
  const repository = createWorkoutRepository(factory, current ? `gymbro-account:test:${current.id}` : 'gymbro-workouts');
  await repository.save(0, { ...emptyWorkoutData(), active: {
    id: 'current', name: `${mode} saved workout`, unit: 'kg', startedAt: 1, finishedAt: null, exercises: [],
  } });
  await act(async () => root.render(<AccountRoot loadService={async () => fake.api} factory={factory} />));
  await act(async () => fake.emit(current));
  await settle(() => container.textContent!.includes(`${mode} saved workout`));
  await click('Account and sync');

  await act(async () => rejectLookup(new Error('Initial session request failed')));

  expect(container.textContent).not.toContain('Sign-in could not be opened');
  expect(container.querySelector('h1')?.textContent).toBe('Account and sync');
  expect(container.textContent).toContain(current ? current.email : 'Send email code');
  await click('Home');
  expect(button('Resume workout').disabled).toBe(false);
  expect(container.textContent).toContain(`${mode} saved workout`);
  expect((await repository.load()).active?.name).toBe(`${mode} saved workout`);
  expect(fake.listeners.size).toBe(1);
});

it('keeps a session event delivered during subscription ahead of the initial snapshot', async () => {
  const fake = service();
  const subscribe = fake.api.subscribe;
  fake.api.subscribe = callback => { const release = subscribe(callback); callback(user); return release; };
  await render(fake.api);
  await click('Account and sync');
  expect(container.textContent).toContain(user.email);
  expect(container.textContent).not.toContain('Send email code');
});

it('offers guest recovery when the initial session lookup fails before any event', async () => {
  const fake = service();
  fake.api.getAccount = async () => { throw new Error('Session unavailable'); };
  await act(async () => root.render(<AccountRoot loadService={async () => fake.api} factory={factory} />));
  expect(container.textContent).toContain('Sign-in could not be opened');
  await click('Continue as guest');
  await settle(() => !!container.querySelector('h1'));
  await settle(() => !button('Start workout').disabled);
  expect(fake.listeners.size).toBe(0);
  await act(async () => fake.emit(user));
  await click('Account and sync');
  expect(container.textContent).toContain('Accounts are not configured');
});
it('uses the existing themed, phone-sized input treatment for email and code', async () => {
  const fake = service(); await render(fake.api); await click('Account and sync');
  const email = container.querySelector('input[aria-label="Email address"]')!;
  expect(email.classList.contains('bg-ink-900')).toBe(true);
  expect(email.classList.contains('text-base')).toBe(true);
  await fill('Email address', user.email); await click('Send email code');
  await settle(() => !!container.querySelector('input[aria-label="Email code"]'));
  expect(container.querySelector('input[aria-label="Email code"]')!.className).toBe(email.className);
});
