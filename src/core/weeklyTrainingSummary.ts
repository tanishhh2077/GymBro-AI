import type { WorkoutData } from '@/types/workout';
import { WorkoutError, validateWorkoutData } from './workouts';
import { summarizeWorkout } from './workoutSummary';

// Libraries are immutable: every saved change produces a new object. Home summarizes the same
// object each time it opens, so a full check of every saved workout is needed only once per object.
const validLibraries = new WeakSet<object>();

export function summarizeTrainingWeek(data: WorkoutData, to: number) {
  if (!validLibraries.has(data)) { validateWorkoutData(data); validLibraries.add(data); }
  if (!Number.isSafeInteger(to) || to < 0 || to > 8.64e15) {
    throw new WorkoutError('validation', 'The seven-day summary needs a valid current time.');
  }
  const from = to - 7 * 24 * 60 * 60 * 1000;
  const result = { from, to, workouts: 0, sets: 0, durationMs: 0, volume: { lb: 0, kg: 0 } };
  for (const workout of data.history) {
    if (workout.finishedAt! < from || workout.finishedAt! > to) continue;
    const summary = summarizeWorkout(workout);
    result.workouts++;
    result.sets += summary.sets;
    result.durationMs += summary.durationMs;
    result.volume[summary.unit] += summary.volume;
  }
  return result;
}
