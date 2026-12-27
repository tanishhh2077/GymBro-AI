import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AccountService } from '@/core/accountService';
import { emptyWorkoutData } from '@/core/workouts';
import type { WorkoutCloud } from '@/core/workoutSync';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { emulateChromiumDisabledBlur, nextFocusFixup } from '@/testFocus';
import { AccountPanel } from './AccountPanel';

// The panel disables the pressed button for the whole network request, which only the panel tracks (the workout store
// is not saving). Chromium, emulated here, drops focus to the page body once that button is disabled; measured on
// 2026-12-25 in Chromium on port 4185 with synthetic Supabase responses, focus stayed on the body after each action.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
const account = { id: 'a', email: 'lifter@example.test' };

beforeEach(async () => {
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  emulateChromiumDisabledBlur();
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

function button(label: string) {
  const found = [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
}
/** A request that stays open until released, as a phone's network request does across several frames. */
function gate() {
  let release: () => void = () => {};
  const open = new Promise<void>(resolve => { release = resolve; });
  return { open, release };
}
function service(cloud: WorkoutCloud, overrides: Partial<AccountService> = {}): AccountService {
  return { namespace: 'test', getAccount: async () => null, subscribe: () => () => {}, sendCode: async () => {},
    verifyCode: async () => account, signOut: async () => {}, cloud: () => cloud, ...overrides };
}
async function settle() { for (let index = 0; index < 5; index++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); }
/** Presses a button from the keyboard, lets Chromium drop focus while the request is open, then finishes it. */
async function press(label: string, request: { release: () => void }) {
  await act(async () => { const target = button(label); target.focus(); target.click(); });
  await act(nextFocusFixup);
  expect(document.activeElement).toBe(document.body);
  request.release();
  await settle();
}

it.each([
  ['Preview sync', 'resolves'],
  ['Preview sync', 'fails'],
] as const)('returns focus to %s after its request %s', async (label, outcome) => {
  const request = gate();
  const cloud: WorkoutCloud = { read: async () => {
    await request.open;
    if (outcome === 'fails') throw new Error('Cloud workouts could not be opened.');
    return { revision: 0, data: emptyWorkoutData() };
  }, write: vi.fn() };
  await act(async () => root.render(<AccountPanel service={service(cloud)} account={account} store={store}
    guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await press(label, request);
  expect(container.textContent).toContain(outcome === 'fails' ? 'Cloud workouts could not be opened.' : 'Sync preview ready.');
  expect(document.activeElement).toBe(button(label));
});

it('returns focus to Preview guest copy once the guest library has been read', async () => {
  const request = gate();
  const guest = createWorkoutRepository(new IDBFactory(), 'guest');
  const load = guest.load;
  vi.spyOn(guest, 'load').mockImplementation(async () => { await request.open; return load(); });
  await act(async () => root.render(<AccountPanel service={service({ read: vi.fn(), write: vi.fn() })} account={account}
    store={store} guest={guest} />));
  await press('Preview guest copy', request);
  expect(container.textContent).toContain('Guest copy preview ready.');
  expect(document.activeElement).toBe(button('Preview guest copy'));
});

it.each(['Send email code', 'Verify email code'] as const)('returns focus to %s after a refused request', async label => {
  const request = gate();
  const refuse = async () => { await request.open; throw new Error('The request was refused.'); };
  const accounts = service({ read: vi.fn(), write: vi.fn() }, label === 'Send email code' ? { sendCode: refuse } : { verifyCode: refuse });
  await act(async () => root.render(<AccountPanel service={accounts} account={null} store={store}
    guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  const email = container.querySelector<HTMLInputElement>('input[type="email"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(email, account.email);
    email.dispatchEvent(new Event('input', { bubbles: true }));
  });
  if (label === 'Verify email code') {
    await act(async () => button('Send email code').click()); await settle();
    const code = container.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(code, '123456');
      code.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  await press(label, request);
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('The request was refused.');
  expect(document.activeElement).toBe(button(label));
});

it('moves focus once, to the code field, when an email code is sent', async () => {
  // The pressed Send email code button survives the request as Verify email code. Focusing it first and then the code
  // field would have a phone screen reader start to say "Verify email code, button".
  const request = gate();
  const accounts = service({ read: vi.fn(), write: vi.fn() }, { sendCode: async () => { await request.open; } });
  await act(async () => root.render(<AccountPanel service={accounts} account={null} store={store}
    guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  const email = container.querySelector<HTMLInputElement>('input[type="email"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(email, account.email);
    email.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const focused: string[] = [];
  const record = (event: FocusEvent) => focused.push((event.target as HTMLElement).getAttribute('aria-label') ?? (event.target as HTMLElement).textContent ?? '');
  await act(async () => { const target = button('Send email code'); target.focus(); target.click(); });
  await act(nextFocusFixup);
  document.addEventListener('focusin', record);
  try {
    request.release();
    await settle();
  } finally { document.removeEventListener('focusin', record); }
  expect(focused).toEqual(['Email code']);
  expect(document.activeElement).toBe(container.querySelector('input[aria-label="Email code"]'));
});
