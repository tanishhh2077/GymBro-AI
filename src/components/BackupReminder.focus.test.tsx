import { createMitraStore } from '@/store/mitraStore';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { saveReminder } from '@/core/localUtilities';
import { emptyWorkoutData } from '@/core/workouts';
import { BackupReminder } from './BackupReminder';
import { Home } from '@/home/Home';

// Mark as done, Snooze and Dismiss end the due reminder, which removes all three buttons and leaves focus on the
// page. Home shows the reminder only while it is due, so there the whole section goes.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => {
  localStorage.clear(); saveReminder({ enabled: true, nextDue: 0 });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); localStorage.clear(); });
async function press(name: string) {
  await act(async () => {
    const target = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === name)!;
    target.focus(); target.click();
  });
}

it.each(['Mark as done', 'Snooze 1 day', 'Dismiss for 1 week'])('focuses the next reminder time after %s on Backup', async action => {
  await act(async () => root.render(<BackupReminder blocked={false} onBackup={async () => true} />));
  await press(action);
  expect(host.textContent).not.toContain('Time to make a recovery copy');
  expect(document.activeElement?.textContent).toMatch(/^Next reminder: /);
});

it('focuses the Home heading after Mark as done hides the reminder there', async () => {
  await act(async () => root.render(<Home mitra={createMitraStore(null, 'guest')} onMitraChange={async () => null} data={emptyWorkoutData()} available busy={false} newId={() => 'x'} onSore={() => {}} onDesk={() => {}} onLift={() => {}}
    onOpenDraft={() => {}} onCheckForm={() => {}} onProgress={() => {}} onFuture={() => {}} onBackup={() => {}} />));
  await press('Mark as done');
  expect(host.querySelector('section[aria-label="Backup reminder"]')).toBeNull();
  expect(document.activeElement?.tagName).toBe('H1');
  expect(document.activeElement?.textContent).toBe('Home');
});
