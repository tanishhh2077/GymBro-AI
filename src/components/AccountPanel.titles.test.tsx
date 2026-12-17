import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AccountService } from '@/core/accountService';
import { emptyWorkoutData } from '@/core/workouts';
import { syncSnapshot, type SharedWorkoutSnapshot, type WorkoutCloud } from '@/core/workoutSync';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout, WorkoutData, WorkoutRoutine } from '@/types/workout';
import { labelInNameMismatches } from '@/testNames';
import { AccountPanel } from './AccountPanel';
import { distinctTitles } from './distinctTitles';

// Passes through to the real titles; the spy only counts how often the panel rebuilds them.
vi.mock('./distinctTitles', async original => {
  const actual = await original<typeof import('./distinctTitles')>();
  return { ...actual, distinctTitles: vi.fn(actual.distinctTitles) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let shared: SharedWorkoutSnapshot;
let cloud: WorkoutCloud;
// Local-time dates, so two workouts meant for one day share a day in every time zone.
const finished = (id: string, name: string, startedAt: Date): Workout => ({ id, name, unit: 'kg', startedAt: startedAt.getTime(),
  finishedAt: startedAt.getTime() + 3_600_000, exercises: [{ id: `${id}-e`, name: 'Bench press', sets: [{ id: `${id}-s`, reps: 5, weight: 100 }] }] });
const routine = (id: string, name: string, exercises: string[]): WorkoutRoutine => ({ id, name, unit: 'kg',
  exercises: exercises.map((exercise, index) => ({ id: `${id}-${index}`, name: exercise, targetSets: 3 })) });
const day = (time: number) => new Date(time).toLocaleDateString();
const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/ /g, ' ');

/**
 * Syncs the library once so the baseline and the cloud hold it, then edits every record differently on this phone and
 * in the cloud, so each one is a conflict.
 */
async function conflicting(history: Workout[], routines: WorkoutRoutine[], active: Workout | null = null) {
  const repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  await repository.save(0, { ...emptyWorkoutData(), history, routines, active });
  await store.getState().load();
  shared = { revision: 0, data: emptyWorkoutData() };
  cloud = { read: async () => shared, write: vi.fn(async (revision: number, data) => {
    if (revision !== shared.revision) throw new Error('stale');
    shared = { revision: revision + 1, data: syncSnapshot(data) }; return shared;
  }) };
  expect((await store.getState().confirmSync(await store.getState().previewSync(cloud), {}, cloud)).ok).toBe(true);
  const edit = (data: WorkoutData, note: string): WorkoutData => ({ ...data, history: data.history.map(item => ({ ...item, note })),
    active: data.active && { ...data.active, note },
    routines: data.routines?.map(item => ({ ...item, exercises: item.exercises.map(exercise => ({ ...exercise, targetReps: note === 'Device' ? 5 : 8 })) })) });
  await repository.save(store.getState().data.revision, edit(store.getState().data, 'Device'));
  await store.getState().load();
  shared = { revision: shared.revision + 1, data: edit(shared.data, 'Cloud') };
}

beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

const service = (): AccountService => ({ namespace: 'test', getAccount: async () => null, subscribe: () => () => {},
  sendCode: async () => {}, verifyCode: async () => ({ id: 'a', email: 'lifter@example.test' }), signOut: async () => {}, cloud: () => cloud });
async function titles() {
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  const preview = [...container.querySelectorAll('button')].find(item => item.textContent === 'Preview sync')!;
  await act(async () => preview.click());
  for (let index = 0; index < 5; index++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  return [...container.querySelectorAll('[aria-label="Sync preview"] fieldset[role="radiogroup"] > legend')].map(legend => legend.textContent);
}

it('tells apart workout conflicts with one name by completion date, then start time', async () => {
  const history = [finished('w1', 'Push day', new Date(2026, 11, 3, 18)), finished('w2', 'Push day', new Date(2026, 11, 5, 18)),
    finished('w3', 'Pull day', new Date(2026, 11, 4, 7, 30)), finished('w4', 'Pull day', new Date(2026, 11, 4, 18, 5)),
    finished('w5', 'Legs', new Date(2026, 11, 6, 18))];
  const active = { ...finished('a1', 'Push day', new Date(2026, 11, 7, 9)), finishedAt: null };
  await conflicting(history, [], active);
  const [push1, push2, pull1, pull2] = history;
  // The order of the conflicts is not what this test checks.
  expect((await titles()).sort()).toEqual([
    `Conflict · Push day · completed ${day(push1.finishedAt!)}`,
    `Conflict · Push day · completed ${day(push2.finishedAt!)}`,
    `Conflict · Push day · active, started ${day(active.startedAt)}`,
    // The same day, so the start time tells them apart.
    `Conflict · Pull day · completed ${day(pull1.finishedAt!)} · started ${time(pull1.startedAt)}`,
    `Conflict · Pull day · completed ${day(pull2.finishedAt!)} · started ${time(pull2.startedAt)}`,
    // A name no other conflict has keeps the short title.
    'Conflict · Legs',
  ].sort());
});

it('names the start day too when a workout started the day before it was completed', async () => {
  // Both completed on Dec 4; the late one ran from 11:30 PM on Dec 3 to 12:30 AM.
  const overnight = finished('w1', 'Push day', new Date(2026, 11, 3, 23, 30));
  const evening = finished('w2', 'Push day', new Date(2026, 11, 4, 18));
  await conflicting([overnight, evening], []);
  expect((await titles()).sort()).toEqual([
    `Conflict · Push day · completed ${day(overnight.finishedAt!)} · started ${day(overnight.startedAt)} at ${time(overnight.startedAt)}`,
    // Started on the day it was completed, so the start time alone stays as before.
    `Conflict · Push day · completed ${day(evening.finishedAt!)} · started ${time(evening.startedAt)}`,
  ].sort());
});

it('tells apart routine conflicts with one name by exercise count, then first exercise, and a routine from a workout', async () => {
  const routines = [routine('r1', 'Upper', ['Bench press', 'Row']), routine('r2', 'Upper', ['Bench press', 'Row', 'Curl']),
    routine('r3', 'Lower', ['Squat', 'Calf raise']), routine('r4', 'Lower', ['Deadlift', 'Calf raise']),
    routine('r5', 'Push day', ['Bench press', 'Dip', 'Fly']), routine('r6', 'Arms', ['Curl'])];
  const workout = finished('w1', 'Push day', new Date(2026, 11, 3, 18));
  await conflicting([workout], routines);
  expect((await titles()).sort()).toEqual([
    'Conflict · Upper · routine with 2 exercises',
    'Conflict · Upper · routine with 3 exercises',
    // The same count, so the first exercise tells them apart.
    'Conflict · Lower · routine with 2 exercises · starts with Squat',
    'Conflict · Lower · routine with 2 exercises · starts with Deadlift',
    // A workout started from a routine often shares its name.
    'Conflict · Push day · routine with 3 exercises',
    `Conflict · Push day · completed ${day(workout.finishedAt!)}`,
    'Conflict · Arms',
  ].sort());
});

it('keeps the conflict titles through a choice instead of rebuilding them', async () => {
  const history = [finished('w1', 'Push day', new Date(2026, 11, 3, 18)), finished('w2', 'Push day', new Date(2026, 11, 5, 18))];
  await conflicting(history, [routine('r1', 'Upper', ['Bench press'])]);
  const before = await titles();
  const built = vi.mocked(distinctTitles).mock.calls.length;
  // A review measured 70 to 100 ms per tap at 1101 conflicts, most of it formatting a date for each workout title.
  const cloudChoice = container.querySelector<HTMLInputElement>('fieldset[role="radiogroup"] input[value="cloud"]')!;
  await act(async () => cloudChoice.click());
  expect(cloudChoice.checked).toBe(true);
  expect(vi.mocked(distinctTitles).mock.calls.length).toBe(built);
  expect([...container.querySelectorAll('[aria-label="Sync preview"] fieldset[role="radiogroup"] > legend')].map(legend => legend.textContent))
    .toEqual(before);
});

// Voice control finds a control by the words a person sees, so every choice and button in the preview holds them.
it('names every sync preview button and conflict choice with its visible words', async () => {
  await conflicting([finished('w1', 'Push day', new Date(2026, 11, 3, 18))], [routine('r1', 'Upper', ['Bench press'])]);
  expect(await titles()).toHaveLength(2);
  expect(container.querySelectorAll('fieldset[role="radiogroup"] input[type="radio"]').length).toBeGreaterThan(0);
  expect(labelInNameMismatches(container)).toEqual([]);
});
