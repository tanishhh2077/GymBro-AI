import { IDBFactory } from 'fake-indexeddb';
import { expect, it } from 'vitest';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

async function open() {
  let id = 0;
  const store = createWorkoutStore(createWorkoutRepository(new IDBFactory()), { id: () => `id-${++id}`, now: () => 1000 + id });
  await store.getState().load();
  await store.getState().startWorkout('Core', 'kg');
  await store.getState().addExercise('Plank');
  return { store, state: () => store.getState(), exercise: () => store.getState().data.active!.exercises[0] };
}
it('logs, edits, corrects and repeats sets held for time', async () => {
  const { state, exercise } = await open();
  expect(await state().setExerciseTimed(exercise().id, true)).toEqual({ ok: true });
  expect(await state().addSet(exercise().id, 45, 0)).toMatchObject({ ok: true });
  expect(await state().updateSet(exercise().id, exercise().sets[0].id, 50, 5)).toEqual({ ok: true });
  expect(exercise().sets).toEqual([{ id: exercise().sets[0].id, seconds: 50, weight: 5 }]);
  expect(await state().finishWorkout()).toEqual({ ok: true });
  const saved = state().data.history[0], plank = saved.exercises[0];
  const correct = (set: object) => state().correctCompletedWorkout(saved.id, state().data.revision,
    { name: 'Core', exercises: [{ id: plank.id, sets: [{ id: plank.sets[0].id, weight: 5, ...set }] }] });
  expect((await correct({ reps: 60 })).ok).toBe(false);
  expect(await correct({ seconds: 60 })).toEqual({ ok: true });
  expect(state().data.history[0].exercises[0].sets[0]).toMatchObject({ seconds: 60 });
  await state().repeatWorkout(saved.id);
  expect(exercise()).toMatchObject({ name: 'Plank', timed: true, sets: [] });
});
it('never turns logged reps into seconds', async () => {
  const { state, exercise } = await open();
  await state().addSet(exercise().id, 8, 0);
  expect((await state().setExerciseTimed(exercise().id, true)).ok).toBe(false);
  expect(exercise().sets[0]).toMatchObject({ reps: 8 });
});
it('saves training answers and personal details, and removes emptied ones', async () => {
  const { state } = await open();
  expect(await state().saveTraining({ goal: 'strength', daysPerWeek: 3 })).toEqual({ ok: true });
  expect(await state().savePersonalDetails({ name: 'Sam', birthYear: undefined })).toEqual({ ok: true });
  expect(state().data).toMatchObject({ training: { goal: 'strength', daysPerWeek: 3 }, about: { name: 'Sam' } });
  const revision = state().data.revision;
  await state().savePersonalDetails({ name: 'Sam' });
  expect(state().data.revision).toBe(revision);
  await state().savePersonalDetails({});
  expect('about' in state().data).toBe(false);
  expect((await state().savePersonalDetails({ height: 180 })).ok).toBe(false);
});
