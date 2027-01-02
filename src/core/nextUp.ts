import type { MuscleGroup } from '@/types/training';
import type { WeightUnit, Workout, WorkoutData } from '@/types/workout';
import { draftFromWorkout, GROUPS, groupsOf, recentWorkouts, workoutOffers, type WorkoutDraft } from './liftPlan';
import { draftForMuscles, draftFromPlanDay, lastNamed, planDays, skipAvoided, usualUnit, wishesOf, type NamedDay } from './trainingPlan';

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

function plannedUp(data: WorkoutData, day: NamedDay): NextUp {
  const { history } = data, last = lastNamed(day.name, history);
  return { why: 'plan', name: day.name, groups: GROUPS.filter(group => day.muscles.includes(group)), ...(last ? { last } : {}),
    draft: (unit, newId) => draftFromPlanDay(day, unit, history, newId, wishesOf(data)) };
}
function repeatedUp(data: WorkoutData, workout: Workout, why: 'turn' | 'again'): NextUp {
  return { why, name: workout.name, groups: groupsOf(workout.exercises), last: workout,
    draft: (_unit, newId) => { const draft = draftFromWorkout(workout, newId); return why === 'turn' ? skipAvoided(draft, data.history, wishesOf(data)) : draft; } };
}
/** The workout for days without a gym. It stands in for the day that was due, so it never takes a turn itself. */
export const ANYWHERE = 'Anywhere workout';
const inTurn = (history: readonly Workout[]) => history.filter(workout => workout.name !== ANYWHERE);
/** Every workout in rotation, the one to do first at the front: the plan's days, or without a plan the ones done lately. */
export function rotation(data: WorkoutData, now: number): readonly NextUp[] {
  const days = planDays(data.training?.plan).map(day => plannedUp(data, day));
  if (days.length) return days.sort((a, b) => (a.last?.finishedAt ?? -Infinity) - (b.last?.finishedAt ?? -Infinity) || 0);
  return recentWorkouts(inTurn(data.history), now).map(workout => repeatedUp(data, workout, 'turn')).reverse();
}

export function nextUp(data: WorkoutData, now: number): NextUp {
  const { history, training } = data;
  if (training?.plan?.days.length) return rotation(data, now)[0];
  const { next, last } = workoutOffers(inTurn(history), now), again = next ?? last;
  if (again) return repeatedUp(data, again, next ? 'turn' : 'again');
  return { why: 'first', name: 'Full Body', groups: GROUPS, draft: (unit, newId) => draftForMuscles(GROUPS, unit, history, newId, wishesOf(data)) };
}
