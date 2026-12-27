// @vitest-environment node
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import type { WorkoutSet } from '@/types/workout';
import { saveThatLandsAfterTheTimeout } from '@/testLandedSave';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

let repository: ReturnType<typeof createWorkoutRepository>;
let ids: number;
async function open(sets: WorkoutSet[] = []) {
  await repository.save(0, { ...emptyWorkoutData(), active: { id: 'w1', name: 'Push', unit: 'kg', startedAt: 1, finishedAt: null,
    exercises: [{ id: 'e1', name: 'Bench press', sets }, { id: 'e2', name: 'Dip', sets: [] }] } });
  const store = createWorkoutStore(repository, { id: () => `id-${++ids}`, now: () => 1000 });
  await store.getState().load();
  return store;
}
const stored = async (exercise = 'e1') => (await repository.load()).active!.exercises.find(e => e.id === exercise)!.sets;
beforeEach(() => { repository = createWorkoutRepository(new IDBFactory()); ids = 0; });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('logs a timed-out set once when the same form logs it again after the reload', async () => {
  const store = await open();
  const failed = await saveThatLandsAfterTheTimeout(() => store.getState().addSet('e1', 8, 60, 'regular', 8, 'form-1'));
  expect(failed).toEqual({ ok: false, message: expect.stringContaining('could not be confirmed'), id: 'form-1' });
  expect(store.getState().needsReload).toBe(true);
  // The write landed even though the app was told it failed.
  expect(await stored()).toEqual([{ id: 'form-1', reps: 8, weight: 60, rpe: 8 }]);

  expect(await store.getState().load()).toEqual({ ok: true });
  const revision = store.getState().data.revision;
  expect(await store.getState().addSet('e1', 8, 60, 'regular', 8, 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(store.getState().data.revision).toBe(revision);
  expect(await stored()).toEqual([{ id: 'form-1', reps: 8, weight: 60, rpe: 8 }]);
});

it('logs two genuinely identical sets when the form takes a new ID after the first', async () => {
  const store = await open();
  // 3 x 8 at 60 kg: each Log set after a confirmed save carries a new form ID.
  for (const form of ['form-1', 'form-2', 'form-3']) {
    expect(await store.getState().addSet('e1', 8, 60, 'regular', undefined, form)).toEqual({ ok: true, id: form });
  }
  expect(await stored()).toEqual(['form-1', 'form-2', 'form-3'].map(id => ({ id, reps: 8, weight: 60 })));
});

it('adds changed values as a new set and leaves the landed one unchanged', async () => {
  const store = await open();
  await saveThatLandsAfterTheTimeout(() => store.getState().addSet('e1', 8, 60, 'regular', undefined, 'form-1'));
  await store.getState().load();
  // The open form was changed before saving again, so this is a different set; the stored one is never replaced.
  expect(await store.getState().addSet('e1', 6, 62.5, 'regular', undefined, 'form-1')).toEqual({ ok: true, id: 'id-1' });
  expect(await stored()).toEqual([{ id: 'form-1', reps: 8, weight: 60 }, { id: 'id-1', reps: 6, weight: 62.5 }]);
});

it('treats a different set type or effort rating as changed values', async () => {
  const store = await open([{ id: 'form-1', reps: 8, weight: 60 }]);
  expect(await store.getState().addSet('e1', 8, 60, 'warmup', undefined, 'form-1')).toEqual({ ok: true, id: 'id-1' });
  expect(await store.getState().addSet('e1', 8, 60, 'regular', 7, 'form-1')).toEqual({ ok: true, id: 'id-2' });
  expect((await stored()).map(set => set.id)).toEqual(['form-1', 'id-1', 'id-2']);
});

it('never reuses an ID that names another exercise or another exercise\'s set', async () => {
  const store = await open([{ id: 'form-1', reps: 8, weight: 60 }]);
  // The same values in another exercise are another set; the workout's exercise and set IDs must stay distinct.
  expect(await store.getState().addSet('e2', 8, 60, 'regular', undefined, 'form-1')).toEqual({ ok: true, id: 'id-1' });
  expect(await store.getState().addSet('e2', 8, 60, 'regular', undefined, 'e1')).toEqual({ ok: true, id: 'id-2' });
  expect((await stored('e2')).map(set => set.id)).toEqual(['id-1', 'id-2']);
});

it('adds the set under the form ID when the timed-out write never landed', async () => {
  const store = await open();
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  expect((await store.getState().addSet('e1', 8, 60, 'regular', undefined, 'form-1')).ok).toBe(false);
  expect(await stored()).toEqual([]);
  await store.getState().load();
  expect(await store.getState().addSet('e1', 8, 60, 'regular', undefined, 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(await stored()).toEqual([{ id: 'form-1', reps: 8, weight: 60 }]);
});

it('refuses a set ID that is not text before writing', async () => {
  const store = await open();
  const result = await store.getState().addSet('e1', 8, 60, 'regular', undefined, 7 as never);
  expect(result).toEqual({ ok: false, message: expect.stringContaining('set ID is invalid') });
  expect(store.getState().needsReload).toBe(false);
  expect(await stored()).toEqual([]);
});

it('at 100 sets, writes nothing for an identical retry and refuses a changed one', async () => {
  const full = Array.from({ length: 99 }, (_, i) => ({ id: `s${i}`, reps: 5, weight: 50 }));
  const store = await open(full);
  await saveThatLandsAfterTheTimeout(() => store.getState().addSet('e1', 8, 60, 'regular', undefined, 'form-1'));
  await store.getState().load();
  const before = await repository.load();
  expect(await store.getState().addSet('e1', 8, 60, 'regular', undefined, 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(await store.getState().addSet('e1', 9, 60, 'regular', undefined, 'form-1'))
    .toEqual({ ok: false, message: expect.stringContaining('already has 100 sets') });
  expect(await repository.load()).toEqual(before);
});

it('without a form ID, logs every call as a new set as before', async () => {
  const store = await open();
  expect(await store.getState().addSet('e1', 8, 60)).toEqual({ ok: true });
  expect(await store.getState().addSet('e1', 8, 60)).toEqual({ ok: true });
  expect(await stored()).toEqual([{ id: 'id-1', reps: 8, weight: 60 }, { id: 'id-2', reps: 8, weight: 60 }]);
});
