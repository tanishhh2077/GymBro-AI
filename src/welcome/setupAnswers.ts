import { careAreas, withAvoided } from '@/core/trainingPlan';
import type { PersonalDetails, TrainingSetup } from '@/types/training';
import type { WorkoutData } from '@/types/workout';
import type { WorkoutStore } from '@/store/useWorkoutStore';

export type Topic = 'goal' | 'days' | 'split' | 'care' | 'voice' | 'about';
/** Only what was answered this time. A key holding undefined clears the saved answer. */
export interface Answers { readonly training: Partial<TrainingSetup>; readonly about: Partial<PersonalDetails> }

const TOPICS: readonly Topic[] = ['goal', 'days', 'split', 'care', 'voice', 'about'], PERSONAL: readonly Topic[] = ['care', 'about'];
/** What to ask in this library. Training answers sync and personal ones do not, so a second phone asks only the second half. */
export function topicsFor(data: WorkoutData): readonly Topic[] {
  // Marking an exercise "Don't suggest this" answers none of these questions.
  const answered = data.training && Object.keys(data.training).join() !== 'avoid';
  return TOPICS.filter(topic => PERSONAL.includes(topic) ? !data.about : !answered);
}

/** Adds the answers to what is saved now, which sync may have changed since the first question. */
export async function saveAnswers(store: WorkoutStore, { training, about }: Answers): Promise<boolean> {
  if (Object.keys(training).length) {
    // The day builder never adds a marked exercise by itself, so one in a new plan was chosen by name, which lifts the mark.
    const chosen = training.plan?.days.flatMap(day => day.exercises ?? []) ?? [];
    const next = chosen.reduce((all, name) => withAvoided(all, name, false), { ...store.getState().data.training, ...training });
    if (!(await store.getState().saveTraining(next)).ok) return false;
  }
  return !Object.keys(about).length || (await store.getState().savePersonalDetails({ ...store.getState().data.about, ...about })).ok;
}

/** The new list of areas with anything else that was saved there kept. */
export function withAreas(saved: readonly string[] | undefined, areas: readonly string[]): readonly string[] | undefined {
  const known: readonly string[] = careAreas(saved), all = [...areas, ...(saved ?? []).filter(item => !known.includes(item))];
  return all.length ? all : undefined;
}
