import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { BodyLog } from './BodyLog';
import { RoutineEditor } from './RoutineEditor';
import { WorkoutEditor } from './WorkoutEditor';

/*
 * Two unconfirmed saves that both land: the first under the form's ID, then, after a reload, changed values under a
 * fresh ID (a stored record is never replaced). After a second reload the person saves the changed values again. The
 * form must have moved to the fresh ID, or that save adds the changed values a second time.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement; let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
beforeEach(() => {
  repository = createWorkoutRepository(new IDBFactory()); store = createWorkoutStore(repository);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

/** The next save is stored, but the app hears a failure, as when the commit finishes after the 10 s bound. */
function nextSaveLandsUnconfirmed() {
  const save = repository.save;
  vi.spyOn(repository, 'save').mockImplementationOnce(async (revision, next) => {
    await save(revision, next);
    throw new WorkoutError('storage', 'The save or read could not be confirmed. Reload saved workouts before trying again.');
  });
}
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(s => { if (!s.busy) { off(); resolve(); } }); });
}
const reload = () => act(async () => { await store.getState().load(); });
const control = (text: string) => document.getElementById([...container.querySelectorAll('label')].find(l => l.textContent === text)!.htmlFor) as HTMLInputElement;
async function type(text: string, value: string) {
  const el = control(text);
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); });
}
const submit = (form: string) => act(async () => { container.querySelector<HTMLFormElement>(`form[aria-label="${form}"]`)!.requestSubmit(); await idle(); });
/** Saves, changes one field, saves again, each landing unconfirmed with a reload after it, then saves once more. */
async function twoTimeoutsThenRetry(form: string, field: string, first: string, changed: string) {
  await type(field, first);
  nextSaveLandsUnconfirmed(); await submit(form); await reload();
  await type(field, changed);
  nextSaveLandsUnconfirmed(); await submit(form); await reload();
  expect(control(field).value).toBe(changed);
  await submit(form);
}
async function activeWorkout(exercises = [{ id: 'e1', name: 'Bench press', sets: [] }]) {
  await repository.save(0, { ...emptyWorkoutData(), active: { id: 'w', name: 'Push', unit: 'kg', startedAt: 1, finishedAt: null, exercises } });
  await store.getState().load();
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
}

it('body log: saves the changed entry once after it too timed out', async () => {
  await store.getState().load();
  await act(async () => root.render(<BodyLog store={store} onHome={() => {}} />));
  await act(async () => { [...container.querySelectorAll('button')].find(b => b.textContent === 'Add entry')!.click(); });
  await twoTimeoutsThenRetry('Save body log entry', 'Body weight (lb)', '190', '191');
  expect(container.textContent).toContain('Body log entry saved.');
  expect((await repository.load()).bodyLog?.map(entry => entry.weight)).toEqual([190, 191]);
});

// Log set and Add exercise settle a landed save at the reload instead (see WorkoutEditor.retry.test.tsx): after it
// the form takes a new ID, so a later press is the next record and there is nothing to follow.
async function landsThenReload(form: string) { nextSaveLandsUnconfirmed(); await submit(form); await reload(); }

it('Log set: settles each of two unconfirmed sets at its reload', async () => {
  await activeWorkout();
  await type('Weight (kg)', '60'); await type('Reps', '8');
  await landsThenReload('Log a set for Bench press');
  expect(container.textContent).toContain('Set 1 was saved: 8 reps at 60 kg.');
  await type('Reps', '6');
  await landsThenReload('Log a set for Bench press');
  expect(container.textContent).toContain('Set 2 was saved: 6 reps at 60 kg.');
  expect((await repository.load()).active!.exercises[0].sets.map(set => set.reps)).toEqual([8, 6]);
});

it('Add exercise: settles each of two unconfirmed adds at its reload', async () => {
  await activeWorkout([]);
  await type('Exercise name', 'Squat');
  await landsThenReload('Add an exercise');
  expect(control('Exercise name').value).toBe('');
  await type('Exercise name', 'Front squat');
  await landsThenReload('Add an exercise');
  expect(control('Exercise name').value).toBe('');
  expect(container.textContent).toContain('Front squat was added.');
  expect((await repository.load()).active!.exercises.map(e => e.name)).toEqual(['Squat', 'Front squat']);
});

it('new routine: creates the changed routine once after it too timed out', async () => {
  await store.getState().load();
  await act(async () => root.render(<RoutineEditor store={store} expectedRevision={0} onClose={() => {}} />));
  await type('Exercise 1 name', 'Row');
  await twoTimeoutsThenRetry('Save routine', 'Routine name', 'Pull day', 'Back day');
  expect((await repository.load()).routines?.map(r => r.name)).toEqual(['Pull day', 'Back day']);
});
