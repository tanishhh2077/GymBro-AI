import type { Workout } from '@/types/workout';

export interface HistoryFilters { query: string; from: string; to: string }

function localDateKey(date: Date): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}
function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') &&
    localDateKey(new Date(`${value}T12:00:00`)) === Number(value.replace(/-/g, ''));
}
/**
 * Names are kept as typed or imported, so text that reads the same can differ underneath: a page shows a run of spaces
 * as one and a decomposed accent like a composed one, and format characters are invisible. Search compares the text
 * as it reads, as nameSpellings does for Progress groups, and ignores letter case.
 */
function searchText(value: string): string {
  return value.normalize('NFC').replace(/\p{Cf}/gu, '').replace(/\s+/gu, ' ').trim().toLowerCase();
}

/** Reads validated saved history without changing records or their input order. */
export function filterWorkoutHistory(history: readonly Workout[], filters: HistoryFilters): { workouts: Workout[]; error: string | null } {
  const { from, to } = filters;
  if (from && !validDate(from)) return { workouts: [], error: 'Enter a valid From date.' };
  if (to && !validDate(to)) return { workouts: [], error: 'Enter a valid To date.' };
  if (from && to && from > to) return { workouts: [], error: 'From date must be on or before To date.' };
  const query = searchText(filters.query);
  const fromKey = from ? Number(from.replace(/-/g, '')) : null;
  const toKey = to ? Number(to.replace(/-/g, '')) : null;
  const workouts = history.filter(workout => {
    if (typeof workout.finishedAt !== 'number' || workout.finishedAt <= 0 || Number.isNaN(workout.finishedAt)) return false;
    const day = localDateKey(new Date(workout.finishedAt));
    const workoutName = searchText(workout.name ?? '');
    return (fromKey === null || day >= fromKey) && (toKey === null || day <= toKey) &&
      (!query || workoutName.includes(query) || workout.exercises.some(e => Boolean(e.name && searchText(e.name).includes(query))));
  }).sort((a, b) => b.finishedAt! - a.finishedAt!);
  return { workouts, error: null };
}
