import type { WorkoutDraft } from '@/core/liftPlan';
import type { RoutineExerciseInput, Workout, WorkoutData } from '@/types/workout';

/**
 * The next workout is copied from the last one, so a lighter day would quietly become the plan. This remembers how many
 * sets its exercises usually have, by the exercise's own id, on this device only. It holds no reason and no sleep.
 */
export const usualSetsKey = (scope: string) => `gymbro-ai:usual-sets:${scope}`;
/** The same for a shorter day: the exercises left out of a workout, by the workout's own id. */
export const leftOutKey = (scope: string) => `gymbro-ai:left-out:${scope}`;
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
function readLeftOut(scope: string): [workout: string, exercises: RoutineExerciseInput[]][] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(leftOutKey(scope)) ?? '[]');
    return Array.isArray(saved) ? saved.filter((row): row is [string, RoutineExerciseInput[]] => Array.isArray(row) && typeof row[0] === 'string' && Array.isArray(row[1])
      && row[1].every(item => typeof (item as RoutineExerciseInput | null)?.name === 'string')) : [];
  } catch { return []; }
}
/** Call once a shorter draft has become a workout. An exercise the person put back by hand is not left out. */
export function rememberLeftOut(scope: string, draft: WorkoutDraft, started: Workout): void {
  const exercises = (draft.leftOut ?? []).filter(item => !started.exercises.some(kept => kept.name === item.name));
  if (!exercises.length) return;
  try { window.localStorage.setItem(leftOutKey(scope), JSON.stringify([...readLeftOut(scope), [started.id, exercises]].slice(-MOST))); } catch { /* The next workout then starts from the shorter one. */ }
}
/** Takes both lists along when a library moves, because its exercises and workouts keep their ids. */
export function moveUsualSets(from: string, to: string): void {
  const sets = read(from), leftOut = readLeftOut(from);
  try {
    if (sets.length) window.localStorage.setItem(usualSetsKey(to), JSON.stringify([...sets, ...read(to)].slice(-MOST)));
    if (leftOut.length) window.localStorage.setItem(leftOutKey(to), JSON.stringify([...leftOut, ...readLeftOut(to)].slice(-MOST)));
    for (const key of [usualSetsKey(from), leftOutKey(from)]) window.localStorage.removeItem(key);
  } catch { /* The next workout then starts from the lighter or shorter one. */ }
}
/** The library with lighter and shorter days counted as they usually are, for planning what comes next. Nothing is added to what was logged. */
export function withUsualSets(data: WorkoutData, scope: string): WorkoutData {
  const usual = new Map(read(scope)), leftOut = new Map(readLeftOut(scope));
  const changed = (workout: Workout) => leftOut.has(workout.id) || workout.exercises.some(exercise => usual.has(exercise.id));
  if (!data.history.some(changed)) return data;
  return { ...data, history: data.history.map(workout => !changed(workout) ? workout : { ...workout, exercises: [
    ...workout.exercises.map(exercise => usual.has(exercise.id) ? { ...exercise, targetSets: usual.get(exercise.id)! } : exercise),
    // Left out is an exercise with no sets, as one skipped by hand would be.
    ...(leftOut.get(workout.id) ?? []).filter(item => !workout.exercises.some(exercise => exercise.name === item.name)).map((item, i) => ({ ...item, id: `${workout.id}-left-out-${i}`, sets: [] })),
  ] }) };
}
