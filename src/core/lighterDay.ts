import type { WorkoutDraft } from './liftPlan';

/** The same workout with one set fewer of each exercise, never below one. The weights stay the person's own choice. */
export function lighter(draft: WorkoutDraft, note: string): WorkoutDraft {
  const fewer = draft.exercises.filter(item => item.targetSets !== undefined && item.targetSets > 1);
  return { ...draft, note: [draft.note, note].filter(Boolean).join('. '), usualSets: Object.fromEntries(fewer.map(item => [item.id, item.targetSets!])),
    exercises: draft.exercises.map(item => fewer.includes(item) ? { ...item, targetSets: item.targetSets! - 1 } : item) };
}
