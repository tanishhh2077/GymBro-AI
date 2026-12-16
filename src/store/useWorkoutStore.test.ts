import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyWorkoutData, STORAGE_LIMIT_MESSAGE, WORKOUT_LIMIT_MESSAGE, WorkoutError } from '@/core/workouts';
import { fillToLibraryLimit, worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';
import { createWorkoutRepository, type WorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

let repository: WorkoutRepository;
let counter: number;
let now: number;
const makeStore = () => createWorkoutStore(repository, { id: () => `id-${++counter}`, now: () => now });
beforeEach(() => { repository = createWorkoutRepository(new IDBFactory()); counter = 0; now = 1000; });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('saved workout lifecycle', () => {
  it('can create IDs on a LAN origin without crypto.randomUUID', async () => {
    const getRandomValues = globalThis.crypto.getRandomValues.bind(globalThis.crypto);
    vi.stubGlobal('crypto', { getRandomValues });
    const store = createWorkoutStore(repository); await store.getState().load();
    expect(await store.getState().startWorkout('LAN workout', 'lb')).toEqual({ ok: true });
    expect((await repository.load()).active?.id.length).toBeGreaterThan(0);
  });
  it('logs, edits, removes, resumes and finishes with original units', async () => {
    const store = makeStore(); const actions = store.getState();
    expect(await actions.load()).toEqual({ ok: true });
    expect(await actions.startWorkout(' Upper body ', 'kg')).toEqual({ ok: true });
    expect(await actions.addExercise(' Bench press ')).toEqual({ ok: true });
    const exerciseId = store.getState().data.active!.exercises[0].id;
    await actions.addSet(exerciseId, 8, 60.5);
    const setId = store.getState().data.active!.exercises[0].sets[0].id;
    await actions.updateSet(exerciseId, setId, 9, 62.5);
    await actions.addSet(exerciseId, 6, 0);
    const extra = store.getState().data.active!.exercises[0].sets[1].id;
    await actions.removeSet(exerciseId, extra);
    const resumed = makeStore(); await resumed.getState().load();
    expect(resumed.getState().data.active?.name).toBe('Upper body');
    expect(resumed.getState().data.active?.exercises[0].sets).toEqual([{ id: setId, reps: 9, weight: 62.5 }]);
    now = 2000; expect(await resumed.getState().finishWorkout()).toEqual({ ok: true });
    expect(resumed.getState().data.active).toBeNull();
    expect(resumed.getState().data.history[0]).toMatchObject({ name: 'Upper body', unit: 'kg', finishedAt: 2000 });
    await resumed.getState().deleteWorkout(resumed.getState().data.history[0].id);
    expect((await repository.load()).history).toEqual([]);
  });
  it('rejects a second active workout and invalid set values without saving', async () => {
    const store = makeStore(); const a = store.getState(); await a.load(); await a.startWorkout('Workout', 'lb');
    const revision = store.getState().data.revision;
    expect((await a.startWorkout('Other', 'kg')).ok).toBe(false);
    expect(store.getState().data.revision).toBe(revision);
    await a.addExercise('Bench'); const id = store.getState().data.active!.exercises[0].id;
    expect((await a.addSet(id, 0, 20)).ok).toBe(false);
    expect(store.getState().data.active?.exercises[0].sets).toEqual([]);
  });
  it('requires logged sets before finish and checks clock order', async () => {
    const store = makeStore(); const a = store.getState(); await a.load(); await a.startWorkout('Workout', 'lb');
    expect((await a.finishWorkout()).ok).toBe(false);
    await a.addExercise('Bench'); const id = store.getState().data.active!.exercises[0].id;
    expect((await a.finishWorkout()).ok).toBe(false);
    await a.addSet(id, 10, 0); now = 999;
    expect((await a.finishWorkout()).ok).toBe(false);
    expect(store.getState().data.active).not.toBeNull();
  });
  it('discards only the active workout, preserving saved history', async () => {
    const store = makeStore(); const a = store.getState(); await a.load(); await a.startWorkout('One', 'lb');
    await a.addExercise('Bench'); await a.addSet(store.getState().data.active!.exercises[0].id, 1, 1);
    now = 2000; await a.finishWorkout(); await a.startWorkout('Two', 'kg');
    await a.addExercise('Row'); await a.removeExercise(store.getState().data.active!.exercises[0].id);
    await a.discardWorkout();
    expect(store.getState().data.active).toBeNull();
    expect(store.getState().data.history).toHaveLength(1);
  });
  it('keeps corrupt data blocked until a successful explicit reload', async () => {
    vi.spyOn(repository, 'load').mockRejectedValueOnce(new Error('corrupt'));
    const store = makeStore(); const a = store.getState(); expect((await a.load()).ok).toBe(false);
    expect((await a.startWorkout('No', 'lb')).ok).toBe(false);
    expect(await a.load()).toEqual({ ok: true });
    expect(await a.startWorkout('Yes', 'lb')).toEqual({ ok: true });
  });
  it('does not expose pending or failed saves as success; recovery reloads first', async () => {
    let rejectSave!: (reason: unknown) => void;
    const save = vi.spyOn(repository, 'save').mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectSave = reject; }));
    const store = makeStore(); const a = store.getState(); await a.load();
    const pending = a.startWorkout('Pending', 'lb');
    expect(store.getState().data.active).toBeNull(); expect(store.getState().busy).toBe(true);
    expect((await a.load()).ok).toBe(false);
    rejectSave(new WorkoutError('storage', 'Reload required'));
    expect((await pending).ok).toBe(false); expect(store.getState().data).toEqual(emptyWorkoutData());
    expect((await a.startWorkout('Retry', 'lb')).ok).toBe(false);
    save.mockRestore(); await a.load(); expect(await a.startWorkout('Retry', 'lb')).toEqual({ ok: true });
  });
  it('rejects stale tabs without replacing their last confirmed data', async () => {
    const first = makeStore(), second = makeStore(); await first.getState().load(); await second.getState().load();
    await first.getState().startWorkout('First', 'kg');
    expect((await second.getState().startWorkout('Second', 'lb')).ok).toBe(false);
    expect(second.getState().data.active).toBeNull(); expect(second.getState().needsReload).toBe(true);
    await second.getState().load(); expect(second.getState().data.active?.name).toBe('First');
  });
  it('deduplicates initial loads and blocks writes until that load settles', async () => {
    let resolveLoad!: (value: ReturnType<typeof emptyWorkoutData>) => void;
    const spy = vi.spyOn(repository, 'load').mockImplementationOnce(() => new Promise(resolve => { resolveLoad = resolve; }));
    const store = makeStore(); const a = store.getState(); const pending = a.load(); const duplicate = a.load();
    expect((await a.startWorkout('Too soon', 'lb')).ok).toBe(false);
    expect(spy).toHaveBeenCalledOnce(); resolveLoad(emptyWorkoutData()); await pending; await duplicate;
    expect(store.getState().loaded).toBe(true);
  });
  it('withdraws a refused action\'s message but keeps a reload-needed message', async () => {
    const store = makeStore(); const a = store.getState(); await a.load(); await a.startWorkout('Workout', 'kg');
    expect((await a.startWorkout('Other', 'kg')).ok).toBe(false);
    expect(store.getState().error).not.toBeNull();
    a.dismissError();
    expect(store.getState().error).toBeNull();
    vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
    expect((await a.addExercise('Bench')).ok).toBe(false);
    a.dismissError();
    expect(store.getState()).toMatchObject({ needsReload: true, error: expect.stringContaining('could not be confirmed') });
    vi.spyOn(repository, 'load').mockRejectedValueOnce(new Error('corrupt'));
    expect((await a.load()).ok).toBe(false);
    a.dismissError();
    expect(store.getState()).toMatchObject({ loadFailed: true, error: expect.stringContaining('could not be opened') });
  });
});

async function cleanupFixture() {
  await repository.save(0, { ...emptyWorkoutData(), active: {
    id: 'workout', name: 'Cleanup', unit: 'kg', startedAt: 1000, finishedAt: null, note: 'keep note',
    exercises: [
      { id: 'logged', name: 'Bench', superset: 'pair', targetReps: 8, sets: [{ id: 'set', reps: 8, weight: 60, kind: 'warmup', rpe: 7 }] },
      { id: 'empty', name: 'Row', superset: 'pair', sets: [] },
      { id: 'empty2', name: 'Curl', sets: [] },
    ],
  } });
  const store = makeStore(); await store.getState().load();
  expect(store.getState().finishWorkoutRemovingEmptyExercises).toBeTypeOf('function');
  return store;
}

describe('atomic empty-exercise cleanup and finish', () => {
  it('saves once, preserves actual sets and metadata, and ungroups a lone survivor', async () => {
    const store = await cleanupFixture();
    const savedBefore = await repository.load();
    const save = vi.spyOn(repository, 'save'); now = 2000;
    expect(await store.getState().finishWorkoutRemovingEmptyExercises('workout', savedBefore.revision)).toEqual({ ok: true });
    const saved = await repository.load();
    expect(save).toHaveBeenCalledTimes(1);
    expect(saved.revision).toBe(savedBefore.revision + 1);
    expect(saved.active).toBeNull();
    expect(saved.history[0]).toMatchObject({ id: 'workout', unit: 'kg', finishedAt: 2000, note: 'keep note', exercises: [
      { id: 'logged', name: 'Bench', targetReps: 8, sets: [{ id: 'set', reps: 8, weight: 60, kind: 'warmup', rpe: 7 }] },
    ] });
    expect(saved.history[0].exercises[0].superset).toBeUndefined();
  });

  it('rejects a stale revision without deleting newly logged sets', async () => {
    const store = await cleanupFixture(); const revision = store.getState().data.revision;
    await store.getState().addSet('empty', 5, 25); const before = await repository.load();
    expect((await store.getState().finishWorkoutRemovingEmptyExercises('workout', revision)).ok).toBe(false);
    expect(await repository.load()).toEqual(before);
    expect(store.getState().needsReload).toBe(false);
  });

  it('rejects a request for another workout without saving', async () => {
    const store = await cleanupFixture(); const before = await repository.load();
    expect((await store.getState().finishWorkoutRemovingEmptyExercises('other', before.revision)).ok).toBe(false);
    expect(await repository.load()).toEqual(before);
  });

  it('keeps the complete active workout when clock validation fails', async () => {
    const store = await cleanupFixture(); const before = await repository.load(); now = 999;
    expect((await store.getState().finishWorkoutRemovingEmptyExercises('workout', before.revision)).ok).toBe(false);
    expect(await repository.load()).toEqual(before);
    expect(store.getState().data).toEqual(before);
  });

  it('refuses cleanup when every exercise is empty without removing any', async () => {
    const store = await cleanupFixture(); await store.getState().removeSet('logged', 'set');
    const before = await repository.load();
    expect((await store.getState().finishWorkoutRemovingEmptyExercises('workout', before.revision)).ok).toBe(false);
    expect(await repository.load()).toEqual(before);
  });

  it('keeps local data and requires reload when the single save cannot be confirmed', async () => {
    const store = await cleanupFixture(); const before = await repository.load();
    vi.spyOn(repository, 'save').mockRejectedValueOnce(new WorkoutError('storage', 'Reload required'));
    expect((await store.getState().finishWorkoutRemovingEmptyExercises('workout', before.revision)).ok).toBe(false);
    expect(store.getState().data).toEqual(before);
    expect(await repository.load()).toEqual(before);
    expect(store.getState().needsReload).toBe(true);
  });

  it("rejects cleanup in a stale tab while preserving the other tab's new set", async () => {
    const store = await cleanupFixture(); const second = makeStore(); await second.getState().load();
    const revision = store.getState().data.revision;
    await second.getState().addSet('empty', 6, 30); const newer = await repository.load();
    expect((await store.getState().finishWorkoutRemovingEmptyExercises('workout', revision)).ok).toBe(false);
    expect(await repository.load()).toEqual(newer);
    expect(store.getState().needsReload).toBe(true);
  });
});

it('keeps empty exercises intact when history is full', async () => {
  const store = await cleanupFixture(); const source = store.getState().data;
  const history = Array.from({ length: 1000 }, (_, i) => ({
    id: `history-${i}`, name: 'Saved', unit: 'kg' as const, startedAt: 1, finishedAt: 2,
    exercises: [{ id: `history-exercise-${i}`, name: 'Bench', sets: [{ id: `history-set-${i}`, reps: 5, weight: 60 }] }],
  }));
  await repository.save(source.revision, { ...source, history }); await store.getState().load();
  const before = await repository.load(); const save = vi.spyOn(repository, 'save');
  expect((await store.getState().finishWorkoutRemovingEmptyExercises('workout', before.revision)).ok).toBe(false);
  expect(store.getState().error).toBe(WORKOUT_LIMIT_MESSAGE);
  expect(save).not.toHaveBeenCalled();
  expect(await repository.load()).toEqual(before);
});
// Six full repository loads or saves of a maximum-size library are about 90%
// of this test: 0.31-0.40 s alone, 2.4 s beside a 20-thread CPU burner and
// 4.4 s with 30 workers beside it, hence 10 s.
it('refuses a set that would pass the storage limit, keeps every record and logs again after a deletion', async () => {
  const full = fillToLibraryLimit(worstCaseLibrary(1), worstCaseWorkout);
  await repository.save(0, { ...full, revision: 0 });
  const store = makeStore(); await store.getState().load();
  const before = await repository.load();
  const exercise = before.active!.exercises[1].id;
  expect(await store.getState().addSet(exercise, 1, 0)).toEqual({ ok: false, message: STORAGE_LIMIT_MESSAGE });
  expect(store.getState()).toMatchObject({ error: STORAGE_LIMIT_MESSAGE, needsReload: false });
  expect(await repository.load()).toEqual(before);
  expect((await store.getState().deleteWorkout(before.history[0].id)).ok).toBe(true);
  expect((await store.getState().addSet(exercise, 1, 0)).ok).toBe(true);
  expect(store.getState().data.history).toHaveLength(before.history.length - 1);
}, 10_000);

it('publishes cleanup and completion only after the single save is confirmed', async () => {
  const store = await cleanupFixture(); const before = store.getState().data;
  const realSave = repository.save;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  vi.spyOn(repository, 'save').mockImplementationOnce(async (revision, next) => { await gate; return realSave(revision, next); });
  const pending = store.getState().finishWorkoutRemovingEmptyExercises('workout', before.revision);
  expect(store.getState().data).toBe(before);
  expect(store.getState().busy).toBe(true);
  expect((await store.getState().addSet('empty', 5, 30)).ok).toBe(false);
  release(); expect(await pending).toEqual({ ok: true });
  expect(store.getState().data.active).toBeNull();
  expect(store.getState().data.history).toHaveLength(1);
});
