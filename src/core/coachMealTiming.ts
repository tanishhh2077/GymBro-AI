import type { ModelInput } from './modelInput';

type MealTimingPair = { mealRef: string; exerciseRef: string };

export type MealTimingResult =
  | ({ status: 'available'; elapsedMs: number } & MealTimingPair)
  | {
    status: 'unavailable';
    reason: 'missing-evidence' | 'unexpected-domain' | 'not-recorded' | 'time-imprecise' | 'time-unreadable';
    evidence: 'meal' | 'exercise';
  }
  | { status: 'unavailable'; reason: 'meal-not-before-exercise' };

/**
 * Measure the gap between two caller-designated records in this prepared input.
 * The caller identifies a logged meal and an exercise whose timestamp (or interval
 * start) marks its recorded start. A nutrition label alone cannot classify food.
 * The result describes only the selected pair, even when the diary is incomplete.
 * `time-imprecise` means the record is known only to a day or (for a meal) an interval;
 * `time-unreadable` means the time it carries could not be read, which buildModelInput never emits.
 */
export function measureLoggedMealTiming(input: ModelInput, { mealRef, exerciseRef }: MealTimingPair): MealTimingResult {
  const meal = input.evidence.find(item => item.ref === mealRef);
  if (!meal) return { status: 'unavailable', reason: 'missing-evidence', evidence: 'meal' };
  if (meal.domain !== 'nutrition') return { status: 'unavailable', reason: 'unexpected-domain', evidence: 'meal' };
  if (meal.status !== 'recorded') return { status: 'unavailable', reason: 'not-recorded', evidence: 'meal' };
  if (meal.time.precision !== 'instant') return { status: 'unavailable', reason: 'time-imprecise', evidence: 'meal' };
  // An input not built by buildModelInput may carry an unreadable time, which gives nothing to measure from.
  const mealAt = Date.parse(meal.time.at);
  if (!Number.isFinite(mealAt)) return { status: 'unavailable', reason: 'time-unreadable', evidence: 'meal' };

  const exercise = input.evidence.find(item => item.ref === exerciseRef);
  if (!exercise) return { status: 'unavailable', reason: 'missing-evidence', evidence: 'exercise' };
  if (exercise.domain !== 'exercise') return { status: 'unavailable', reason: 'unexpected-domain', evidence: 'exercise' };
  if (exercise.status !== 'recorded') return { status: 'unavailable', reason: 'not-recorded', evidence: 'exercise' };
  if (exercise.time.precision === 'day') {
    return { status: 'unavailable', reason: 'time-imprecise', evidence: 'exercise' };
  }

  // ModelInput serializes validated instants in UTC, so elapsed time is independent of local clock changes.
  const exerciseStart = Date.parse(exercise.time.precision === 'instant' ? exercise.time.at : exercise.time.start);
  if (!Number.isFinite(exerciseStart)) return { status: 'unavailable', reason: 'time-unreadable', evidence: 'exercise' };
  const elapsedMs = exerciseStart - mealAt;
  if (elapsedMs <= 0) return { status: 'unavailable', reason: 'meal-not-before-exercise' };

  return { status: 'available', mealRef, exerciseRef, elapsedMs };
}
