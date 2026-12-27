import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout } from '@/types/workout';
import { WorkoutEditor } from './WorkoutEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement;
let repository: ReturnType<typeof createWorkoutRepository>;
beforeEach(() => {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  repository = createWorkoutRepository(new IDBFactory());
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

async function open(exercises: Workout['exercises'] = [{ id: 'e1', name: 'Bench press', sets: [] }]): Promise<WorkoutStore> {
  await repository.save(0, { ...emptyWorkoutData(),
    active: { id: 'w', name: 'Push', unit: 'kg', startedAt: 1000, finishedAt: null, exercises } });
  const store = createWorkoutStore(repository); await store.getState().load();
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
  return store;
}
/** The next save is stored, but the app hears a failure, as when the commit finishes after the 10 s bound. */
function nextSaveLandsUnconfirmed() {
  const save = repository.save;
  vi.spyOn(repository, 'save').mockImplementationOnce(async (revision, next) => {
    await save(revision, next);
    throw new WorkoutError('storage', 'The save or read could not be confirmed. Reload saved workouts before trying again.');
  });
}
function idle(store: WorkoutStore) {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(s => { if (!s.busy) { off(); resolve(); } }); });
}
// Warm-up rows save one after another; wait until a whole act() pass ends with no save running and no store change.
async function settle(store: WorkoutStore) {
  for (;;) {
    let changed = false;
    const off = store.subscribe(() => { changed = true; });
    await act(async () => { await idle(store); });
    off();
    if (!changed && !store.getState().busy) return;
  }
}
const byLabel = (text: string) => [...container.querySelectorAll('label')].find(l => l.textContent === text)!;
const input = (text: string) => document.getElementById(byLabel(text).htmlFor) as HTMLInputElement;
const btn = (name: string) => [...container.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
async function type(el: HTMLInputElement, value: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); });
}
async function logSet(store: WorkoutStore) {
  await act(async () => { container.querySelector<HTMLFormElement>('form[aria-label="Log a set for Bench press"]')!.requestSubmit(); await idle(store); });
}
const storedSets = async () => (await repository.load()).active!.exercises[0].sets.map(({ reps, weight }) => [reps, weight]);

const status = () => container.querySelector('section[aria-label="Bench press"] [role="status"]')?.textContent ?? '';
const alertText = () => container.querySelector('form[aria-label="Log a set for Bench press"] [role="alert"]')?.textContent ?? '';
/** Logs 8 x 60 with a save that lands but reports failure, then reloads in place as the Reload button does. */
async function landedSetThenReload(store: WorkoutStore) {
  await type(input('Reps'), '8'); await type(input('Weight (kg)'), '60');
  nextSaveLandsUnconfirmed();
  await logSet(store);
  expect(alertText()).toContain('could not be confirmed');
  expect(await storedSets()).toEqual([[8, 60]]);
  await act(async () => { await store.getState().load(); });
}

it('says a landed set was saved when the reload succeeds, and logs the next identical set as a new set', async () => {
  const store = await open();
  await landedSetThenReload(store);
  // The reload settles the unconfirmed save: the set is in the table, so the form says so and takes a new ID.
  const afterReload = { alert: alertText(), status: status(), reps: input('Reps').value };
  // The next set has the same values; it must be stored, not taken for a retry.
  await logSet(store);
  expect(await storedSets()).toEqual([[8, 60], [8, 60]]);
  expect(status()).toContain('Set 2 saved');
  expect(afterReload).toEqual({ alert: '', status: 'Set 1 was saved: 8 reps at 60 kg.', reps: '8' });
});

it('logs a third identical set after a landed set, a reload and Repeat last set', async () => {
  const store = await open();
  await landedSetThenReload(store);
  await act(async () => { btn('Repeat last set for Bench press').click(); await idle(store); });
  expect(await storedSets()).toEqual([[8, 60], [8, 60]]);
  await logSet(store);
  expect(await storedSets()).toEqual([[8, 60], [8, 60], [8, 60]]);
});

it('logs a set equal to the edited landed set as a new set', async () => {
  const store = await open();
  await landedSetThenReload(store);
  // Accept a discard prompt, so the edit opens whether or not the form counts its typed values as saved.
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await act(async () => { btn('Edit set 1 for Bench press').click(); });
  await type(input('Weight (kg)'), '62');
  await logSet(store);
  expect(await storedSets()).toEqual([[8, 62]]);
  // The form still holds 8 x 62, the values set 1 now has; logging them is the next set.
  await logSet(store);
  expect(await storedSets()).toEqual([[8, 62], [8, 62]]);
});

it('keeps the set ID when the reload shows the write never landed, and logs the set once', async () => {
  const store = await open();
  await type(input('Reps'), '8'); await type(input('Weight (kg)'), '60');
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  await logSet(store);
  await act(async () => { await store.getState().load(); });
  expect(status()).not.toContain('was saved');
  await logSet(store);
  expect(await storedSets()).toEqual([[8, 60]]);
});

it('logs the same values again as a new set after a confirmed Log set', async () => {
  const store = await open();
  await type(input('Reps'), '8'); await type(input('Weight (kg)'), '60');
  for (let set = 0; set < 3; set++) await logSet(store);
  expect(await storedSets()).toEqual([[8, 60], [8, 60], [8, 60]]);
  expect(container.textContent).toContain('Set 3 saved');
});

it('drops a landed warm-up row from the panel when the reload succeeds and adds the rest once', async () => {
  const store = await open();
  await act(async () => { btn('Suggest warm-up sets for Bench press').click(); });
  await type(input('Working weight (kg)'), '100');
  await act(async () => { btn('Build suggestion').click(); });
  const rows = container.querySelectorAll('ol li').length;
  expect(rows).toBeGreaterThan(1);
  nextSaveLandsUnconfirmed();
  await act(async () => { btn('Add these warm-up sets').click(); await idle(store); });
  // The first row landed but reported a failure, so every row stays in the panel until the reload.
  expect(container.querySelectorAll('ol li')).toHaveLength(rows);
  expect(await storedSets()).toHaveLength(1);

  await act(async () => { await store.getState().load(); });
  expect(container.querySelectorAll('ol li')).toHaveLength(rows - 1);
  expect(container.textContent).toContain('The unconfirmed warm-up set was saved.');
  await act(async () => { btn('Add these warm-up sets').click(); });
  await settle(store);
  expect(await storedSets()).toHaveLength(rows);
  expect((await repository.load()).active!.exercises[0].sets.every(set => set.kind === 'warmup')).toBe(true);
});

async function addExercise(store: WorkoutStore) {
  await act(async () => { container.querySelector<HTMLFormElement>('form[aria-label="Add an exercise"]')!.requestSubmit(); await idle(store); });
}
const storedNames = async () => (await repository.load()).active!.exercises.map(e => e.name);

it('says a landed exercise was added when the reload succeeds, and adds the same name again as a new one', async () => {
  const store = await open([]);
  await type(input('Exercise name'), 'Squat');
  nextSaveLandsUnconfirmed();
  await addExercise(store);
  expect(await storedNames()).toEqual(['Squat']);
  expect(input('Exercise name').value).toBe('Squat');
  // The reload settles the unconfirmed add: the exercise is on screen, so the field clears and says so.
  await act(async () => { await store.getState().load(); });
  const afterReload = { field: input('Exercise name').value,
    status: container.querySelector('form[aria-label="Add an exercise"] [role="status"]')?.textContent };
  expect(container.querySelectorAll('section[aria-label="Squat"]')).toHaveLength(1);
  // A second Squat (another variation, or a split session) is a new exercise.
  await type(input('Exercise name'), 'Squat');
  await addExercise(store);
  expect(await storedNames()).toEqual(['Squat', 'Squat']);
  expect(afterReload).toEqual({ field: '', status: 'Squat was added.' });
});

it('adds the same exercise name twice as two exercises after confirmed adds', async () => {
  const store = await open([]);
  for (let add = 0; add < 2; add++) { await type(input('Exercise name'), 'Curl'); await addExercise(store); }
  expect(await storedNames()).toEqual(['Curl', 'Curl']);
});

it('settles a landed warm-up row at each reload, also after a row was changed', async () => {
  const store = await open();
  await act(async () => { btn('Suggest warm-up sets for Bench press').click(); });
  await type(input('Working weight (kg)'), '100');
  await act(async () => { btn('Build suggestion').click(); });
  const rows = container.querySelectorAll('ol li').length;
  nextSaveLandsUnconfirmed();
  await act(async () => { btn('Add these warm-up sets').click(); await idle(store); });
  await act(async () => { await store.getState().load(); });
  // The next row, changed, lands unconfirmed as well, and the next reload settles it too.
  await type(input('Warm-up 1 reps'), '9');
  nextSaveLandsUnconfirmed();
  await act(async () => { btn('Add these warm-up sets').click(); await idle(store); });
  await act(async () => { await store.getState().load(); });
  expect(container.querySelectorAll('ol li')).toHaveLength(rows - 2);
  await act(async () => { btn('Add these warm-up sets').click(); });
  await settle(store);
  const reps = (await repository.load()).active!.exercises[0].sets.map(set => set.reps);
  expect(reps).toHaveLength(rows);
  expect(reps.filter(count => count === 9)).toHaveLength(1);
});
