// @vitest-environment node
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import type { RoutineInput, WorkoutRoutine } from '@/types/workout';
import { saveThatLandsAfterTheTimeout } from '@/testLandedSave';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

let repository: ReturnType<typeof createWorkoutRepository>;
let ids: number;
async function open(routines: WorkoutRoutine[] = []) {
  if (routines.length) await repository.save(0, { ...emptyWorkoutData(), routines });
  const store = createWorkoutStore(repository, { id: () => `id-${++ids}`, now: () => 1000 });
  await store.getState().load();
  return store;
}
// A superset under a draft group ID, as the routine editor sends it; the store gives it a fresh ID on every save.
const input: RoutineInput = { name: ' Upper day ', unit: 'kg', exercises: [{ name: 'Bench press', targetSets: 3, superset: 'draft-group-1' },
  { name: 'Row', superset: 'draft-group-1' }, { name: 'Dip', bodyweight: true, targetWeight: -10 }] };
const names = async () => ((await repository.load()).routines ?? []).map(r => [r.id, r.name]);
beforeEach(() => { repository = createWorkoutRepository(new IDBFactory()); ids = 0; });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('creates a timed-out routine once when the same form saves it again after the reload', async () => {
  const store = await open();
  const failed = await saveThatLandsAfterTheTimeout(() => store.getState().createRoutine(input, 'form-1'));
  expect(failed).toEqual({ ok: false, message: expect.stringContaining('could not be confirmed'), id: 'form-1' });
  const landed = await repository.load();
  expect(landed.routines).toHaveLength(1);

  expect(await store.getState().load()).toEqual({ ok: true });
  // Its exercise and superset IDs were drawn afresh, so only the values the person entered are compared.
  expect(await store.getState().createRoutine(input, 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(await repository.load()).toEqual(landed);
  expect(store.getState().data.revision).toBe(landed.revision);
});

it('keeps two routines that share a name when they come from two forms', async () => {
  const store = await open();
  expect(await store.getState().createRoutine(input, 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(await store.getState().createRoutine(input, 'form-2')).toEqual({ ok: true, id: 'form-2' });
  expect(await names()).toEqual([['form-1', 'Upper day'], ['form-2', 'Upper day']]);
});

it('adds changed values as a new routine and leaves the landed one unchanged', async () => {
  const store = await open();
  await saveThatLandsAfterTheTimeout(() => store.getState().createRoutine(input, 'form-1'));
  await store.getState().load();
  const landed = (await repository.load()).routines![0];
  // Ungrouping the superset, or another target, is a change even with the same name.
  const changes: RoutineInput[] = [
    { ...input, exercises: [{ name: 'Bench press', targetSets: 3 }, { name: 'Row' }, input.exercises[2]] },
    { ...input, exercises: [{ ...input.exercises[0], targetSets: 4 }, ...input.exercises.slice(1)] },
  ];
  for (const change of changes) expect((await store.getState().createRoutine(change, 'form-1')).ok).toBe(true);
  const stored = (await repository.load()).routines!;
  expect(stored).toHaveLength(3);
  expect(stored[0]).toEqual(landed);
  expect(stored.slice(1).map(r => r.id)).not.toContain('form-1');
});

it('adds the routine under the form ID when the timed-out write never landed', async () => {
  const store = await open();
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  expect((await store.getState().createRoutine(input, 'form-1')).ok).toBe(false);
  await store.getState().load();
  expect(await store.getState().createRoutine(input, 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(await names()).toEqual([['form-1', 'Upper day']]);
});

it('refuses a routine ID that is not text before writing', async () => {
  const store = await open();
  expect(await store.getState().createRoutine(input, 7 as never)).toEqual({ ok: false, message: expect.stringContaining('routine ID is invalid') });
  expect(store.getState().needsReload).toBe(false);
  expect(await names()).toEqual([]);
});

it('at 100 routines, writes nothing for an identical retry and refuses a changed one', async () => {
  const full = Array.from({ length: 99 }, (_, i): WorkoutRoutine => ({ id: `r${i}`, name: 'Plan', unit: 'lb', exercises: [{ id: `x${i}`, name: 'Row' }] }));
  const store = await open(full);
  await saveThatLandsAfterTheTimeout(() => store.getState().createRoutine(input, 'form-1'));
  await store.getState().load();
  const before = await repository.load();
  expect(await store.getState().createRoutine(input, 'form-1')).toEqual({ ok: true, id: 'form-1' });
  expect(await store.getState().createRoutine({ ...input, name: 'Lower day' }, 'form-1'))
    .toEqual({ ok: false, message: expect.stringContaining('already have 100 routines') });
  expect(await repository.load()).toEqual(before);
});
