import type { MitraChange } from '@/core/mitraCoach';
import type { MitraStore } from '@/store/mitraStore';
import type { WorkoutStore } from '@/store/useWorkoutStore';

/**
 * Saves what Mitra changed and returns the way back, or null when it could not be saved. Undo restores only the answers
 * that changed, since sync or another screen may have changed the others meanwhile.
 */
export async function applyMitraChange(workouts: WorkoutStore, mitra: MitraStore, { memory, training, injuries }: MitraChange): Promise<(() => Promise<boolean>) | null> {
  const { data } = workouts.getState(), before = { memory: mitra.getState().memory, goal: data.training?.goal, avoid: data.training?.avoid, injuries: data.about?.injuries };
  const saveInjuries = async (next: readonly string[] | undefined) => (await workouts.getState().savePersonalDetails({ ...workouts.getState().data.about, injuries: next?.length ? next : undefined })).ok;
  if (training && !(await workouts.getState().saveTraining(training)).ok) return null;
  if (injuries && !await saveInjuries(injuries)) return null;
  if (memory) mitra.getState().remember(memory);
  return async () => {
    if (training && !(await workouts.getState().saveTraining({ ...workouts.getState().data.training, goal: before.goal, avoid: before.avoid })).ok) return false;
    if (injuries && !await saveInjuries(before.injuries)) return false;
    if (memory) mitra.getState().remember(before.memory);
    return true;
  };
}
