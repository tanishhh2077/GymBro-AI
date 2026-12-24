import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { emulateChromiumDisabledBlur } from '@/testFocus';
import type { Workout } from '@/types/workout';
import { createUnsavedChanges, UnsavedChangesContext } from './unsavedChanges';
import { WorkoutEditor } from './WorkoutEditor';

// Each case presses a button that its own save removes, re-nests or leaves disabled. Chromium drops focus to the page
// as the save disables the form (emulated here), and nothing brings it back unless this screen places it. A button
// that survives its save, or a failed save, is App's job: see useKeepFocusThroughSave and App.focus.test.tsx.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
const set = (id: string, reps: number) => ({ id, reps, weight: 60 });
const upper: Workout = { id: 'w1', name: 'Upper', unit: 'kg', startedAt: 1000, finishedAt: null, exercises: [
  { id: 'e1', name: 'Bench press', sets: [set('s1', 5), set('s2', 6), set('s3', 7)] },
  { id: 'e2', name: 'Row', sets: [set('s4', 8)] },
  { id: 'e3', name: 'Curl', sets: [set('s5', 9)] },
] };

async function open(active: Workout | null) {
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), active });
  let sequence = 0;
  store = createWorkoutStore(repository, { id: () => `id-${++sequence}`, now: () => 2000 });
  await store.getState().load();
  await act(async () => root.render(<UnsavedChangesContext.Provider value={createUnsavedChanges()}>
    <WorkoutEditor store={store} onFinished={() => {}} />
  </UnsavedChangesContext.Provider>));
}
beforeEach(() => {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  emulateChromiumDisabledBlur();
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

// Exercise notes have their own Save note buttons; `within` picks the workout note's.
function button(name: string, within: ParentNode = container) {
  const found = [...within.querySelectorAll('button')].find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === name);
  if (!found) throw new Error(`Missing button ${name}`); return found;
}
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(state => { if (!state.busy) { off(); resolve(); } }); });
}
// Focus first, as a keyboard user's Enter would. Leaving act() after the click renders the saving state on its own,
// as a phone does; then let the save and its re-render finish.
async function press(name: string, within?: ParentNode) {
  await act(async () => { const target = button(name, within); target.focus(); target.click(); });
  await act(idle);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
}
function focused() {
  const element = document.activeElement!;
  return `${element.tagName} ${element.tagName === 'TR' ? element.id : element.textContent?.trim()}`;
}
async function check(label: string) {
  const input = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    .find(el => el.closest('label')?.textContent?.trim() === label);
  if (!input) throw new Error(`Missing checkbox ${label}`);
  await act(async () => { input.click(); });
}

it('focuses the new workout heading after Start workout swaps the start form for the session', async () => {
  await open(null);
  await press('Start workout');
  expect(store.getState().data.active?.name).toBe('Workout');
  expect(focused()).toBe('H1 Workout');
});

it('focuses the set now in the removed set\'s place, the one before it, or the exercise once none is left', async () => {
  await open(upper);
  await press('Remove set 2 for Bench press');
  expect(focused()).toBe('TR set-row-s3');
  await press('Remove set 2 for Bench press');
  expect(focused()).toBe('TR set-row-s1');
  await press('Remove set 1 for Bench press');
  expect(focused()).toBe('H2 Bench press');
});

it('focuses the neighbouring exercise after Remove exercise, or the workout heading once none is left', async () => {
  await open(upper);
  await press('Remove exercise Row');
  expect(focused()).toBe('H2 Curl');
  await press('Remove exercise Curl');
  expect(focused()).toBe('H2 Bench press');
  await press('Remove exercise Bench press');
  expect(focused()).toBe('H1 Upper');
});

it('focuses the first exercise of a superset after grouping or ungrouping re-nests the sections', async () => {
  await open(upper);
  await check('Select Row for superset'); await check('Select Curl for superset');
  await press('Group as superset');
  expect(store.getState().data.active!.exercises[1].superset).toBeDefined();
  expect(focused()).toBe('H2 Row');
  await press('Ungroup Superset A');
  expect(store.getState().data.active!.exercises[1].superset).toBeUndefined();
  expect(focused()).toBe('H2 Row');
});

it('focuses the saved message after Save note, whose button is disabled until the note changes again', async () => {
  await open(upper);
  const form = container.querySelector('form[aria-label="Active workout note"]')!;
  const note = form.querySelector('textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(note, 'Synthetic note');
    note.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await press('Save note', form);
  expect(store.getState().data.active!.note).toBe('Synthetic note');
  expect(button('Save note', form).disabled).toBe(true);
  expect(document.activeElement?.textContent).toBe('Note saved.');
  expect(document.activeElement?.getAttribute('role')).toBe('status');
});

// Cancel edit removes itself (Repeat last set takes its place), which left focus on the page.
it('returns focus to the set\'s Edit button after Cancel edit, as from any panel closed without saving', async () => {
  await open(upper);
  await press('Edit set 2 for Bench press');
  expect(focused()).toBe('INPUT ');
  await press('Cancel edit');
  expect(container.querySelector('button[aria-label="Repeat last set for Bench press"]')).not.toBeNull();
  expect(document.activeElement).toBe(button('Edit set 2 for Bench press'));
});
