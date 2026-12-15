import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { emulateChromiumDisabledBlur } from '@/testFocus';
import { BodyLog } from './BodyLog';
import { createUnsavedChanges, UnsavedChangesContext } from './unsavedChanges';

// Opening, closing and deleting swap or remove the pressed button, so Chromium leaves focus on the page body unless
// this screen places it. Saves also disable the form first (emulated here), which App's hook cannot undo once the
// form has gone.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
const entry = (id: string, day: number, weight: number) => ({ id, date: new Date(2026, 11, day).getTime(), weight, unit: 'kg' as const });

beforeEach(async () => {
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), bodyLog: [entry('b1', 10, 80), entry('b2', 12, 79.5), entry('b3', 14, 79)] });
  store = createWorkoutStore(repository);
  await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<UnsavedChangesContext.Provider value={createUnsavedChanges()}>
    <BodyLog store={store} onHome={() => {}} />
  </UnsavedChangesContext.Provider>));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  emulateChromiumDisabledBlur();
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

function button(name: string) {
  const found = [...container.querySelectorAll('button')].find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === name);
  if (!found) throw new Error(`Missing button ${name}`); return found;
}
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(state => { if (!state.busy) { off(); resolve(); } }); });
}
// Focus first, as a keyboard user's Enter would; leaving act() after the click renders the saving state on its own.
async function press(name: string) {
  await act(async () => { const target = button(name); target.focus(); target.click(); });
  await act(idle);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
}
async function fill(label: string, value: string) {
  const input = document.getElementById([...container.querySelectorAll('label')].find(el => el.textContent?.trim() === label)!.htmlFor) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function focused() {
  const element = document.activeElement!;
  if (element === document.body) return 'BODY';
  return `${element.tagName} ${element.getAttribute('aria-label') ?? element.textContent?.trim()}`;
}

it('focuses the form heading when Add entry opens it, and Add entry again after the save', async () => {
  await press('Add entry');
  expect(focused()).toBe('H3 Add body log entry');
  await fill('Body weight (lb)', '176');
  await press('Save entry');
  expect(store.getState().data.bodyLog).toHaveLength(4);
  expect(focused()).toBe('BUTTON Add entry');
});

it('returns focus to the entry\'s Edit button after its edit is saved or cancelled', async () => {
  await press('Edit entry for 2026-12-12');
  expect(focused()).toBe('H3 Edit body log entry');
  await fill('Body weight (kg)', '79.4');
  await press('Save entry');
  expect(store.getState().data.bodyLog!.find(e => e.id === 'b2')!.weight).toBe(79.4);
  expect(focused()).toBe('BUTTON Edit entry for 2026-12-12');
  await press('Edit entry for 2026-12-12');
  await press('Cancel');
  expect(focused()).toBe('BUTTON Edit entry for 2026-12-12');
});

it('focuses the entry now in the deleted one\'s place, the one before it, or the Entries heading once none is left', async () => {
  await press('Delete entry for 2026-12-12');
  expect(store.getState().data.bodyLog).toHaveLength(2);
  expect(focused()).toBe('ARTICLE Body log entry for 2026-12-10');
  await press('Delete entry for 2026-12-10');
  expect(focused()).toBe('ARTICLE Body log entry for 2026-12-14');
  await press('Delete entry for 2026-12-14');
  expect(focused()).toBe('H2 Entries');
});

it('keeps focus on Delete when the delete fails', async () => {
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new WorkoutError('validation', 'Synthetic failure.'));
  await press('Delete entry for 2026-12-12');
  expect(store.getState().data.bodyLog).toHaveLength(3);
  expect(focused()).toBe('BUTTON Delete entry for 2026-12-12');
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
const status = () => container.querySelector('[role="status"]');

it('keeps the status region on the page before a save, empty until the save puts its message there', async () => {
  const region = status()!;
  expect(region.textContent).toBe('');
  await press('Edit entry for 2026-12-12');
  await fill('Body weight (kg)', '79.4');
  await press('Save entry');
  expect(status()).toBe(region);
  expect(region.textContent).toBe('Body log entry saved.');
});

it('empties the status region while a delete saves, so the same message twice is announced twice', async () => {
  const region = status()!;
  await press('Delete entry for 2026-12-12');
  expect(region.textContent).toBe('Body log entry deleted.');
  let release!: () => void;
  const save = repository.save.bind(repository);
  vi.spyOn(repository, 'save').mockImplementationOnce(async (...args) => { await new Promise<void>(resolve => { release = resolve; }); return save(...args); });
  await act(async () => { const target = button('Delete entry for 2026-12-10'); target.focus(); target.click(); });
  expect(region.textContent).toBe('');
  await act(async () => { release(); await idle(); });
  expect(status()).toBe(region);
  expect(region.textContent).toBe('Body log entry deleted.');
});

it('puts a failed delete\'s message in the same status region', async () => {
  const region = status()!;
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new WorkoutError('validation', 'Synthetic failure.'));
  await press('Delete entry for 2026-12-12');
  expect(status()).toBe(region);
  expect(region.textContent).toContain('Synthetic failure.');
  // A failure reads in the warning colour other screens use for store errors, not the accent of a success.
  expect(region.classList).toContain('text-warn'); expect(region.classList).not.toContain('text-accent');
  await press('Delete entry for 2026-12-12');
  expect(region.textContent).toBe('Body log entry deleted.');
  expect(region.classList).toContain('text-accent'); expect(region.classList).not.toContain('text-warn');
});
