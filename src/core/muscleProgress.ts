import type { ExerciseProgress } from '@/types/progress';
import type { MuscleGroup } from '@/types/training';
import type { WeightUnit, Workout } from '@/types/workout';
import { daysBetween, groupFor, sameLift } from './liftPlan';
import { weeklyMuscleTraining } from './weeklyMuscleTraining';
import { buildWorkoutProgress } from './workoutProgress';

export interface LiftPoint { readonly at: number; readonly value: number }
export interface MainLift {
  readonly name: string;
  /** What each point counts: the heaviest set's weight, or the most reps for an exercise done without weight. */
  readonly measure: WeightUnit | 'reps';
  /** One for each finished workout, oldest first. */
  readonly points: readonly LiftPoint[];
}
export interface MuscleProgress {
  readonly lift?: MainLift;
  /** Regular sets since the week began. */
  readonly setsThisWeek: number;
  readonly lastTrainedAt?: number;
}
/** Long enough to show a trend, short enough that the lift is one they still do. */
const RECENT_DAYS = 120, MOST_POINTS = 12;

/** When each muscle group last had a regular set. */
export function lastTrained(history: readonly Workout[]): Partial<Record<MuscleGroup, number>> {
  const latest: Partial<Record<MuscleGroup, number>> = {};
  for (const { finishedAt, exercises } of history) {
    if (finishedAt === null) continue;
    for (const { name, sets } of exercises) {
      const group = groupFor(name);
      if (group && sets.some(set => set.kind !== 'warmup')) latest[group] = Math.max(latest[group] ?? 0, finishedAt);
    }
  }
  return latest;
}

/** The lift to follow for a muscle: the one trained in most recent workouts; on a tie, the one that comes first in them. */
function mainLift(history: readonly Workout[], group: MuscleGroup, now: number): MainLift | undefined {
  const recent = history.filter(workout => workout.finishedAt !== null && daysBetween(workout.finishedAt, now) <= RECENT_DAYS);
  const place = (name: string) => Math.min(...recent.map(workout => workout.exercises.findIndex(exercise => exercise.name === name)).filter(at => at >= 0));
  const [best] = buildWorkoutProgress(recent)
    // Added and assisted loads next to plain bodyweight sets have no one number that shows progress.
    .filter(lift => groupFor(lift.name) === group && (!lift.bodyweight || lift.repRecords.every(record => record.weight === 0)))
    .sort((a, b) => b.workouts.length - a.workouts.length || place(a.name) - place(b.name));
  if (!best) return undefined;
  return trendOf(best);
}
function trendOf({ name, bodyweight, unit, workouts }: ExerciseProgress): MainLift {
  const points = workouts.slice(-MOST_POINTS).map(record => ({ at: record.finishedAt, value: bodyweight ? record.reps : record.weight }));
  return { name, measure: bodyweight ? 'reps' : unit, points };
}
/** The recent trend of one exercise, in the unit it was logged in most. */
export function liftProgress(history: readonly Workout[], name: string, now: number): MainLift | undefined {
  const recent = history.filter(workout => workout.finishedAt !== null && daysBetween(workout.finishedAt, now) <= RECENT_DAYS);
  const [best] = buildWorkoutProgress(recent).filter(lift => sameLift(lift.name, name) && (!lift.bodyweight || lift.repRecords.every(record => record.weight === 0))).sort((a, b) => b.workouts.length - a.workouts.length);
  return best && trendOf(best);
}

export function muscleProgress(history: readonly Workout[], group: MuscleGroup, now: number): MuscleProgress {
  const lift = mainLift(history, group, now), at = lastTrained(history)[group];
  return { ...(lift ? { lift } : {}), setsThisWeek: weeklyMuscleTraining(history, now, 1)[0].sets[group], ...(at === undefined ? {} : { lastTrainedAt: at }) };
}
