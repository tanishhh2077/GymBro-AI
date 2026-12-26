import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { keys, type Keystroke } from '@/testDropped';
import { WorkoutImport } from './WorkoutImport';

// The offset is a whole number of minutes. Chromium drops the comma of "-3,60" and keeps -360, which passes the
// whole-number check, so the CSV would be read at an offset the person never typed.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const OFFSET_TEXT = 'A typed character was not accepted, so this offset may be wrong. Delete it and type it again as a whole number of minutes.';
const OFFSET_DROPPED: readonly Keystroke[] = [['-', ''], ['3', '-3'], [',', null], ['6', '-36'], ['0', '-360']];
const csv = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n2025-01-02 18:00:00,Synthetic upper,45m,Bench Press,1,60,8';
let root: Root; let container: HTMLDivElement; let store: WorkoutStore;
const offset = () => container.querySelector<HTMLInputElement>('input[aria-label="Source UTC offset in minutes"]')!;
const alerts = () => [...container.querySelectorAll('[role=alert]')].map(alert => alert.textContent);
const button = (name: string) => [...container.querySelectorAll('button')].find(item => item.textContent === name)!;
async function choose() {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const read = FileReader.prototype.readAsArrayBuffer;
  let didRead = false;
  let spy: ReturnType<typeof vi.spyOn> | undefined;
  const loaded = new Promise<void>(resolve => {
    spy = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(function(this: FileReader, file) {
      didRead = true; this.addEventListener('loadend', () => resolve(), { once: true }); read.call(this, file);
    });
  });
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([csv], 'synthetic.csv')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (didRead) await loaded;
  });
  // A refused choice reads nothing; the next choice must not run this choice's stub.
  spy!.mockRestore();
  return didRead;
}
beforeEach(async () => {
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory())); await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<WorkoutImport store={store} onClose={() => {}} />));
  await act(async () => {
    const select = container.querySelector('select')!; select.value = 'kg'; select.dispatchEvent(new Event('change', { bubbles: true }));
  });
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });

it('flags an offset that dropped a character and reads no CSV until it is retyped', async () => {
  const field = offset();
  await keys(field, OFFSET_DROPPED);
  expect(field.value).toBe('-360');
  expect(alerts()).toContain(OFFSET_TEXT);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toBe(container.querySelector('[role=alert]')!.id);
  expect(await choose()).toBe(false);
  expect(container.textContent).not.toContain('Import preview');
  expect(alerts()).toContain('CSV not read. Retype the flagged UTC offset first.');
  expect(document.activeElement).toBe(field);
  // Deleting withdraws the flag, as the person is correcting the offset.
  await keys(field, [['', '-36']], 'deleteContentBackward');
  await keys(field, [['0', '-360']]);
  expect(alerts()).not.toContain(OFFSET_TEXT);
  expect(field.getAttribute('aria-invalid')).toBeNull();
  expect(await choose()).toBe(true);
  expect(container.textContent).toContain('Import preview');
});

it('refuses Import additions when only a dropped character followed the preview', async () => {
  const field = offset();
  await keys(field, [['0', '0']]);
  await choose();
  expect(container.textContent).toContain('Import preview');
  // "0,5": the comma raises no input event, so nothing clears the preview built at offset 0.
  await keys(field, [[',', null]]);
  expect(alerts()).toContain(OFFSET_TEXT);
  await act(async () => container.querySelector<HTMLInputElement>('.card input[type="checkbox"]')!.click());
  await act(async () => { button('Import additions').click(); });
  expect(store.getState().data.history).toEqual([]);
  expect(alerts()).toContain('Import not saved. Retype the flagged UTC offset first.');
  expect(document.activeElement).toBe(field);
});

it('reads the CSV at an ordinary typed offset with no flag', async () => {
  await keys(offset(), [['-', ''], ['3', '-3'], ['6', '-36'], ['0', '-360']]);
  expect(alerts()).toEqual([]);
  expect(await choose()).toBe(true);
  expect(container.textContent).toContain('Import preview');
});
