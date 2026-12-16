import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BackupReminder } from './BackupReminder';
import { REPEAT_GAP_MS } from './LiveStatus';
import { readReminder, saveReminder, WEEK, DAY, REMINDER_KEY } from '@/core/localUtilities';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { vi.restoreAllMocks(); localStorage.clear(); host = document.createElement('div'); document.body.append(host); root = createRoot(host); vi.useFakeTimers(); vi.setSystemTime(100000); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });
const button = (name: string) => [...host.querySelectorAll('button')].find(b => b.textContent === name)!;
it('opts in with first due in a week, then snoozes one day', async () => {
  await act(async () => root.render(<BackupReminder blocked={false} onBackup={async () => true} />));
  expect(host.querySelector('input')!.checked).toBe(false);
  await act(async () => host.querySelector('input')!.click());
  expect(readReminder().value.nextDue).toBe(100000 + WEEK);
  await act(async () => vi.advanceTimersByTime(WEEK));
  expect(button('Back up now')).toBeTruthy();
  await act(async () => button('Snooze 1 day').click());
  expect(readReminder().value.nextDue).toBe(Date.now() + DAY);
});
it('guards repeated export and keeps failed requests due', async () => {
  saveReminder({ enabled: true, nextDue: 0 });
  let finish!: (success: boolean) => void;
  const exportFile = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
  await act(async () => root.render(<BackupReminder blocked={false} onBackup={exportFile} />));
  await act(async () => { button('Back up now').click(); button('Back up now').click(); });
  expect(exportFile).toHaveBeenCalledTimes(1);
  await act(async () => finish(false));
  expect(button('Back up now')).toBeTruthy();
  await act(async () => button('Dismiss for 1 week').click());
  expect(readReminder().value.nextDue).toBe(Date.now() + WEEK);
});
it('keeps successful export requests due until explicitly marked done', async () => {
  saveReminder({ enabled: true, nextDue: 0 });
  const exportFile = vi.fn(async () => true);
  await act(async () => root.render(<BackupReminder blocked onBackup={exportFile} />));
  expect(button('Back up now').disabled).toBe(true);
  await act(async () => root.render(<BackupReminder blocked={false} onBackup={exportFile} />));
  await act(async () => button('Back up now').click());
  expect(exportFile).toHaveBeenCalledTimes(1);
  expect(readReminder().value.nextDue).toBe(0);
  expect(button('Back up now')).toBeTruthy();
  await act(async () => button('Mark as done').click());
  expect(readReminder().value.nextDue).toBe(Date.now() + WEEK);
  expect(button('Back up now')).toBeUndefined();
  await act(async () => host.querySelector('input')!.click());
  expect(readReminder().value).toEqual({ enabled: false, nextDue: null });
});

it('keeps reminder writes screen-only after a failed write and another tab saves', async () => {
  await act(async () => root.render(<BackupReminder blocked={false} onBackup={async () => true} />));
  const failed = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
  await act(async () => host.querySelector('input')!.click());
  expect(host.textContent).toContain('screen is open');
  failed.mockRestore();
  saveReminder({ enabled: true, nextDue: 123456 });
  const persisted = localStorage.getItem(REMINDER_KEY);
  const write = vi.spyOn(Storage.prototype, 'setItem');
  await act(async () => host.querySelector('input')!.click());
  expect(write).not.toHaveBeenCalled();
  expect(localStorage.getItem(REMINDER_KEY)).toBe(persisted);
  // The notice is said again for this second unsaved change, after a short empty gap.
  await act(async () => { vi.advanceTimersByTime(REPEAT_GAP_MS); });
  expect(host.textContent).toContain('screen is open');
});
it.each(['Mark as done', 'Snooze 1 day', 'Dismiss for 1 week'])('keeps Home\'s reminder and its notice when %s cannot be saved', async action => {
  saveReminder({ enabled: true, nextDue: 0 });
  await act(async () => root.render(<BackupReminder showSettings={false} blocked={false} onBackup={async () => true} />));
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
  await act(async () => button(action).click());
  // Without the notice the reminder would vanish as if saved, then return on the next visit to Home.
  expect(host.querySelector('section[aria-label="Backup reminder"]')).not.toBeNull();
  expect(host.textContent).toContain('screen is open');
  expect(document.activeElement?.textContent).toMatch(/^Next reminder: /);
  expect(button('Back up now')).toBeUndefined();
});

// DESIGN.md: the action colour marks only a screen's primary action, which is Start workout
// on Home and Export backup on the Backup screen; the reminder sits on both.
it.each([true, false])('keeps Back up now out of the primary-action style (showSettings %s)', async showSettings => {
  saveReminder({ enabled: true, nextDue: 0 });
  await act(async () => root.render(<BackupReminder showSettings={showSettings} blocked={false} onBackup={async () => true} />));
  expect(button('Back up now').className).not.toContain('btn-primary');
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('says an unsaved reminder change in a region already on the page, and again for the next unsaved change', async () => {
  await act(async () => root.render(<BackupReminder blocked={false} onBackup={async () => true} />));
  const region = host.querySelector('[role="status"]')!;
  expect(region.textContent).toBe('');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
  await act(async () => host.querySelector('input')!.click());
  expect(host.querySelector('[role="status"]')).toBe(region);
  expect(region.textContent).toContain('screen is open');
  expect(region.className).toBe('text-sm text-warn');
  await act(async () => host.querySelector('input')!.click());
  expect(region.textContent).toBe('');
  await act(async () => { vi.advanceTimersByTime(REPEAT_GAP_MS); });
  expect(host.querySelector('[role="status"]')).toBe(region);
  expect(region.textContent).toContain('screen is open');
});
