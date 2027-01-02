// @vitest-environment node
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { CloudError, sameSyncData, syncSnapshot, type SharedWorkoutSnapshot, type WorkoutCloud } from '@/core/workoutSync';
import type { Workout, WorkoutData } from '@/types/workout';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore, type WorkoutStore } from './useWorkoutStore';

afterEach(() => vi.restoreAllMocks());

/** A repeatable random source, so a failure names the seed that shows it again. */
function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { chance: (share: number) => next() < share, below: (end: number) => Math.floor(next() * end),
    pick: <T>(items: readonly T[]): T | undefined => items[Math.floor(next() * items.length)] };
}
const workoutsOf = (data: WorkoutData): readonly Workout[] => [...data.history, ...(data.active ? [data.active] : [])];
const setsOf = (workouts: readonly Workout[]) => workouts.flatMap(workout => workout.exercises.flatMap(exercise => exercise.sets.map(set => set.id)));

/**
 * Three devices log, correct, finish and delete at random while requests fail, answers get lost, the app closes in the
 * middle of a sync and storage refuses a write. Whatever happens, a set that was logged and that nobody removed must
 * be on every device once they are all online again.
 */
async function season(seed: number, steps: number) {
  const dice = random(seed);
  let ids = 0, clock = 1_000_000, faults = true;
  // Every third season opens on a workout so full that the devices' sets cannot all fit in it.
  const full: Workout | null = seed % 3 ? null : { id: 'full', name: 'Full', unit: 'kg', startedAt: 1, finishedAt: null,
    exercises: [{ id: 'full-e', name: 'E0', sets: Array.from({ length: 95 }, (_, n) => ({ id: `full${n}`, reps: 5, weight: 50 })) }] };
  const row: { shared: SharedWorkoutSnapshot } = { shared: { revision: 1, data: { ...emptyWorkoutData(), active: full } } };
  const offline = () => new CloudError('offline', 'No connection.');
  const cloud: WorkoutCloud = {
    read: async known => {
      if (faults && dice.chance(.15)) throw offline();
      return known === row.shared.revision ? null : row.shared;
    },
    write: async (revision, data) => {
      if (faults && dice.chance(.15)) throw offline();
      if (revision !== row.shared.revision) throw new CloudError('stale', 'Another device saved first.');
      row.shared = { revision: revision + 1, data: syncSnapshot(data) };
      // The server saved it and the answer never arrived.
      if (faults && dice.chance(.25)) throw offline();
      return revision + 1;
    },
  };
  const put = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put')!.value as (...args: unknown[]) => IDBRequest;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: unknown, ...args: unknown[]) {
    if (faults && dice.chance(.04)) throw new DOMException('full', 'QuotaExceededError');
    return put.apply(this, args) as never;
  });
  const logged = new Set<string>(full ? setsOf([full]) : []), removed = new Set<string>(), trail: string[] = [];
  const open = async (factory: IDBFactory) => {
    const store = createWorkoutStore(createWorkoutRepository(factory), { id: () => `id${++ids}`, now: () => ++clock });
    await store.getState().load();
    return store;
  };
  const devices: { factory: IDBFactory; store: WorkoutStore }[] = [];
  for (let i = 0; i < 3; i += 1) { const factory = new IDBFactory(); devices.push({ factory, store: await open(factory) }); }

  async function act(at: number) {
    const device = devices[at], state = device.store.getState();
    if (state.needsReload) { await state.load(); return; }
    const before = state.data, { active } = before, crowded = active?.id === 'full' && dice.chance(.9), exercise = active && (crowded ? active.exercises[0] : dice.pick(active.exercises)), set = exercise && dice.pick(exercise.sets);
    const old = dice.pick(before.history);
    const what = crowded ? dice.chance(.7) ? 'log' : 'correct' : dice.pick(['log', 'log', 'log', 'log', 'log', 'log', 'correct', 'remove set', 'exercise', 'exercise', 'remove exercise', 'move', 'group', 'ungroup',
      'timed', 'bodyweight', 'finish', 'finish', 'discard', 'delete', 'note', 'fix old', 'repeat', 'plan'] as const)!;
    let result: { ok: boolean } | undefined, gone: readonly string[] = [];
    if (!active) {
      if (what === 'delete' && old && dice.chance(.3)) { gone = setsOf([old]); result = await state.deleteWorkout(old.id); }
      else if (what === 'repeat' && old) result = await state.repeatWorkout(old.id);
      else if (what === 'fix old' && old) {
        result = await state.correctCompletedWorkout(old.id, before.revision, { name: `W${dice.below(9)}`, exercises: old.exercises.map(item => ({ id: item.id,
          sets: item.sets.map(saved => ({ id: saved.id, reps: 1 + dice.below(20), seconds: 1 + dice.below(90), weight: dice.below(100) })) })) });
      } else if (what === 'plan') result = await state.startPlanned({ name: 'Plan', unit: dice.chance(.5) ? 'kg' : 'lb', exercises: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] });
      else result = await state.startWorkout('W', 'kg');
    } else if (what === 'exercise' || !exercise) result = await state.addExercise(`E${dice.below(5)}`);
    else if (what === 'log' || what === 'repeat' || what === 'plan') {
      const id = state.newId();
      result = await state.addSet(exercise.id, 1 + dice.below(20), dice.below(100), dice.chance(.2) ? 'warmup' : 'regular', undefined, id);
      if (result.ok) logged.add(id);
    } else if (what === 'correct' && set) result = await state.updateSet(exercise.id, set.id, 1 + dice.below(20), dice.below(100));
    else if (what === 'remove set' && set) { gone = [set.id]; result = await state.removeSet(exercise.id, set.id); }
    else if (what === 'remove exercise') { gone = exercise.sets.map(item => item.id); result = await state.removeExercise(exercise.id); }
    else if (what === 'move') result = await state.moveExercise(exercise.id, dice.chance(.5) ? 'up' : 'down');
    else if (what === 'group') {
      const first = active.exercises.indexOf(exercise);
      result = await state.groupSuperset(active.exercises.slice(first, first + 2).map(item => item.id));
    } else if (what === 'ungroup' && exercise.superset) result = await state.ungroupSuperset(exercise.superset);
    else if (what === 'timed') result = await state.setExerciseTimed(exercise.id, !exercise.timed);
    else if (what === 'bodyweight') result = await state.setExerciseBodyweight(exercise.id, !exercise.bodyweight);
    else if (what === 'finish') result = await state.finishWorkoutRemovingEmptyExercises(active.id, before.revision);
    else if (what === 'discard' && dice.chance(.3)) { gone = setsOf([active]); result = await state.discardWorkout(); }
    else if (what === 'note') result = await state.setWorkoutNote(active.id, `Note ${dice.below(9)}`);
    device.store.getState().dismissError();
    // A refused save may still have landed, so its removals count either way.
    gone.forEach(id => removed.add(id));
    trail.push(`${at} ${what} ${result?.ok}`);
  }
  if (full) for (const { store } of devices) await store.getState().sync(cloud, () => true);
  for (let step = 0; step < steps; step += 1) {
    const at = dice.below(3), device = devices[at];
    if (dice.chance(.8)) { await act(at); continue; }
    if (dice.chance(.15)) { device.store = await open(device.factory); trail.push(`${at} closed`); continue; }
    const pass = device.store.getState().sync(cloud, () => !faults || dice.chance(.9));
    // Someone keeps logging during the pass, or closes the app in the middle of it.
    if (dice.chance(.3)) await act(at);
    if (dice.chance(.1)) { device.store = await open(device.factory); trail.push(`${at} closed in sync`); }
    trail.push(`${at} sync ${(await pass).status}`);
  }
  faults = false;
  for (let round = 0; round < 3; round += 1) for (const device of devices) {
    device.store = await open(device.factory);
    expect(await device.store.getState().sync(cloud, () => true), `seed ${seed}`).toMatchObject({ status: 'synced' });
  }
  for (const [at, { store }] of devices.entries()) {
    const held = setsOf(workoutsOf(store.getState().data)), here = new Set(held);
    expect(held, `seed ${seed}, device ${at} counts a set twice`).toHaveLength(here.size);
    const lost = [...logged].filter(id => !here.has(id) && !removed.has(id));
    expect(lost, `seed ${seed}, device ${at} lost sets\n${trail.join('\n')}`).toEqual([]);
    expect(sameSyncData(store.getState().data, devices[0].store.getState().data), `seed ${seed}, device ${at} differs`).toBe(true);
  }
  vi.restoreAllMocks();
  return logged.size;
}

// More seasons on request: SEASONS=1500 npx vitest run src/store/neverLoseASet.test.ts
const SEASONS = Number(process.env.SEASONS ?? 12);
it('keeps every logged set through lost answers, closed apps, full storage and three devices at once', async () => {
  let logged = 0;
  for (let seed = 1; seed <= SEASONS; seed += 1) logged += await season(seed, 120);
  // The seasons must have had something to lose.
  expect(logged).toBeGreaterThan(SEASONS * 5);
}, 30_000 + SEASONS * 2_000);
