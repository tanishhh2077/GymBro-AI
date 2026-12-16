import type { WorkoutData } from '@/types/workout';

/** How a name reads on screen: composed accents, no invisible format characters, runs of spaces shown as one. */
function appearance(name: string): string {
  return name.normalize('NFC').replace(/\p{Cf}/gu, '').replace(/\s+/gu, ' ');
}

/**
 * Progress and goals match exact saved names, so "Bench  press" (two spaces) or a decomposed "é" is its own
 * group even though it renders exactly like another name. Each name that looks like another gets a spelling
 * number, in code-unit order, so the groups can be told apart; names that already look different get none.
 */
export function nameSpellings(data: Pick<WorkoutData, 'history' | 'goals'>): ReadonlyMap<string, number> {
  const names = new Set<string>();
  for (const workout of data.history) {
    if (workout.finishedAt === null) continue;
    for (const exercise of workout.exercises) names.add(exercise.name);
  }
  for (const goal of data.goals ?? []) names.add(goal.name);
  const alike = new Map<string, string[]>();
  for (const name of names) alike.set(appearance(name), [...(alike.get(appearance(name)) ?? []), name]);
  const spellings = new Map<string, number>();
  for (const group of alike.values()) {
    if (group.length < 2) continue;
    group.sort((left, right) => left < right ? -1 : left > right ? 1 : 0).forEach((name, index) => spellings.set(name, index + 1));
  }
  return spellings;
}

export const SPELLING_NOTE = 'Names marked with a spelling number look alike but were saved with different spacing or characters, so their records and goals stay separate.';
