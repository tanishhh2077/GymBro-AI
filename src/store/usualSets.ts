import type { WorkoutDraft } from '@/core/liftPlan';
import type { WorkoutData } from '@/types/workout';

/**
 * The next workout is copied from the last one, so a lighter day would quietly become the plan. This remembers how many
 * sets its exercises usually have, by the exercise's own id, on this device only. It holds no reason and no sleep.
 */
export const usualSetsKey = (scope: string) => `gymbro-ai:usual-sets:${scope}`;
/** More lighter exercises than anyone repeats from; the oldest go first. */
const MOST = 200;

function read(scope: string): [id: string, sets: number][] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(usualSetsKey(scope)) ?? '[]');
    return Array.isArray(saved) ? saved.filter((row): row is [string, number] => Array.isArray(row) && typeof row[0] === 'string' && Number.isInteger(row[1]) && row[1] >= 1 && row[1] <= 100) : [];
  } catch { return []; }
}
/** Call once a lighter draft has become a workout. An exercise whose sets the person changed by hand keeps their number. */
export function rememberUsualSets(scope: string, draft: WorkoutDraft, started: readonly { readonly id: string }[]): void {
  const rows = draft.exercises.flatMap((item, i): [string, number][] => {
    const usual = draft.usualSets?.[item.id];
    return usual !== undefined && item.targetSets === usual - 1 && started[i] ? [[started[i].id, usual]] : [];
  });
  if (!rows.length) return;
  try { window.localStorage.setItem(usualSetsKey(scope), JSON.stringify([...read(scope), ...rows].slice(-MOST))); } catch { /* The next workout then starts from the lighter one. */ }
}
/** The library with lighter days counted at their usual sets, for planning what comes next. */
export function withUsualSets(data: WorkoutData, scope: string): WorkoutData {
  const usual = new Map(read(scope));
  if (!usual.size || !data.history.some(workout => workout.exercises.some(exercise => usual.has(exercise.id)))) return data;
  return { ...data, history: data.history.map(workout => workout.exercises.some(exercise => usual.has(exercise.id))
    ? { ...workout, exercises: workout.exercises.map(exercise => usual.has(exercise.id) ? { ...exercise, targetSets: usual.get(exercise.id)! } : exercise) } : workout) };
}
