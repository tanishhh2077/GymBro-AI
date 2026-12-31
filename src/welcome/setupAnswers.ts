import { careAreas } from '@/core/trainingPlan';
import type { PersonalDetails, TrainingSetup } from '@/types/training';
import type { WorkoutData } from '@/types/workout';
import type { WorkoutStore } from '@/store/useWorkoutStore';

export type Topic = 'goal' | 'days' | 'split' | 'care' | 'about';
/** Only what was answered this time. A key holding undefined clears the saved answer. */
export interface Answers { readonly training: Partial<TrainingSetup>; readonly about: Partial<PersonalDetails> }

const TRAINING: readonly Topic[] = ['goal', 'days', 'split'], PERSONAL: readonly Topic[] = ['care', 'about'];
/** What to ask in this library. Training answers sync and personal ones do not, so a second phone asks only the second half. */
export function topicsFor(data: WorkoutData): readonly Topic[] {
  return [...(data.training ? [] : TRAINING), ...(data.about ? [] : PERSONAL)];
}

/** Adds the answers to what is saved now, which sync may have changed since the first question. */
export async function saveAnswers(store: WorkoutStore, { training, about }: Answers): Promise<boolean> {
  if (Object.keys(training).length && !(await store.getState().saveTraining({ ...store.getState().data.training, ...training })).ok) return false;
  return !Object.keys(about).length || (await store.getState().savePersonalDetails({ ...store.getState().data.about, ...about })).ok;
}

/** The new list of areas with anything else that was saved there kept. */
export function withAreas(saved: readonly string[] | undefined, areas: readonly string[]): readonly string[] | undefined {
  const known: readonly string[] = careAreas(saved), all = [...areas, ...(saved ?? []).filter(item => !known.includes(item))];
  return all.length ? all : undefined;
}
