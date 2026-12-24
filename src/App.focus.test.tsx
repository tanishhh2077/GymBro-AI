import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { emulateChromiumDisabledBlur } from './testFocus';
import { prepareNavigation, settleLoadingScreen } from './testNavigation';
import App from './App';

// Saves disable the pressed control's form, and Chromium then drops focus to the page body (emulated here).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
beforeEach(async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  localStorage.setItem('gymbro-intro-v2', 'seen');
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), active: { id: 'w1', name: 'Upper', unit: 'kg', startedAt: 1000, finishedAt: null,
    exercises: [{ id: 'e1', name: 'Bench press', sets: [{ id: 's1', reps: 5, weight: 60 }] }] },
  routines: [{ id: 'r1', name: 'Upper day', unit: 'kg', exercises: [{ id: 're1', name: 'Bench press' }] }] });
  store = createWorkoutStore(repository);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<App workouts={store} />)); await act(idle);
  emulateChromiumDisabledBlur();
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.restoreAllMocks(); });
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(s => { if (!s.busy) { off(); resolve(); } }); });
}
function button(name: string) {
  const found = [...document.querySelectorAll('button')].find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === name);
  if (!found) throw new Error(`Missing button: ${name}`); return found;
}
async function open(name: string) {
  const target = (await prepareNavigation(name))!;
  await act(async () => { button(target).click(); }); await settleLoadingScreen();
}
// Leaving act() after the click renders the saving state on its own, as a phone does; one act() around the whole
// save would batch it away, so the form would never be disabled.
// A failed IndexedDB write settles in a later task, after the saving state has rendered.
function failNextSave() {
  vi.spyOn(repository, 'save').mockImplementationOnce(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
    throw new WorkoutError('validation', 'Synthetic failure.');
  });
}
async function press(name: string) {
  await act(async () => { const target = button(name); target.focus(); target.click(); });
  await act(idle);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
}

it('returns focus to Repeat last set after its save, instead of leaving it on the page body', async () => {
  await open('Workout');
  await press('Repeat last set for Bench press');
  expect(store.getState().data.active!.exercises[0].sets).toHaveLength(2);
  expect(document.activeElement).toBe(button('Repeat last set for Bench press'));
});

it('returns focus to a button whose save failed, beside the error it reports', async () => {
  await open('Workout');
  failNextSave();
  await press('Remove set 1 for Bench press');
  expect(store.getState().data.active!.exercises[0].sets).toHaveLength(1);
  expect(document.activeElement).toBe(button('Remove set 1 for Bench press'));
});

it('moves focus to the copy after Duplicate, or back to Duplicate when the save fails', async () => {
  await open('Routines');
  await press('Duplicate routine Upper day');
  expect(document.activeElement).toBe(button('Edit routine Upper day (copy)'));
  failNextSave();
  await press('Duplicate routine Upper day');
  expect(store.getState().data.routines).toHaveLength(2);
  expect(document.activeElement).toBe(button('Duplicate routine Upper day'));
});
