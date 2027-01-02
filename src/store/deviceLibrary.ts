import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { emptyWorkoutData } from '@/core/workouts';
import type { WorkoutBackup } from '@/core/workoutBackup';
import { byDay, MOST_SQUATS, parseSquats, writeSquats } from '@/core/keptSquats';
import { joinMemories, parseMitraMemory, writeMitraMemory } from '@/core/mitraMemory';
import { finishWorkout, missingSets } from '@/core/workoutSync';
import { eraseSafetyCopy } from '@/mobile/safetyCopyKeeper';
import { mitraDevice } from '@/mobile/mitraDevice';
import { healthKey, sleepNeedKey } from './healthStore';
import { mitraAsideKey, mitraKey } from './mitraStore';
import { squatKey } from './squatStore';
import { leftOutKey, moveUsualSets, usualSetsKey } from './usualSets';
import { createExerciseRestPreferences, exerciseRestKey } from './useExerciseRest';
import { shapeKey } from '@/shape/shapeMemory';
import { forgetGreeting, setupKey } from '@/welcome/welcomeMemory';
import { accountLibrary, earlierLibraries, forgetLibrary, GUEST_LIBRARY, LIBRARY_PREFIX, type RememberedAccount } from './rememberedAccount';
import type { WorkoutData } from '@/types/workout';
import { createWorkoutRepository } from './workoutRepository';
import type { WorkoutStore } from './useWorkoutStore';

async function eraseCopy(libraryName: string) {
  if (Capacitor.isNativePlatform()) await eraseSafetyCopy(Filesystem, libraryName);
}
/** Removes everything this device holds for one account's library. */
async function eraseLibrary(factory: IDBFactory, libraryName: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = factory.deleteDatabase(libraryName);
    // Another tab finishes its read or save first; the deletion then completes by itself.
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('The library could not be removed.'));
  });
  await eraseCopy(libraryName);
  const scope = libraryName.slice(LIBRARY_PREFIX.length);
  try { for (const key of [exerciseRestKey(scope), healthKey(scope), sleepNeedKey(scope), mitraKey(scope), mitraAsideKey(scope), squatKey(scope),
    usualSetsKey(scope), leftOutKey(scope), shapeKey(scope), setupKey(scope)]) window.localStorage.removeItem(key); } catch { /* Nothing was stored. */ }
  await mitraDevice()?.removeKey({ scope });
  forgetLibrary(libraryName);
}
/**
 * Removes a deleted account from this device, with any earlier library of the same person that was still waiting to be
 * added. Workouts saved without an account may be someone else's, so they stay. Safe to repeat after an interruption.
 */
export async function eraseAccountLibrary(factory: IDBFactory, account: RememberedAccount): Promise<void> {
  const own = [...account.ask, ...account.left, ...earlierLibraries(account)].filter(name => name !== GUEST_LIBRARY);
  for (const name of new Set([...own, accountLibrary(account)])) await eraseLibrary(factory, name);
  forgetGreeting();
}
export async function readLibrary(factory: IDBFactory, libraryName: string): Promise<WorkoutBackup> {
  return { format: 'gymbro-ai-workout-backup', version: 1, exportedAt: Date.now(), data: await createWorkoutRepository(factory, libraryName).load() };
}
/**
 * What `source` can bring into the account. A record that is already there came from an earlier, interrupted move and
 * may have been edited since, so the account's version stays. Sets that only the source has come as a workout of their own.
 */
export function withoutRecordsOf(account: WorkoutData, source: WorkoutBackup): WorkoutBackup {
  const mine = [...account.history, ...(account.active ? [account.active] : [])], workouts = new Set(mine.map(item => item.id));
  const known = new Set([...(account.routines ?? []), ...(account.goals ?? []), ...(account.bodyLog ?? [])].map(item => item.id));
  const { active, history, routines, goals, bodyLog, ...rest } = source.data;
  const open = active && !workouts.has(active.id) ? active : null;
  // Only one workout can be open. Nobody knows when the other one ended, so it closes at its start, as sync does.
  const closed = open && account.active ? finishWorkout(open, open.startedAt) : null;
  const apart = missingSets(mine, [...history, ...(active ? [active] : [])].filter(item => workouts.has(item.id)));
  const fresh = <T extends { id: string }>(items: readonly T[]) => items.filter(item => !known.has(item.id));
  return { ...source, data: { ...rest, active: account.active ? null : open,
    history: [...history.filter(item => !workouts.has(item.id)), ...(closed ? [closed] : []), ...apart],
    ...(routines ? { routines: fresh(routines) } : {}), ...(goals ? { goals: fresh(goals) } : {}), ...(bodyLog ? { bodyLog: fresh(bodyLog) } : {}) } };
}
/** Small choices kept beside a library: rest times, normal set counts, sleep need and Build your body. The account's own stay. */
function moveChoices(from: string, to: string) {
  if (from === to) return;
  moveUsualSets(from, to);
  const rest = createExerciseRestPreferences(from).snapshot(), own = createExerciseRestPreferences(to);
  for (const [name, seconds] of rest.values) if (!own.snapshot().values.has(name)) own.setDuration(name, seconds);
  try {
    for (const key of [sleepNeedKey, shapeKey]) {
      const old = window.localStorage.getItem(key(from));
      if (old !== null && window.localStorage.getItem(key(to)) === null) window.localStorage.setItem(key(to), old);
      window.localStorage.removeItem(key(from));
    }
    if (!rest.notice && !own.snapshot().notice) window.localStorage.removeItem(exerciseRestKey(from));
  } catch { /* They can be chosen again. */ }
}
/** Takes what Mitra was told and the kept squats along. What the account already has stays, and a copy that can't be read stays where it is. */
function moveCare(from: string, to: string) {
  if (from === to) return;
  const carry = <T>(key: (scope: string) => string, parse: (raw: string) => T, write: (value: T) => string, join: (old: T, own: T) => T) => {
    const old = window.localStorage.getItem(key(from)), own = window.localStorage.getItem(key(to));
    if (old === null) return;
    let next: string;
    try { next = own === null ? write(parse(old)) : write(join(parse(old), parse(own))); } catch { return; }
    window.localStorage.setItem(key(to), next); window.localStorage.removeItem(key(from));
  };
  carry(mitraKey, parseMitraMemory, writeMitraMemory, joinMemories);
  carry(squatKey, parseSquats, writeSquats, (old, own) => byDay([...old.filter(item => !own.some(other => other.id === item.id)), ...own]).slice(0, MOST_SQUATS).reverse());
}
/**
 * Moves the records in `libraryName` into the open account library. The source is emptied only after the account
 * library has them, so an interruption leaves them in one place or both, never in neither.
 */
export async function moveLibrary(factory: IDBFactory, libraryName: string, store: WorkoutStore, scope: string): Promise<void> {
  const source = await readLibrary(factory, libraryName), { data } = store.getState();
  const result = await store.getState().restoreBackup(withoutRecordsOf(data, source), data.revision, 'guest');
  if (!result.ok) throw new Error(result.message);
  const from = libraryName === GUEST_LIBRARY ? 'guest' : libraryName.slice(LIBRARY_PREFIX.length);
  moveCare(from, scope); moveChoices(from, scope);
  const revision = source.data.revision;
  await createWorkoutRepository(factory, libraryName).save(revision, { ...emptyWorkoutData(), revision });
  // The account already has the records, so a copy that stays behind is no reason to report a failure. An earlier
  // account's database also holds what it last synced, so it goes entirely.
  await (libraryName === GUEST_LIBRARY ? eraseCopy(libraryName) : eraseLibrary(factory, libraryName)).catch(() => {});
}
