import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { SquatTrace } from '@/core/formCheck';
import { parseSquats, writeSquats, type KeptSquat } from '@/core/keptSquats';
import { dateKey } from '@/core/mitraMemory';
import { squatKey } from '@/store/squatStore';
import { PastSelf } from './PastSelf';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const trace: SquatTrace = { version: 1, seconds: [0, 1, 2, 3, 4], depth: [0, .5, .9, .5, 0], reps: [{ start: 0, bottom: 2, end: 4 }] };
const old: KeptSquat = { id: 'old', on: '2026-06-01', seconds: [-2, -1, 0, 1, 2], depth: [0, .3, .6, .3, 0] };
let root: Root, host: HTMLDivElement;
beforeEach(() => { localStorage.clear(); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); });
const show = (props: Partial<Parameters<typeof PastSelf>[0]> = {}) => act(async () => root.render(<PastSelf scope="me" {...props} />));
const press = (name: string) => act(async () => { const found = [...host.querySelectorAll('button')].find(item => (item.getAttribute('aria-label') ?? item.textContent) === name); if (!found) throw new Error(`No ${name}`); found.click(); });
const stored = () => { const raw = localStorage.getItem(squatKey('me')); return raw ? parseSquats(raw) : []; };

it('shows nothing until there is a squat', async () => { await show(); expect(host.textContent).toBe(''); });
it('keeps a squat only when asked, with the day the video was made', async () => {
  await show({ trace, filmedAt: new Date(2026, 9, 3, 18).getTime(), load: { weight: 80, unit: 'kg' } });
  expect(stored()).toEqual([]);
  await press('Keep this squat');
  expect(stored()).toEqual([{ id: expect.any(String), on: '2026-10-03', seconds: [-2, -1, 0, 1, 2], depth: [0, .5, .9, .5, 0], load: { weight: 80, unit: 'kg' } }]);
  expect(host.textContent).toContain('Kept on this device.'); expect(host.textContent).not.toContain('Keep this squat,');
});
it('uses today when the file claims a day that has not come', async () => {
  await show({ trace, filmedAt: Date.now() + 9e9 }); await press('Keep this squat');
  expect(stored()[0].on).toBe(dateKey(Date.now()));
});
it('compares with an earlier one before anything is kept, and deletes on request', async () => {
  localStorage.setItem(squatKey('me'), writeSquats([old]));
  await show({ trace });
  expect(host.querySelector('.past-said')!.textContent).toMatch(/^Deeper than on Jun 1/);
  expect([...host.querySelectorAll('tbody tr')][0].textContent).toBe('Depth60%90%');
  expect(stored()).toHaveLength(1);
  await act(async () => (host.querySelector('li button') as HTMLButtonElement).click());
  expect(stored()).toEqual([]); expect(host.querySelector('table')).toBeNull();
});
it('starts afresh with another video', async () => {
  await show({ trace }); await press('Keep this squat');
  await show({ trace: { ...trace } });
  expect([...host.querySelectorAll('button')].some(item => item.textContent === 'Keep this squat')).toBe(true);
});
it('leaves squats it cannot read alone', async () => {
  localStorage.setItem(squatKey('me'), 'broken'); await show({ trace });
  expect(host.querySelector('[role="alert"]')!.textContent).toContain('can’t be read'); expect(localStorage.getItem(squatKey('me'))).toBe('broken');
  await press('Delete them and start again'); expect(localStorage.getItem(squatKey('me'))).toBeNull();
});
