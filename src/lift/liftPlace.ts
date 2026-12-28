import type { SetKind, Workout, WorkoutExercise, WorkoutSet } from '@/types/workout';
import { amountOf, nextExercise, suggestedSet, type WorkoutDraft } from '@/core/liftPlan';
import { plainNumber } from '@/core/weightDisplay';

type Screen = 'choose' | 'pick' | 'saved' | 'list' | 'log' | 'sum';
/** Where the person is in the flow. App keeps it, so a look at Home or Check form comes back to the same place. */
export interface LiftPlace {
  readonly screen: Screen; readonly draft?: WorkoutDraft; /** Where Back from the list of a draft goes. */ readonly from?: Screen;
  readonly exerciseId?: string; /** A logged set being corrected. */ readonly setId?: string;
  /** The exercise the running rest leads to, and the set that started it. */ readonly restFor?: { readonly exerciseId: string; readonly saved?: { readonly exerciseId: string; readonly setId: string } };
}
export const LIFT_START: LiftPlace = { screen: 'choose' };

/** The set someone is on: the exercise already begun, or the list when nothing is. */
export function resumePlace(workout: Workout): LiftPlace {
  const next = nextExercise(workout);
  return next?.sets.length ? { screen: 'log', exerciseId: next.id } : { screen: 'list' };
}

/** What the lifter has dialled in for the set on screen. Text, so half-typed numbers stay as typed. */
export interface Entry { weight: string; amount: string; kind: SetKind; rpe: number | null }

export function firstEntry(exercise: WorkoutExercise, set: WorkoutSet | undefined, previous: readonly WorkoutSet[], workout: Workout): Entry {
  if (set) return { weight: plainNumber(set.weight), amount: String(amountOf(set)), kind: set.kind ?? 'regular', rpe: set.rpe ?? null };
  const next = suggestedSet(exercise, previous, workout.unit);
  return { weight: plainNumber(next.weight), amount: String(next.amount), kind: 'regular', rpe: null };
}
