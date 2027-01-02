import type { Workout } from '@/types/workout';
import { emptyWorkoutData, validateWorkoutData } from './workouts';

/**
 * Volume sums reps x entered load for loaded exercises only. A bodyweight set stores added load (negative for
 * assistance) without the lifter's body mass, so it has no honest load total; those sets are counted separately.
 * A set held for time has no reps to multiply, so it is counted apart too.
 */
export function summarizeWorkout(workout: Workout) {
  validateWorkoutData({ ...emptyWorkoutData(), history: [workout] });
  let sets = 0; let warmups = 0; let volume = 0; let bodyweightSets = 0; let timedSets = 0;
  for (const exercise of workout.exercises) {
    for (const set of exercise.sets) {
      sets++; warmups += Number(set.kind === 'warmup');
      if (set.reps === undefined) timedSets++; else if (exercise.bodyweight) bodyweightSets++; else volume += set.reps * set.weight;
    }
  }
  return { durationMs: workout.finishedAt! - workout.startedAt, exercises: workout.exercises.length,
    sets, regular: sets - warmups, warmups, volume, bodyweightSets, timedSets, unit: workout.unit };
}
/** "45 sec", "42 min" or "1 h 2 min". Seconds say nothing once a workout has run for minutes. */
export function workoutDuration(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000), minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
  if (!minutes) return `${seconds} sec`;
  return [hours ? `${hours} h` : '', minutes % 60 || !hours ? `${minutes % 60} min` : ''].filter(Boolean).join(' ');
}
