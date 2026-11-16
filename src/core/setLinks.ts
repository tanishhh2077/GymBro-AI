import { ANALYSIS_EXERCISES, type AnalysisExercise } from './analysisExercises';
import type { SetLink } from '@/types';
import type { Workout, WorkoutData, WorkoutExercise, WorkoutSet } from '@/types/workout';

const BENCH_NAMES = new Set(['bench press', 'bench', 'barbell bench press', 'flat bench press', 'flat barbell bench press']);

const normalizedName = (name: string) => name.toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();

/** Retain D-039's explicit flat-bench aliases; never match by a keyword. */
export function isBenchPressName(name: string): boolean {
  return BENCH_NAMES.has(normalizedName(name));
}

/** Display-name/id equality plus legacy bench aliases only. Custom names need
 * an explicit user choice; search keywords from the workout library are not identities. */
export function matchingAnalysisExercise(name: string): AnalysisExercise | null {
  const key = normalizedName(name);
  const id = isBenchPressName(name) ? 'bench-press' : null;
  return ANALYSIS_EXERCISES.find(e => e.id === id || normalizedName(e.name) === key || normalizedName(e.id) === key) ?? null;
}

export function sameSetLink(a: SetLink, b: SetLink): boolean {
  return a.workoutId === b.workoutId && a.exerciseId === b.exerciseId && a.setId === b.setId;
}

export interface ResolvedSet {
  place: 'active' | 'history';
  workout: Workout;
  exercise: WorkoutExercise;
  set: WorkoutSet;
  /** The set's current 1-based position, which changes if an earlier set is removed. */
  setNumber: number;
}

/**
 * Exercise and set IDs are unique only inside one workout, so all three IDs must
 * match, starting from the workout; names and positions are never used.
 */
export function resolveSetLink(data: WorkoutData, link: SetLink): ResolvedSet | null {
  const active = data.active?.id === link.workoutId ? data.active : null;
  const workout = active ?? data.history.find(w => w.id === link.workoutId);
  if (!workout) return null;
  const exercise = workout.exercises.find(e => e.id === link.exerciseId);
  if (!exercise) return null;
  const index = exercise.sets.findIndex(s => s.id === link.setId);
  if (index < 0) return null;
  return { place: active ? 'active' : 'history', workout, exercise, set: exercise.sets[index], setNumber: index + 1 };
}

/** A catalog choice was made for this exact name. Renames require a new request,
 * even if all three IDs survive; set values and positions may still change. */
export function resolveLinkedSet(data: WorkoutData, link: SetLink, exerciseName: string | undefined): ResolvedSet | null {
  if (exerciseName === undefined) return null;
  const found = resolveSetLink(data, link);
  return found?.exercise.name === exerciseName ? found : null;
}
