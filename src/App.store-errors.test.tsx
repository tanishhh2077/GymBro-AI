import { prepareNavigation, settleLoadingScreen } from './testNavigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { emulateChromiumDisabledBlur } from './testFocus';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import App from './App';

// App's page alert shows every failed store save; screens below it must not repeat that text.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement; let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
beforeEach(async () => {
  localStorage.clear(); vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), history: [{ id: 'w', name: 'Upper', unit: 'kg', startedAt: 100, finishedAt: 200,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight: 60 }] }] }] });
  store = createWorkoutStore(repository);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<App workouts={store} />)); await act(idle);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.restoreAllMocks(); });
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(s => { if (!s.busy) { off(); resolve(); } }); });
}
async function click(name: string) {
  const target = await prepareNavigation(name);
  if (target === null) return;
  const found = [...document.querySelectorAll('button')].find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === target);
  if (!found) throw new Error(`Missing button: ${target}`);
  await act(async () => { found.click(); await idle(); });
  await settleLoadingScreen();
}
function field(name: string) {
  const label = [...container.querySelectorAll('label')].find(el => el.textContent?.trim() === name);
  const input = label && document.getElementById(label.htmlFor) as HTMLInputElement | HTMLTextAreaElement;
  if (!input) throw new Error(`Missing input: ${name}`);
  return input;
}
async function fill(name: string, value: string) {
  const input = field(name);
  await act(async () => {
    const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function submit(name: string) {
  await act(async () => {
    container.querySelector(`form[aria-label="${name}"]`)!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 0)); await idle();
  });
}
/** App's page alert is the only alert placed directly in <main>. */
const banner = () => container.querySelector('main > [role="alert"]');
const alertsWith = (text: string) => [...container.querySelectorAll('[role="alert"]')].filter(alert => alert.textContent?.includes(text));
async function editCompleted() {
  await click('View workout history');
  const row = [...container.querySelectorAll('ul button')].find(el => el.querySelector('span')?.textContent === 'Upper') as HTMLButtonElement;
  await act(async () => { row.click(); await idle(); });
  await click('Edit completed workout');
  expect(container.querySelector('h1')?.textContent).toBe('Edit completed workout');
}

it('shows a correction the store refuses once, in the page alert above the editor', async () => {
  await editCompleted();
  await fill('Workout note', 'bad\u0001note'); await submit('Correct completed workout');
  expect(store.getState().error).toContain('control characters');
  expect(banner()).not.toBeNull();
  expect(alertsWith('control characters')).toEqual([banner()]);
  expect(field('Workout note').value).toBe('bad\u0001note');
});

it('shows an unconfirmed correction once and does not bring it back after Reload', async () => {
  await editCompleted();
  await fill('Workout name', 'Corrected');
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  await submit('Correct completed workout');
  expect(banner()).not.toBeNull();
  expect(alertsWith('could not be confirmed')).toEqual([banner()]);
  await click('Reload saved workouts');
  expect(store.getState().error).toBeNull();
  expect(container.querySelectorAll('[role="alert"]')).toHaveLength(0);
  expect(field('Workout name').value).toBe('Corrected');
  await submit('Correct completed workout');
  expect(store.getState().data.history[0].name).toBe('Corrected');
});

it("keeps the correction editor's own missing-value message, which the page alert never shows", async () => {
  await editCompleted();
  await fill('Exercise 1 set 1 reps', ''); await submit('Correct completed workout');
  expect(store.getState().error).toBeNull();
  const alerts = alertsWith('Enter reps and weight for every set');
  expect(alerts).toHaveLength(1); expect(alerts[0]).not.toBe(banner());
});

async function openActiveWorkout() {
  await act(async () => { await store.getState().startWorkout('Today', 'kg'); await store.getState().addExercise('Bench press'); });
  await click('Workout');
  expect(container.querySelector('h1')?.textContent).toBe('Today');
}
const noteForm = () => container.querySelector('form[aria-label="Exercise note for Bench press"]')!;

it('shows a refused exercise note once and keeps the load offer beside the note', async () => {
  await openActiveWorkout();
  await fill('Exercise note', 'My typed cue');
  // Simulates a sync or another screen changing the saved notes while this draft is open.
  await act(async () => { await store.getState().setExerciseNote('Row', 'Keep back flat.'); });
  await submit('Exercise note for Bench press');
  expect(store.getState().error).toContain('Exercise notes changed');
  expect(banner()).not.toBeNull();
  expect(alertsWith('Exercise notes changed')).toEqual([banner()]);
  expect(noteForm().textContent).toContain('Your typed note is kept above.');
  const load = [...noteForm().querySelectorAll('button')].find(el => el.textContent?.trim() === 'Load current note')!;
  expect(field('Exercise note').value).toBe('My typed cue');
  await act(async () => { load.click(); });
  expect(field('Exercise note').value).toBe('');
});

it('shows an unconfirmed exercise note once and does not bring it back after Reload', async () => {
  await openActiveWorkout();
  await fill('Exercise note', 'Drive through midfoot.');
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  await submit('Exercise note for Bench press');
  expect(banner()).not.toBeNull();
  expect(alertsWith('could not be confirmed')).toEqual([banner()]);
  await click('Reload saved workouts');
  expect(container.querySelectorAll('[role="alert"]')).toHaveLength(0);
  expect(field('Exercise note').value).toBe('Drive through midfoot.');
  await submit('Exercise note for Bench press');
  expect(store.getState().data.exerciseNotes?.['Bench press']).toBe('Drive through midfoot.');
});

it('withdraws a refused action\'s message when the person moves to another screen', async () => {
  await act(async () => { await store.getState().startWorkout('Today', 'kg'); });
  await click('View workout history');
  const row = [...container.querySelectorAll('ul button')].find(el => el.querySelector('span')?.textContent === 'Upper') as HTMLButtonElement;
  await act(async () => { row.click(); await idle(); });
  await click('Repeat workout');
  expect(banner()?.textContent).toContain('Finish or discard the active workout');
  await click('View summary');
  expect(container.querySelector('h1')?.textContent).toBe('Workout complete');
  expect(banner()).toBeNull();
  expect(store.getState().error).toBeNull();
});

it('keeps an unconfirmed save\'s Reload offer on every screen until the person reloads', async () => {
  await openActiveWorkout();
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  await act(async () => { await store.getState().setExerciseNote('Bench press', 'Drive through midfoot.'); });
  expect(banner()?.textContent).toContain('could not be confirmed');
  await click('View progress');
  await click('View workout history');
  expect(banner()?.textContent).toContain('could not be confirmed');
  await click('Reload saved workouts');
  expect(banner()).toBeNull();
});

it('moves focus from a refused save to Reload, and back to the pressed button once reloaded', async () => {
  await openActiveWorkout();
  await fill('Reps', '5'); await fill('Weight (kg)', '60');
  emulateChromiumDisabledBlur();
  // IndexedDB refuses the write, as a full disk does; the save runs over several tasks, like a real one.
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new DOMException('Synthetic quota', 'QuotaExceededError'); });
  const logSet = [...container.querySelectorAll('button')].find(el => el.textContent === 'Log set')!;
  await act(async () => { logSet.focus(); logSet.click(); });
  await act(idle);
  const reload = banner()!.querySelector('button')!;
  expect(document.activeElement).toBe(reload);
  await act(async () => { reload.click(); });
  await act(idle);
  expect(banner()).toBeNull();
  expect(document.activeElement).toBe(logSet);
});

it("focuses the screen's heading after Reload when no pressed control waits for it", async () => {
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  await act(async () => { await store.getState().setExerciseNote('Bench press', 'Brace.'); });
  const reload = banner()!.querySelector('button')!;
  await act(async () => { reload.focus(); reload.click(); });
  await act(idle);
  expect(document.activeElement).toBe(container.querySelector('h1'));
});
