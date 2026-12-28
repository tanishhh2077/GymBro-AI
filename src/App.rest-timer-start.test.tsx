import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout } from '@/types/workout';
import { settleLoadingScreen } from './testNavigation';
import { waitUntil } from './testWait';
import App from './App';

const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
env.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
const finished: Workout = { id: 'done', name: 'Push day', unit: 'kg', startedAt: 1000, finishedAt: 2000,
  exercises: [{ id: 'done-e', name: 'Bench press', sets: [{ id: 'done-s', reps: 5, weight: 60 }] }] };
beforeEach(async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  localStorage.setItem('gymbro-intro-v1', 'seen');
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), history: [finished],
    routines: [{ id: 'r1', name: 'Upper day', unit: 'kg', exercises: [{ id: 're1', name: 'Bench press' }] }] });
  store = createWorkoutStore(repository);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<App workouts={store} />));
  await waitUntil(() => store.getState().loaded, 'saved workouts load');
});
afterEach(async () => {
  env.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.restoreAllMocks();
});
const button = (name: string) => {
  const found = [...container.querySelectorAll('button')].find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === name);
  if (!found) throw new Error(`Missing button: ${name}`); return found;
};
async function open(name: string) { await act(async () => button(name).click()); await settleLoadingScreen(); }
function screen() {
  const timer = container.querySelector('section.rest-panel');
  // The lifting screens show the rest themselves and keep the timer's own panel hidden.
  const lifting = !!container.querySelector('.app-lifting');
  return { heading: container.querySelector('main h1')?.textContent,
    timer: !timer ? 'none' : lifting ? 'hidden' : timer.classList.contains('rest-panel--docked') ? 'docked' : 'undocked' };
}
/**
 * A browser paints only between tasks, so the screen once the save's task has run its promise
 * callbacks is what the next frame shows. Press a start button outside act(), as a phone does, and
 * read the screen fifty promise turns after the workout appears: far more than the save's own
 * callbacks need, but still within that task, before any render React queued for later.
 */
async function screenBeforeNextPaint(name: string) {
  const target = button(name);
  env.IS_REACT_ACT_ENVIRONMENT = false;
  const seen = new Promise<ReturnType<typeof screen>>(resolve => {
    const off = store.subscribe(async state => {
      if (!state.data.active) return;
      off();
      for (let turn = 0; turn < 50; turn++) await Promise.resolve();
      resolve(screen());
    });
  });
  target.click();
  // jsdom keeps reporting the finished click as window.event, which React would read as an urgent
  // update and render at once. A browser reports no event once the click has been handled.
  vi.spyOn(window, 'event', 'get').mockReturnValue(undefined);
  const result = await seen;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  await waitUntil(() => screen().timer === 'hidden', 'the workout opens on the lifting screens');
  return result;
}

it.each([
  ['Routines', 'Start routine Upper day', 'Upper day', async () => { await open('Manage routines'); }],
  ['Home', 'Start routine Upper day', 'Upper day', async () => {}],
  ['Home', 'Repeat last workout', 'Push day', async () => {}],
  ['History', 'Repeat workout', 'Push day', async () => {
    await open('History');
    await act(async () => container.querySelector<HTMLButtonElement>('[data-workout-id="done"]')!.click());
  }],
])('opens the new workout from %s with %s before the old screen can show an undocked rest timer', async (_from, press, heading, go) => {
  await go();
  expect(screen().timer).toBe('none');
  expect(await screenBeforeNextPaint(press)).toEqual({ heading, timer: 'hidden' });
  // Navigation focus still lands on the new workout's heading.
  expect(document.activeElement).toBe(container.querySelector('main h1'));
});

it('keeps the person on Routines with the error and no timer when starting fails', async () => {
  await open('Manage routines');
  vi.spyOn(repository, 'save').mockImplementationOnce(async () => {
    throw new WorkoutError('validation', 'Synthetic start failure.');
  });
  await act(async () => button('Start routine Upper day').click());
  await waitUntil(() => !store.getState().busy, 'the failed start settles');
  expect(screen()).toEqual({ heading: 'Routines', timer: 'none' });
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Synthetic start failure.');
});
