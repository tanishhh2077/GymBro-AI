import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AccountService } from '@/core/accountService';
import { createSyncSlot, type SyncStatus, type SyncView } from '@/store/autoSync';
import { labelInNameMismatches } from '@/testNames';
import { AccountPanel, type AccountPanelProps } from './AccountPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement;
const account = { id: '11111111-1111-4111-8111-111111111111', email: 'synthetic@example.invalid' };
function fakeSync(initial: Partial<SyncStatus> = {}) {
  let status: SyncStatus = { phase: 'synced', message: '', syncedAt: 1_000, ...initial };
  const listeners = new Set<() => void>();
  const sync: SyncView = { getStatus: () => status, syncNow: vi.fn(async () => {}),
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; } };
  return { sync, set: (next: Partial<SyncStatus>) => { status = { ...status, ...next }; listeners.forEach(listener => listener()); } };
}
function fakeService(): AccountService {
  return { namespace: 'test', getAccount: async () => account, subscribe: () => () => {}, sendCode: vi.fn(async () => {}),
    verifyCode: vi.fn(async () => account), signOut: vi.fn(async () => {}), deleteAccount: vi.fn(async () => {}), cloud: vi.fn() };
}
async function render(props: Partial<AccountPanelProps> = {}) {
  const all: AccountPanelProps = { service: fakeService(), account, sync: fakeSync().sync, onHome: vi.fn(), onSignOut: vi.fn(async () => {}), onDelete: vi.fn(async () => {}), ...props };
  await act(async () => root.render(<AccountPanel {...all} />));
  return all;
}
const find = (text: string) => [...document.querySelectorAll('button')].find(item => (item.querySelector('b') ?? item).textContent?.trim() === text);
async function press(text: string) {
  const target = find(text);
  if (!target) throw new Error(`Missing button ${text}`);
  await act(async () => target.click());
}
const alerts = () => [...document.querySelectorAll('[role="alert"]')].map(item => item.textContent).join('');
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });

it('says whose account it is and follows the sync without a confirmation step', async () => {
  const fake = fakeSync(); await render({ sync: fake.sync });
  expect(container.textContent).toContain(account.email);
  expect(container.textContent).toContain('Synced at');
  expect(container.textContent).toContain('Videos and body measurements stay on this device.');
  await press('Sync now');
  expect(fake.sync.syncNow).toHaveBeenCalledOnce();
  await act(async () => fake.set({ phase: 'syncing' }));
  expect(find('Sync now')!.disabled).toBe(true);
  await act(async () => fake.set({ phase: 'problem', message: 'Your workout log is too large to sync.' }));
  expect(container.textContent).toContain('Not syncing');
  expect(container.textContent).toContain('Your workout log is too large to sync.');
  expect(labelInNameMismatches(container)).toEqual([]);
});
it('stays useful before the account service has opened', async () => {
  await render({ service: null, sync: createSyncSlot() });
  expect(container.textContent).toContain('Waiting to sync');
  expect(container.textContent).toContain('Your workouts are saved on this device');
  expect(find('Sync now')!.disabled).toBe(true);
});
it('signs the same address in again when the sign-in has expired', async () => {
  const service = fakeService(); await render({ service, sync: fakeSync({ phase: 'signed-out', message: 'Your sign-in has expired. Sign in again to sync.' }).sync });
  expect(find('Sync now')).toBeUndefined();
  await press('Email me a code');
  expect(service.sendCode).toHaveBeenCalledWith(account.email);
  const code = container.querySelector('input')!;
  expect(code.closest('label')?.textContent).toContain('6-digit code from your email');
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(code, '123 456'); code.dispatchEvent(new Event('input', { bubbles: true })); });
  await press('Sign in');
  expect(service.verifyCode).toHaveBeenCalledWith(account.email, '123456');
});
it('asks before signing out and says the workouts stay here', async () => {
  const props = await render();
  await press('Sign out');
  expect(props.onSignOut).not.toHaveBeenCalled();
  expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Your workouts stay on this device');
  await act(async () => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(item => item.textContent === 'Sign out')!.click());
  expect(props.onSignOut).toHaveBeenCalledOnce();
});
it('deletes only after the warning, and keeps the account open when the deletion could not be confirmed', async () => {
  const onDelete = vi.fn(async () => { throw new Error('We could not confirm the deletion. Check your connection and try again.'); });
  await render({ onDelete });
  await press('Delete account');
  expect(document.querySelector('[role="dialog"]')!.textContent).toContain("It can't be undone.");
  await press('Keep it');
  expect(onDelete).not.toHaveBeenCalled();
  await press('Delete account'); await press('Delete');
  expect(onDelete).toHaveBeenCalledOnce();
  expect(alerts()).toContain('We could not confirm the deletion');
  expect(find('Delete')!.disabled).toBe(false);
});
it('offers workouts that were left out only while there are some', async () => {
  const onAddLeft = vi.fn(); await render({ onAddLeft });
  await press('Add earlier workouts'); expect(onAddLeft).toHaveBeenCalledOnce();
  await render(); expect(find('Add earlier workouts')).toBeUndefined();
});
it('leads back to Home, and makes keeping the account the button that stands out', async () => {
  const props = await render();
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Back to Home"]')!.click());
  expect(props.onHome).toHaveBeenCalledOnce();
  await press('Delete account');
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog.querySelector('.lift-go')!.textContent).toBe('Keep it');
  expect(document.getElementById(dialog.getAttribute('aria-describedby')!)!.textContent).toContain("It can't be undone.");
});
