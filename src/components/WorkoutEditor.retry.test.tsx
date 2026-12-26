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

it('logs a set once when Log set is pressed again after an unconfirmed save that landed and an in-place reload', async () => {
  const store = await open();
  await type(input('Reps'), '8'); await type(input('Weight (kg)'), '60');
  nextSaveLandsUnconfirmed();
  await logSet(store);
  expect(container.querySelector('form[aria-label="Log a set for Bench press"] [role="alert"]')?.textContent).toContain('could not be confirmed');
  expect(await storedSets()).toEqual([[8, 60]]);

  // The app's Reload saved workouts button reloads in place, so the typed values stay in the form.
  await act(async () => { await store.getState().load(); });
  expect(input('Reps').value).toBe('8');
  await logSet(store);

  expect(await storedSets()).toEqual([[8, 60]]);
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(container.textContent).toContain('Set 1 saved: 8 reps at 60 kg.');
});

it('logs the same values again as a new set after a confirmed Log set', async () => {
  const store = await open();
  await type(input('Reps'), '8'); await type(input('Weight (kg)'), '60');
  for (let set = 0; set < 3; set++) await logSet(store);
  expect(await storedSets()).toEqual([[8, 60], [8, 60], [8, 60]]);
  expect(container.textContent).toContain('Set 3 saved');
});

it('logs a warm-up row once when it is added again after an unconfirmed save that landed', async () => {
  const store = await open();
  await act(async () => { btn('Suggest warm-up sets for Bench press').click(); });
  await type(input('Working weight (kg)'), '100');
  await act(async () => { btn('Build suggestion').click(); });
  const rows = container.querySelectorAll('ol li').length;
  expect(rows).toBeGreaterThan(1);
  nextSaveLandsUnconfirmed();
  await act(async () => { btn('Add these warm-up sets').click(); await idle(store); });
  // The first row landed but reported a failure, so every row stays in the panel.
  expect(container.querySelectorAll('ol li')).toHaveLength(rows);
  expect(await storedSets()).toHaveLength(1);

  await act(async () => { await store.getState().load(); });
  await act(async () => { btn('Add these warm-up sets').click(); });
  await settle(store);
  expect(await storedSets()).toHaveLength(rows);
  expect((await repository.load()).active!.exercises[0].sets.every(set => set.kind === 'warmup')).toBe(true);
});

async function addExercise(store: WorkoutStore) {
  await act(async () => { container.querySelector<HTMLFormElement>('form[aria-label="Add an exercise"]')!.requestSubmit(); await idle(store); });
}
const storedNames = async () => (await repository.load()).active!.exercises.map(e => e.name);

it('adds an exercise once when Add exercise is pressed again after an unconfirmed save that landed', async () => {
  const store = await open([]);
  await type(input('Exercise name'), 'Squat');
  nextSaveLandsUnconfirmed();
  await addExercise(store);
  expect(await storedNames()).toEqual(['Squat']);
  // The failed add keeps the typed name, and the in-place reload keeps it too.
  await act(async () => { await store.getState().load(); });
  expect(input('Exercise name').value).toBe('Squat');
  await addExercise(store);

  expect(await storedNames()).toEqual(['Squat']);
  expect(container.querySelectorAll('section[aria-label="Squat"]')).toHaveLength(1);
  expect(input('Exercise name').value).toBe('');
});

it('adds the same exercise name twice as two exercises after confirmed adds', async () => {
  const store = await open([]);
  for (let add = 0; add < 2; add++) { await type(input('Exercise name'), 'Curl'); await addExercise(store); }
  expect(await storedNames()).toEqual(['Curl', 'Curl']);
});

it('logs a changed warm-up row once after its fresh-ID save timed out too', async () => {
  const store = await open();
  await act(async () => { btn('Suggest warm-up sets for Bench press').click(); });
  await type(input('Working weight (kg)'), '100');
  await act(async () => { btn('Build suggestion').click(); });
  const rows = container.querySelectorAll('ol li').length;
  nextSaveLandsUnconfirmed();
  await act(async () => { btn('Add these warm-up sets').click(); await idle(store); });
  await act(async () => { await store.getState().load(); });
  // Changed reps go under a fresh ID, and that save lands unconfirmed too; the row must follow that ID.
  await type(input('Warm-up 1 reps'), '9');
  nextSaveLandsUnconfirmed();
  await act(async () => { btn('Add these warm-up sets').click(); await idle(store); });
  await act(async () => { await store.getState().load(); });
  await act(async () => { btn('Add these warm-up sets').click(); });
  await settle(store);
  const reps = (await repository.load()).active!.exercises[0].sets.map(set => set.reps);
  expect(reps).toHaveLength(rows + 1);
  expect(reps.filter(count => count === 9)).toHaveLength(1);
});
