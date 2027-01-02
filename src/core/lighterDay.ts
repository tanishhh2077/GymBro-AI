import type { DraftExercise, WorkoutDraft } from './liftPlan';

/** The same workout with one set fewer of each exercise, never below one. The weights stay the person's own choice. */
export function lighter(draft: WorkoutDraft, note: string): WorkoutDraft {
  const fewer = draft.exercises.filter(item => item.targetSets !== undefined && item.targetSets > 1);
  return { ...draft, note: [draft.note, note].filter(Boolean).join('. '), usualSets: Object.fromEntries(fewer.map(item => [item.id, item.targetSets!])),
    exercises: draft.exercises.map(item => fewer.includes(item) ? { ...item, targetSets: item.targetSets! - 1 } : item) };
}

const KEPT_WHEN_SHORT = 3;
/** The same workout cut to its first exercises, which are the big ones. Two done as a superset stay together. */
export function shorter(draft: WorkoutDraft): WorkoutDraft {
  const first = draft.exercises.slice(0, KEPT_WHEN_SHORT), pairs = new Set(first.flatMap(item => item.superset ?? []));
  const stays = (item: DraftExercise) => first.includes(item) || (item.superset !== undefined && pairs.has(item.superset));
  const exercises = draft.exercises.filter(stays), leftOut = draft.exercises.filter(item => !stays(item));
  if (!leftOut.length) return draft;
  return { ...draft, exercises, note: [draft.note, `Shorter today: the first ${exercises.length} exercises`].filter(Boolean).join('. '),
    leftOut: leftOut.map(item => { const plain: Omit<DraftExercise, 'id'> & { id?: string } = { ...item }; delete plain.id; return plain; }) };
}
