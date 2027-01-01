import type { BodyEntry } from './body';
import type { PersonalDetails, TrainingSetup } from './training';

export type WeightUnit = 'lb' | 'kg';
export type SetKind = 'regular' | 'warmup';
/** Schema5 rpe is the lifter's 1-10 effort rating in 0.5 steps; it never changes records, progress or volume. */
interface LoggedSet { readonly id: string; readonly weight: number; readonly kind?: SetKind; readonly rpe?: number }
export interface RepSet extends LoggedSet { readonly reps: number; readonly seconds?: undefined }
/** Schema7: a set held for time, such as a plank. It has no reps, so it never enters rep counts, records or volume. */
export interface TimedSet extends LoggedSet { readonly seconds: number; readonly reps?: undefined }
/** Every set of a `timed` exercise is a TimedSet and every set of any other exercise is a RepSet. */
export type WorkoutSet = RepSet | TimedSet;
/**
 * Planned values only; targetWeight is in the routine's/workout's unit and is never an actual logged set.
 * Schema7 targetSeconds belongs to timed exercises, targetReps to all others.
 */
export interface RoutineTargets {
  readonly targetSets?: number; readonly targetReps?: number; readonly targetWeight?: number; readonly targetSeconds?: number;
}
/**
 * Schema5 plan details shared by routine and workout exercises. `superset` is a group ID used by two or
 * more neighbouring exercises. On a `bodyweight` exercise a set's weight is added load, negative for assistance.
 * A schema7 `timed` exercise logs seconds instead of reps.
 */
export interface ExerciseDetail { readonly superset?: string; readonly bodyweight?: true; readonly timed?: true }
export interface RoutineExerciseInput extends RoutineTargets, ExerciseDetail { readonly name: string }
export interface RoutineExercise extends RoutineExerciseInput { readonly id: string }
export interface RoutineInput { readonly name: string; readonly unit: WeightUnit; readonly exercises: readonly RoutineExerciseInput[] }
export interface WorkoutRoutine extends RoutineInput { readonly id: string; readonly exercises: readonly RoutineExercise[] }
export interface WorkoutExercise extends RoutineTargets, ExerciseDetail { readonly id: string; readonly name: string; readonly sets: readonly WorkoutSet[] }
export interface Workout {
  readonly id: string;
  readonly name: string;
  readonly unit: WeightUnit;
  /** Epoch milliseconds; entered loads remain in this workout's explicit unit. */
  readonly startedAt: number;
  readonly finishedAt: number | null;
  readonly exercises: readonly WorkoutExercise[];
  /** Schema4 free-text note; omitted when empty. */
  readonly note?: string;
}
/** A planned target (reps at weight) for one exact exercise name, unit and bodyweight setting; never a logged set. */
export interface WorkoutGoalInput {
  readonly name: string;
  readonly unit: WeightUnit;
  readonly bodyweight?: boolean;
  readonly weight: number;
  readonly reps: number;
}
export interface WorkoutGoal extends Omit<WorkoutGoalInput, 'bodyweight'> {
  readonly id: string;
  readonly bodyweight?: true;
  /** Epoch milliseconds when the goal was created. */
  readonly createdAt: number;
}
export interface WorkoutData {
  readonly version: 2 | 3 | 4 | 5 | 6 | 7 | 8;
  readonly revision: number;
  readonly active: Workout | null;
  readonly history: readonly Workout[];
  /** Omitted when upgrading legacy data so exact-cap records do not grow on read. */
  readonly routines?: readonly WorkoutRoutine[];
  /** Schema5 goals; omitted until the first goal is created. */
  readonly goals?: readonly WorkoutGoal[];
  /** Schema6 body weight and measurements; omitted until the first entry. Never feeds workout metrics. */
  readonly bodyLog?: readonly BodyEntry[];
  /** Schema6 standing notes keyed by exact exercise name (no fuzzy matching); omitted until the first note. */
  readonly exerciseNotes?: Readonly<Record<string, string>>;
  /** Schema7 answers that shape training; they sync. Omitted until the first answer. */
  readonly training?: TrainingSetup;
  /** Schema7 details about the person. Like bodyLog they stay on this device: syncSnapshot removes them. */
  readonly about?: PersonalDetails;
}
export type WorkoutResult = { ok: true } | { ok: false; message: string };
