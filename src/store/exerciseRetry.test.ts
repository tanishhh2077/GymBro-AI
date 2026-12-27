// @vitest-environment node
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import type { WorkoutExercise } from '@/types/workout';
import { saveThatLandsAfterTheTimeout } from '@/testLandedSave';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

let repository: ReturnType<typeof createWorkoutRepository>;
let ids: number;
async function open(exercises: WorkoutExercise[] = []) {
  await repository.save(0, { ...emptyWorkoutData(), active: { id: 'w1', name: 'Push', unit: 'kg', startedAt: 1, finishedAt: null, exercises } });
  const store = createWorkoutStore(repository, { id: () => `id-${++ids}`, now: () => 1000 });
  await store.getState().load();
  return store;
}
const stored = async () => (await repository.load()).active!.exercises;
beforeEach(() => { repository = createWorkoutRepository(new IDBFactory()); ids = 0; });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('adds a timed-out exercise once when the same form adds it again after the reload', async () => {
  const store = await open();
  const failed = await saveThatLandsAfterTheTimeout(() => store.getState().addExercise('Bench press', 'form-1'));
  expect(failed).toEqual({ ok: false, message: expect.stringContaining('could not be confirmed'), id: 'form-1' });
  expect(await stored()).toEqual([{ id: 'form-1', name: 'Bench press', sets: [] }]);

  expect(await store.getState().load()).toEqual({ ok: true });
  const revision = store.getState().data.revision;
  // The name is compared as the store cleans it.
  expect(await store.getState().addExercise(' Bench press ', 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(store.getState().data.revision).toBe(revision);
  expect(await stored()).toEqual([{ id: 'form-1', name: 'Bench press', sets: [] }]);
});

it('adds the same name again as a new exercise once the form takes a new ID', async () => {
  const store = await open();
  expect(await store.getState().addExercise('Curl', 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(await store.getState().addExercise('Curl', 'form-2')).toEqual({ ok: true, id: 'form-2' });
  expect((await stored()).map(e => [e.id, e.name])).toEqual([['form-1', 'Curl'], ['form-2', 'Curl']]);
});

it('adds a changed name, or the same name after the landed exercise changed, under a fresh ID', async () => {
  const store = await open();
  await saveThatLandsAfterTheTimeout(() => store.getState().addExercise('Bench press', 'form-1'));
  await store.getState().load();
  expect(await store.getState().addExercise('Incline press', 'form-1')).toEqual({ ok: true, id: 'id-1' });
  // A set logged on the landed exercise makes it a different record, which is never replaced.
  await store.getState().addSet('form-1', 5, 100);
  expect(await store.getState().addExercise('Bench press', 'form-1')).toEqual({ ok: true, id: 'id-3' });
  expect((await stored()).map(e => [e.id, e.name, e.sets.length])).toEqual([['form-1', 'Bench press', 1],
    ['id-1', 'Incline press', 0], ['id-3', 'Bench press', 0]]);
});

it('never reuses an ID that names a set of the active workout', async () => {
  const store = await open([{ id: 'e1', name: 'Row', sets: [{ id: 'form-1', reps: 5, weight: 50 }] }]);
  expect(await store.getState().addExercise('Row', 'form-1')).toEqual({ ok: true, id: 'id-1' });
});

it('adds the exercise under the form ID when the timed-out write never landed', async () => {
  const store = await open();
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  expect((await store.getState().addExercise('Squat', 'form-1')).ok).toBe(false);
  await store.getState().load();
  expect(await store.getState().addExercise('Squat', 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(await stored()).toEqual([{ id: 'form-1', name: 'Squat', sets: [] }]);
});

it('refuses an exercise ID that is not text before writing', async () => {
  const store = await open();
  expect(await store.getState().addExercise('Squat', 7 as never)).toEqual({ ok: false, message: expect.stringContaining('exercise ID is invalid') });
  expect(store.getState().needsReload).toBe(false);
  expect(await stored()).toEqual([]);
});

it('at 100 exercises, writes nothing for an identical retry and refuses a changed one', async () => {
  const store = await open(Array.from({ length: 99 }, (_, i) => ({ id: `e${i}`, name: 'Row', sets: [] })));
  await saveThatLandsAfterTheTimeout(() => store.getState().addExercise('Squat', 'form-1'));
  await store.getState().load();
  const before = await repository.load();
  expect(await store.getState().addExercise('Squat', 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(await store.getState().addExercise('Dip', 'form-1')).toEqual({ ok: false, message: expect.stringContaining('already has 100 exercises') });
  expect(await repository.load()).toEqual(before);
});
