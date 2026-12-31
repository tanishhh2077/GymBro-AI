import type { MuscleGroup } from '@/types/training';
import type { Workout } from '@/types/workout';
import { groupFor } from './liftPlan';
import { weeklyWorkoutCounts, type WeeklyWorkoutCount } from './weeklyWorkoutCounts';

export interface WeeklyMuscleTraining extends Pick<WeeklyWorkoutCount, 'start' | 'end' | 'current'> {
  readonly daysTrained: number;
  readonly sets: Readonly<Record<MuscleGroup, number>>;
  readonly unmatchedSets: number;
}

/** Summarizes finished workouts by local week, oldest first, including empty weeks. */
export function weeklyMuscleTraining(history: readonly Workout[], now: number, weeks = 52): readonly WeeklyMuscleTraining[] {
  const result = weeklyWorkoutCounts([], now, weeks).map(({ start, end, current }) => ({
    start, end, current,
    days: new Set<string>(),
    sets: { chest: 0, back: 0, shoulders: 0, arms: 0, core: 0, legs: 0 },
    unmatchedSets: 0,
  }));

  for (const workout of history) {
    const time = workout.finishedAt;
    if (time === null) continue;
    const week = result.find(week => time >= week.start && time < week.end);
    if (!week) continue;

    week.days.add(new Date(time).toDateString());
    for (const exercise of workout.exercises) {
      const group = groupFor(exercise.name);
      let loggedSets = 0;
      for (const set of exercise.sets) {
        if (set.kind !== 'warmup') loggedSets++;
      }
      if (group === null) week.unmatchedSets += loggedSets;
      else week.sets[group] += loggedSets;
    }
  }

  return result.map(({ days, ...week }) => ({ ...week, daysTrained: days.size }));
}
