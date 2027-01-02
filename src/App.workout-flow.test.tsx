import { prepareNavigation, settleLoadingScreen } from './testNavigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import App from './App';
// These screens load on demand. Import them with the file, which has no time limit, so tests
// wait on rendering, not on loading; a timed hook failed when a busy machine slowed the import.
import '@/components/WorkoutProgress';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement; let store: WorkoutStore; let now: number;
beforeEach(async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false); localStorage.clear();
  let id = 0; now = 1000;
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory()), { id: () => `id${++id}`, now: () => now });
  await store.getState().load(); await store.getState().startWorkout('Upper', 'kg'); await store.getState().addExercise('Bench press');
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<App workouts={store} />));
  await act(settle);
  await click('Workout');
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); localStorage.clear(); vi.restoreAllMocks(); });
function findButton(name: string) {
  const element = [...document.querySelectorAll('button')].find(value => value.getAttribute('aria-label') === name || value.textContent?.trim() === name);
  if (!element) throw new Error(`Missing button ${name}`); return element;
}
async function settle() {
  if (store.getState().busy) await new Promise<void>(resolve => {
    const off = store.subscribe(state => { if (!state.busy) { off(); resolve(); } });
  });
}
async function click(name: string) {
  const target = await prepareNavigation(name);
  if (target === null) return;
  name = target;
  await act(async () => { findButton(name).click(); await settle(); }); await settleLoadingScreen(); }
async function enter(label: string, value: string) {
  const source = [...container.querySelectorAll('label')].find(item => item.textContent === label);
  if (!source) throw new Error(`Missing label ${label}`);
  const input = document.getElementById(source.htmlFor) as HTMLInputElement | HTMLSelectElement;
  const prototype = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); });
}
it('puts set entry before optional exercise settings and workout notes', () => {
  const entry = container.querySelector('form[aria-label="Log a set for Bench press"]')!;
  const restLabel = [...container.querySelectorAll('label')].find(label => label.textContent === 'Default rest')!;
  const note = container.querySelector('form[aria-label="Active workout note"]')!;
  expect(entry.compareDocumentPosition(restLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(entry.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const settings = container.querySelector<HTMLDetailsElement>('details.exercise-settings');
  expect(settings).not.toBeNull();
  expect(settings!.open).toBe(false);
});
it('opens a saved-workout summary only after a successful finish and reopens it from history', async () => {
  await enter('Reps', '8'); await enter('Weight (kg)', '60.5'); await click('Log set'); now = 181000;
  await click('Finish workout');
  expect(container.querySelector('h1')?.textContent).toBe('Workout complete');
  expect(container.textContent).toContain('484\u00a0kg'); expect(container.textContent).toContain('3\u00a0min');
  await click('View saved workout'); expect(container.querySelector('h1')?.textContent).toBe('Upper');
  await click('View summary'); expect(container.querySelector('h1')?.textContent).toBe('Workout summary');
});
it('keeps the active workout visible if finish fails', async () => {
  await click('Finish workout'); expect(container.querySelector('h1')?.textContent).toBe('Upper');
  expect(container.textContent).toContain('Bench press has no logged sets');
});
it('logs, edits and repeats warm-ups with visible types and a correct completion breakdown', async () => {
  await enter('Set type', 'warmup'); await enter('Reps', '10'); await enter('Weight (kg)', '20'); await click('Log set');
  expect(store.getState().data.active!.exercises[0].sets[0].kind).toBe('warmup');
  await click('Repeat last set for Bench press');
  expect(store.getState().data.active!.exercises[0].sets[1].kind).toBe('warmup');
  await click('Edit set 1 for Bench press'); await enter('Set type', 'regular'); await click('Save set');
  expect(store.getState().data.active!.exercises[0].sets[0].kind).toBeUndefined();
  now = 181000; await click('Finish workout'); expect(container.textContent).toContain('Warm-up sets');
  expect(container.textContent).toContain('Regular sets'); expect(container.textContent).toContain('400\u00a0kg');
});
it('uses the exercise default for manual and opt-in automatic rest after a saved set', async () => {
  await enter('Default rest', '180'); await click('Start rest for Bench press');
  expect(container.querySelector('output')?.textContent).toBe('3:00'); await click('Reset timer');
  await act(async () => (container.querySelector('section[aria-describedby$="-limits"] input[type="checkbox"]') as HTMLInputElement).click());
  await enter('Reps', '8'); await enter('Weight (kg)', '60'); await click('Log set');
  expect(container.querySelector('output')?.textContent).toBe('3:00');
  await act(async () => root.unmount()); root = createRoot(container);
  await act(async () => root.render(<App workouts={store} />)); await act(settle); await click('Workout');
  const label = [...container.querySelectorAll('label')].find(value => value.textContent === 'Default rest')!;
  expect((document.getElementById(label.htmlFor) as HTMLSelectElement).value).toBe('180');
  expect((container.querySelector('section[aria-describedby$="-limits"] input[type="checkbox"]') as HTMLInputElement).checked).toBe(false);
});
it('keeps workout data independent of a failed rest-preference save', async () => {
  const before = store.getState().data;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('quota'); });
  await enter('Default rest', '120');
  expect(container.textContent).toContain('Rest defaults apply for this session');
  expect(store.getState().data).toBe(before);
  await click('Start rest for Bench press'); expect(container.querySelector('output')?.textContent).toBe('2:00');
});
it('explains the regular-set requirement after a warm-up-only completed workout', async () => {
  await enter('Set type', 'warmup'); await enter('Reps', '10'); await enter('Weight (kg)', '20'); await click('Log set');
  now = 181000; await click('Finish workout'); await click('Back to Home'); await click('View progress');
  expect(container.textContent).toContain('Log a regular set, not a warm-up, in your next workout to start your records.');
});
it('reports a failed finish once instead of repeating the page alert beside the button', async () => {
  await enter('Reps', '5'); await enter('Weight (kg)', '60'); await click('Log set');
  now = 999;
  await click('Finish workout');
  expect(store.getState().error).toContain('device clock');
  const alerts = [...container.querySelectorAll('[role="alert"]')].filter(alert => alert.textContent?.includes('device clock'));
  expect(alerts).toHaveLength(1);
  expect(store.getState().data.active).not.toBeNull();
});
it('counts a single rep, set, exercise and workout in the singular from logging to Progress', async () => {
  await enter('Reps', '1'); await enter('Weight (kg)', '100'); await click('Log set');
  expect(container.textContent).toContain('Set 1 saved: 1 rep at 100 kg.');
  now = 181000; await click('Finish workout');
  expect(container.textContent).toContain('1. 1\u00a0rep × 100\u00a0kg');
  await click('View workout history');
  expect(container.textContent).toMatch(/· 1 exercise(?!s)/);
  await click('View progress'); await click('Open details for Bench press (kg)');
  expect(container.textContent).toContain('1 completed workout with 1 regular set in kg.');
  expect(container.querySelector('[aria-label="Heaviest logged set"]')?.textContent).toContain('100\u00a0kg × 1\u00a0rep');
  expect(container.querySelector('[aria-label="Most reps in a set"]')?.textContent).toContain('1\u00a0rep at 100\u00a0kg');
  expect(container.textContent).not.toMatch(/\b1 (reps|sets|exercises|completed workouts|regular sets)\b/);
});
