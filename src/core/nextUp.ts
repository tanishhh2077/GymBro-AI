import type { MuscleGroup } from '@/types/training';
import type { WeightUnit, Workout, WorkoutData } from '@/types/workout';
import { draftFromWorkout, GROUPS, groupsOf, workoutOffers, type WorkoutDraft } from './liftPlan';
import { draftForMuscles, draftFromPlanDay, nextPlanDay, skipAvoided, usualUnit, wishesOf } from './trainingPlan';

/** The unit for new workouts: the one used last, else the one from About you, else the region's. */
export function unitFor(data: WorkoutData): WeightUnit {
  const { last } = workoutOffers(data.history, 0), about = data.about;
  return last?.unit ?? about?.unit ?? (about?.lengthUnit ? about.lengthUnit === 'cm' ? 'kg' : 'lb' : usualUnit());
}

/** The workout to suggest, by plain rules, and why: the plan's turn, the one done longest ago, the last one again, or a first one. */
export interface NextUp {
  readonly why: 'plan' | 'turn' | 'again' | 'first';
  readonly name: string;
  readonly groups: readonly MuscleGroup[];
  /** The last time this same workout was done. */
  readonly last?: Workout;
  readonly draft: (unit: WeightUnit, newId: () => string) => WorkoutDraft;
}

export function nextUp(data: WorkoutData, now: number): NextUp {
  const { history, training } = data, wishes = wishesOf(data);
  const planned = nextPlanDay(training?.plan, history);
  if (planned) return { why: 'plan', name: planned.day.name, groups: GROUPS.filter(group => planned.day.muscles.includes(group)),
    ...(planned.last ? { last: planned.last } : {}), draft: (unit, newId) => draftFromPlanDay(planned.day, unit, history, newId, wishes) };
  const { next, last } = workoutOffers(history, now), again = next ?? last;
  if (again) return { why: next ? 'turn' : 'again', name: again.name, groups: groupsOf(again.exercises), last: again, draft: (_unit, newId) => { const draft = draftFromWorkout(again, newId); return next ? skipAvoided(draft, history, wishes) : draft; } };
  return { why: 'first', name: 'Full Body', groups: GROUPS, draft: (unit, newId) => draftForMuscles(GROUPS, unit, history, newId, wishes) };
}
