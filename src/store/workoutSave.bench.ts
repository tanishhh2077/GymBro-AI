// @vitest-environment node
// Run with `npx vitest bench --run src/store/workoutSave.bench.ts`. Synthetic data only.
import { IDBFactory } from 'fake-indexeddb';
import { bench, describe } from 'vitest';
import { emptyWorkoutData, validateWorkoutData } from '@/core/workouts';
import type { Workout, WorkoutData } from '@/types/workout';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

let counter = 0;
// Same shape as the app's 32-hex random IDs, so the stored size is realistic.
const id = () => (counter++).toString(16).padStart(32, '0');
function workout(startedAt: number, finishedAt: number | null, sets = 4): Workout {
  return { id: id(), name: 'Push day', unit: 'kg', startedAt, finishedAt,
    exercises: Array.from({ length: 6 }, (_, e) => ({ id: id(), name: `Exercise ${e + 1}`,
      sets: Array.from({ length: sets }, (_, s) => ({ id: id(), reps: 8 + s, weight: 60 + 2.5 * s, kind: 'regular' as const })) })) };
}
function library(size: number): WorkoutData {
  return { ...emptyWorkoutData(), active: workout(10_000_000, null, 2),
    history: Array.from({ length: size }, (_, i) => workout(i * 10_000, i * 10_000 + 3600)) };
}
async function loadedStore(size: number) {
  const factory = new IDBFactory();
  const repository = createWorkoutRepository(factory);
  const seeded = library(size);
  await repository.save(0, seeded);
  const store = createWorkoutStore(repository, { id, now: () => 20_000_000 });
  await store.getState().load();
  return { store, bytes: JSON.stringify(seeded).length };
}

// 390 workouts is close to the current 1,000,000-character library cap; 500 would exceed it.
for (const size of [0, 200, 390]) {
  describe(`${size} saved workouts`, async () => {
    const { store, bytes } = await loadedStore(size);
    let weight = 60;
    console.log(`${size} workouts: ${bytes} bytes`);
    bench('log set (update one set, full save)', async () => {
      const exercise = store.getState().data.active!.exercises[0];
      weight = weight === 60 ? 62.5 : 60;
      const result = await store.getState().updateSet(exercise.id, exercise.sets[0].id, 8, weight);
      if (!result.ok) throw new Error(result.message);
    }, { time: 2000, warmupTime: 300 });
    bench('validateWorkoutData on a fresh copy', () => {
      validateWorkoutData(structuredClone(store.getState().data));
    }, { time: 1000 });
  });
}
