import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository, type WorkoutRepository } from './workoutRepository';
import { createWorkoutStore, type WorkoutStore } from './useWorkoutStore';

let store: WorkoutStore, repository: WorkoutRepository;
const names = () => store.getState().data.active!.exercises.map(exercise => exercise.name);
const ids = () => store.getState().data.active!.exercises.map(exercise => exercise.id);
const plan = { name: ' Leg Day ', unit: 'kg' as const, exercises: [{ name: 'Squat', targetSets: 3, targetReps: 5 }, { name: 'Curl', superset: 'g' }, { name: 'Pushdown', superset: 'g' }] };
beforeEach(async () => {
  let id = 0;
  repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository, { id: () => `id${++id}`, now: () => 1000 });
  await store.getState().load();
});

it('starts a whole plan in one save, with no set logged', async () => {
  const save = vi.spyOn(repository, 'save');
  expect((await store.getState().startPlanned(plan)).ok).toBe(true);
  expect(save).toHaveBeenCalledTimes(1);
  const saved = (await repository.load()).active!;
  expect(saved).toMatchObject({ name: 'Leg Day', unit: 'kg', startedAt: 1000, finishedAt: null });
  expect(saved.exercises.map(exercise => [exercise.name, exercise.sets.length])).toEqual([['Squat', 0], ['Curl', 0], ['Pushdown', 0]]);
  expect(saved.exercises[1].superset).toBe(saved.exercises[2].superset);
  expect((await store.getState().startPlanned(plan)).ok).toBe(false);
  expect(names()).toEqual(['Squat', 'Curl', 'Pushdown']);
});

it('leaves nothing behind when the save fails', async () => {
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('full'));
  expect((await store.getState().startPlanned(plan)).ok).toBe(false);
  expect((await repository.load()).active).toBeNull();
});

it('swaps an exercise in place, but never one with logged sets', async () => {
  await store.getState().startPlanned(plan);
  const [squat, curl] = ids(), group = store.getState().data.active!.exercises[1].superset;
  expect((await store.getState().placeExercise({ name: 'Hammer curl', targetSets: 3 }, curl)).ok).toBe(true);
  expect(names()).toEqual(['Squat', 'Hammer curl', 'Pushdown']);
  expect(store.getState().data.active!.exercises[1].superset).toBe(group);
  await store.getState().addSet(squat, 5, 100);
  expect((await store.getState().placeExercise({ name: 'Leg press' }, squat)).ok).toBe(false);
  expect(names()[0]).toBe('Squat');
  expect((await store.getState().placeExercise({ name: 'Leg press' })).ok).toBe(true);
  expect(names()).toEqual(['Squat', 'Hammer curl', 'Pushdown', 'Leg press']);
});

it('reorders with every logged set kept, and refuses an order that is out of date or splits a superset', async () => {
  await store.getState().startPlanned(plan);
  const [squat, curl, down] = ids();
  await store.getState().addSet(squat, 5, 100);
  expect((await store.getState().orderExercises([curl, down, squat])).ok).toBe(true);
  expect(names()).toEqual(['Curl', 'Pushdown', 'Squat']);
  expect((await repository.load()).active!.exercises[2].sets).toHaveLength(1);
  for (const bad of [[curl, squat, down], [curl, down], [curl, curl, squat], [curl, down, 'gone']]) expect((await store.getState().orderExercises(bad)).ok).toBe(false);
  expect(names()).toEqual(['Curl', 'Pushdown', 'Squat']);
});
