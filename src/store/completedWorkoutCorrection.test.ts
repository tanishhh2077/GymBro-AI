import { IDBFactory } from 'fake-indexeddb';
import { expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';
import { resolveSetLink } from '@/core/setLinks';
import { summarizeWorkout } from '@/core/workoutSummary';
import { buildWorkoutProgress } from '@/core/workoutProgress';

async function setup() {
  const repository = createWorkoutRepository(new IDBFactory());
  const workout = { id: 'w', name: 'Upper', unit: 'kg' as const, startedAt: 100, finishedAt: 200,
    exercises: [{ id: 'e', name: 'Bench press', targetReps: 8, sets: [{ id: 's', reps: 8, weight: 60 }] }] };
  await repository.save(0, { ...emptyWorkoutData(), history: [workout] });
  const store = createWorkoutStore(repository); await store.getState().load();
  const input = { name: 'Corrected', exercises: [{ id: 'e', sets: [{ id: 's', reps: 9, weight: 65, kind: 'warmup' as const }] }] };
  return { repository, store, workout, input };
}

it('atomically corrects only name and actual values while preserving identity and dates', async () => {
  const { store, repository, workout, input } = await setup();
  expect(await store.getState().correctCompletedWorkout('w', 1, input)).toEqual({ ok: true });
  expect((await repository.load()).history[0]).toEqual({ ...workout, name: 'Corrected',
    exercises: [{ ...workout.exercises[0], sets: input.exercises[0].sets }] });
  expect(store.getState().data.revision).toBe(2);
});

it('rejects stale drafts after reload and other-tab conflicts without overwriting', async () => {
  const { store, repository, input } = await setup();
  const other = createWorkoutStore(repository); await other.getState().load();
  await other.getState().correctCompletedWorkout('w', 1, { ...input, name: 'Other tab' });
  expect((await store.getState().correctCompletedWorkout('w', 1, input)).ok).toBe(false);
  expect(store.getState().needsReload).toBe(true);
  await store.getState().load();
  expect((await store.getState().correctCompletedWorkout('w', 1, input)).ok).toBe(false);
  expect((await repository.load()).history[0].name).toBe('Other tab');
});

it('rejects changed structure, invalid values and missing finished workouts before writes', async () => {
  const { store, repository, input } = await setup();
  const save = vi.spyOn(repository, 'save');
  for (const change of [ { ...input, exercises: [] },
    { ...input, name: ' ' },
    { ...input, exercises: [{ id: 'e', sets: [] }] },
    { ...input, exercises: [{ id: 'e', sets: [{ id: 'other', reps: 9, weight: 65 }] }] },
    { ...input, exercises: [{ id: 'e', sets: [{ id: 's', reps: 0, weight: 65 }] }] } ]) {
    expect((await store.getState().correctCompletedWorkout('w', 1, change)).ok).toBe(false);
  }
  expect((await store.getState().correctCompletedWorkout('missing', 1, input)).ok).toBe(false);
  expect(save).not.toHaveBeenCalled();
});

it('keeps memory unchanged when saving fails', async () => {
  const { store, repository, input } = await setup(); const before = store.getState().data;
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  expect((await store.getState().correctCompletedWorkout('w', 1, input)).ok).toBe(false);
  expect(store.getState().data).toBe(before);
  expect(store.getState().needsReload).toBe(true);
});

it('recomputes derived summaries and records, resolves session links and leaves active data alone', async () => {
  const { store, input } = await setup();
  await store.getState().startWorkout('In progress', 'lb');
  const before = store.getState().data;
  expect(buildWorkoutProgress(before.history)[0].heaviestSet.weight).toBe(60);
  await store.getState().correctCompletedWorkout('w', before.revision, input);
  let data = store.getState().data;
  expect(data.active).toEqual(before.active);
  expect(summarizeWorkout(data.history[0])).toMatchObject({ volume: 585, warmups: 1, regular: 0 });
  expect(buildWorkoutProgress(data.history)).toEqual([]);
  expect(resolveSetLink(data, { workoutId: 'w', exerciseId: 'e', setId: 's' })?.set).toMatchObject({ reps: 9, weight: 65, kind: 'warmup' });
  await store.getState().correctCompletedWorkout('w', data.revision, { ...input,
    exercises: [{ id: 'e', sets: [{ id: 's', reps: 10, weight: 0, kind: 'regular' }] }] });
  data = store.getState().data;
  expect(buildWorkoutProgress(data.history)[0].heaviestSet).toMatchObject({ weight: 0, reps: 10, workoutName: 'Corrected' });
  expect(data.history[0].exercises[0].sets[0]).not.toHaveProperty('kind');
});

it('saves note, name and set corrections together in one revision', async () => {
  const { store, repository, input } = await setup(); const save = vi.spyOn(repository, 'save');
  expect(await store.getState().correctCompletedWorkout('w', 1, { ...input, note: '  New cue\r\nSecond line  ' })).toEqual({ ok: true });
  const data = await repository.load();
  expect(save).toHaveBeenCalledTimes(1); expect(data.revision).toBe(2);
  expect(data.history[0]).toMatchObject({ name: 'Corrected', note: 'New cue\nSecond line', exercises: [{ sets: [{ reps: 9, weight: 65 }] }] });
});

it.each(['bad\u0001note', 'x'.repeat(1001), 'bad\ud800note'])('rejects an invalid note before saving any correction (%s)', async note => {
  const { store, repository, input } = await setup(); const before = await repository.load(); const save = vi.spyOn(repository, 'save');
  expect((await store.getState().correctCompletedWorkout('w', 1, { ...input, note })).ok).toBe(false);
  expect(save).not.toHaveBeenCalled(); expect(await repository.load()).toEqual(before);
  expect(store.getState().data).toEqual(before); expect(store.getState().needsReload).toBe(false);
});

it('preserves an omitted note and removes an explicitly blank note', async () => {
  const { store, repository, input } = await setup(); await store.getState().setWorkoutNote('w', 'Keep this note', 1);
  await store.getState().correctCompletedWorkout('w', 2, input);
  expect((await repository.load()).history[0].note).toBe('Keep this note');
  await store.getState().correctCompletedWorkout('w', 3, { ...input, note: ' \n\t ' });
  expect((await repository.load()).history[0]).not.toHaveProperty('note');
});

it('keeps every saved field intact when the combined save fails', async () => {
  const { store, repository, input } = await setup(); const before = await repository.load();
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  expect((await store.getState().correctCompletedWorkout('w', 1, { ...input, note: 'New note' })).ok).toBe(false);
  expect(store.getState().data).toEqual(before); expect(await repository.load()).toEqual(before);
  expect(store.getState().needsReload).toBe(true);
});

it('rejects a combined stale-tab save without overwriting a newer note', async () => {
  const { store, repository, input } = await setup(); const other = createWorkoutStore(repository); await other.getState().load();
  await other.getState().setWorkoutNote('w', 'Other tab note', 1); const before = await repository.load();
  expect((await store.getState().correctCompletedWorkout('w', 1, { ...input, note: 'Stale note' })).ok).toBe(false);
  expect(await repository.load()).toEqual(before); expect(store.getState().needsReload).toBe(true);
});

it('keeps the full confirmed workout visible until the combined save completes', async () => {
  const { store, repository, input } = await setup(); const before = store.getState().data; const realSave = repository.save;
  let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
  vi.spyOn(repository, 'save').mockImplementationOnce(async (revision, next) => { await gate; return realSave(revision, next); });
  const pending = store.getState().correctCompletedWorkout('w', 1, { ...input, note: 'Together' });
  expect(store.getState().data).toBe(before); expect(store.getState().busy).toBe(true);
  expect((await store.getState().deleteWorkout('w')).ok).toBe(false);
  release(); expect(await pending).toEqual({ ok: true });
  expect(store.getState().data.history[0]).toMatchObject({ name: 'Corrected', note: 'Together' });
});
