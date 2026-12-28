import type { WeightUnit, Workout, WorkoutData, WorkoutExercise, WorkoutSet } from '@/types/workout';
import { amountOf, daysBetween } from '@/core/liftPlan';
import { findPreviousExercise } from '@/core/previousWorkout';
import { plainNumber } from '@/core/weightDisplay';
import { countOf } from '@/components/trainingDetailText';

export const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
export const signedNumber = (value: number) => value < 0 ? `−${plainNumber(-value)}` : plainNumber(value);

type Kind = Pick<WorkoutExercise, 'bodyweight' | 'timed'>;
/** "100 kg × 5", "12 reps", "45 s", or "10 reps with +5 kg" for added load on a bodyweight exercise. */
export function setText(exercise: Kind, weight: number, amount: number, unit: WeightUnit): string {
  const count = exercise.timed ? `${amount} s` : countOf(amount, 'rep');
  if (!exercise.bodyweight) return `${plainNumber(weight)} ${unit} × ${exercise.timed ? count : amount}`;
  if (!weight) return count;
  return weight > 0 ? `${count} with ${plainNumber(weight)} ${unit}` : `${count} with ${plainNumber(-weight)} ${unit} of help`;
}
export const loggedText = (exercise: Kind, set: WorkoutSet, unit: WeightUnit) => setText(exercise, set.weight, amountOf(set), unit);

/** The working sets of this exercise in the latest earlier workout that used the same unit. */
export function lastTime(data: WorkoutData, exercise: Kind & { readonly name: string }, unit: WeightUnit, startedAt: number): readonly WorkoutSet[] {
  const current: Workout = { id: '', name: '', unit, startedAt, finishedAt: null, exercises: [] };
  return findPreviousExercise(data.history, current, exercise.name, 'regular', exercise.bodyweight === true, exercise.timed === true)?.sets ?? [];
}
export function agoText(then: number, now: number): string {
  const days = daysBetween(then, now);
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? `on ${new Date(then).toLocaleDateString(undefined, { weekday: 'long' })}` : `${days} days ago`;
}
