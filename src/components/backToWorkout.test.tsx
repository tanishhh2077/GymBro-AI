import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout } from '@/types/workout';
import { BodyLog } from './BodyLog';
import { HelpCenter } from './HelpCenter';
import { WorkoutBackup } from './WorkoutBackup';
import { WorkoutProgress } from './WorkoutProgress';
import { WorkoutSummary } from './WorkoutSummary';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
beforeEach(async () => {
  const repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

const finished: Workout = { id: 'w', name: 'Upper', unit: 'kg', startedAt: 0, finishedAt: 60_000,
  exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 5, weight: 60 }] }] };

// The bottom tab and the screen these buttons open are both called Workout; no screen is called Home.
it.each<[string, (onHome: () => void) => ReactElement]>([
  ['Help', onHome => <HelpCenter onClose={onHome} />],
  ['Backup and restore', onHome => <WorkoutBackup store={store} onHome={onHome} />],
  ['Progress', onHome => <WorkoutProgress data={emptyWorkoutData()} available store={store} onHome={onHome} onWorkout={() => {}} onHistory={() => {}} />],
  ['Workout summary', onHome => <WorkoutSummary data={{ ...emptyWorkoutData(), history: [finished] }} id="w" available onHome={onHome} onHistory={() => {}} />],
  ['Missing workout summary', onHome => <WorkoutSummary data={emptyWorkoutData()} id="gone" available onHome={onHome} onHistory={() => {}} />],
  ['Body log', onHome => <BodyLog store={store} onHome={onHome} />],
])('names the Workout tab on the %s back button', async (_screen, screen) => {
  const onHome = vi.fn();
  await act(async () => root.render(screen(onHome)));
  const buttons = [...container.querySelectorAll('button')];
  expect(buttons.filter(button => /home/i.test(`${button.textContent} ${button.getAttribute('aria-label') ?? ''}`))).toEqual([]);
  const back = buttons.filter(button => button.textContent === 'Back to Workout');
  expect(back).toHaveLength(1);
  // An aria-label, if any, must say what the button shows.
  expect(back[0].getAttribute('aria-label') ?? back[0].textContent).toBe('Back to Workout');
  await act(async () => back[0].click());
  expect(onHome).toHaveBeenCalledOnce();
});
