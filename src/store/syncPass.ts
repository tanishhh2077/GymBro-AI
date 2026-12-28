import type { StoreApi } from 'zustand/vanilla';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { CloudError, mergeWorkoutSync, sameSyncData, syncSnapshot, type CloudProblem, type SharedWorkoutSnapshot, type WorkoutCloud } from '@/core/workoutSync';
import type { Workout, WorkoutData } from '@/types/workout';
import type { SyncedWorkoutRepository, WorkoutRepository } from './workoutRepository';

/**
 * 'held': this device cannot take the cloud's changes now, for example while a form is open; nothing was lost.
 * `closed` is a workout that was open here or elsewhere and is now in History because of this sync.
 */
export type SyncOutcome = { status: 'synced'; closed: Workout | null } | { status: 'held' }
  | { status: 'failed'; problem: CloudProblem; message: string };
interface SyncableState { data: WorkoutData; loaded: boolean; busy: boolean; needsReload: boolean }

const MAX_TRIES = 4;
const isSynced = (repository: WorkoutRepository): repository is SyncedWorkoutRepository => 'saveSync' in repository;

/**
 * Brings one library and its cloud copy together. The network is used while the person keeps logging: only the short
 * local save at the end makes the store busy, and it merges again with whatever was logged meanwhile.
 *
 * `canApply` is asked right before the library changes under the screen.
 */
export function createSyncPass<T extends SyncableState>(repository: WorkoutRepository, store: Pick<StoreApi<T>, 'getState' | 'setState' | 'subscribe'>) {
  const get = (): SyncableState => store.getState();
  const set = (state: Partial<SyncableState>) => store.setState(state as Partial<T>);
  /** The cloud revision whose contents were compared since the app opened; later reads can ask for changes only. */
  let compared: number | undefined;
  /** What this device last sent, until the baseline records it: the true common ancestor if the local save must wait. */
  let sent: { revision: number; data: WorkoutData } | null = null;
  /** The local revision known to match the cloud, which makes a pass with nothing to do cost one small request. */
  let settled: number | undefined;
  /** Kept across tries, because a later one no longer sees the change. */
  let closed: Workout | null = null;

  /** Waits for a save in progress; false when the library cannot be used. */
  async function idle(): Promise<boolean> {
    if (get().busy) await new Promise<void>(resolve => {
      const stop = store.subscribe(state => { if (!state.busy) { stop(); resolve(); } });
    });
    return get().loaded && !get().needsReload;
  }
  async function attempt(repo: SyncedWorkoutRepository, cloud: WorkoutCloud, canApply: () => boolean): Promise<SyncOutcome | 'done' | 'again'> {
    if (!await idle()) return { status: 'held' };
    const newer = compared !== undefined && settled === get().data.revision ? await cloud.read(compared) : undefined;
    if (newer === null) return 'done';
    const [shared, stored] = [await repo.loadSync(), await repo.load()];
    const local = get().data;
    if (get().busy) return 'again';
    if (stored.revision !== local.revision) {
      // Another tab saved. Show that library here before merging; a form opened on the older one keeps its place.
      if (!canApply()) return { status: 'held' };
      set({ data: stored });
      return 'again';
    }
    const remote = newer ?? await cloud.read(compared === shared.revision ? compared : undefined) ?? shared;
    // The cloud revision only grows, and the baseline is exactly what the cloud confirmed at its revision. A lower
    // revision, or the same one with other contents, means the cloud library was replaced or reset, so the baseline is
    // not a common ancestor: an empty base adds records and deletes none.
    const replaced = remote.revision < shared.revision || (remote.revision === shared.revision && !sameSyncData(remote.data, shared.data));
    if (!sent && !replaced && remote.revision > shared.revision) {
      // A write that landed although its answer was lost is this device's own. Without this, a workout discarded since
      // would return from the cloud as if another device had added it. If someone saved after it, nothing shows whether
      // it landed; the older baseline then brings such a record back, but never loses one.
      const pending = await repo.loadPending();
      if (pending?.sent.revision === remote.revision && sameSyncData(pending.sent.data, remote.data)) sent = { revision: remote.revision, data: pending.local };
    }
    const base = replaced ? emptyWorkoutData() : sent && remote.revision >= sent.revision ? sent.data : shared.data;
    const merged = mergeWorkoutSync(base, local, remote.data);
    const changesHere = !sameSyncData(merged.data, local);
    if (changesHere && !canApply()) return { status: 'held' };

    let confirmed: SharedWorkoutSnapshot = remote;
    if (!sameSyncData(merged.data, remote.data)) {
      const data = syncSnapshot(merged.data), before = syncSnapshot(local);
      // A full device is when a copy in the cloud matters most, so a failure here does not stop the write.
      await repo.savePending({ sent: { revision: remote.revision + 1, data }, local: before }).catch(() => {});
      confirmed = { revision: await cloud.write(remote.revision, data), data };
      sent = { revision: confirmed.revision, data: before };
    }
    compared = confirmed.revision;
    if (!changesHere) {
      if (confirmed !== shared) await repo.saveShared(shared.revision, confirmed);
      sent = null;
      settled = local.revision;
      return get().data.revision === local.revision ? 'done' : 'again';
    }
    return apply(repo, local, merged, confirmed, canApply);
  }
  async function apply(repo: SyncedWorkoutRepository, local: WorkoutData, merged: ReturnType<typeof mergeWorkoutSync>,
    confirmed: SharedWorkoutSnapshot, canApply: () => boolean): Promise<SyncOutcome | 'done' | 'again'> {
    if (!await idle() || !canApply()) return { status: 'held' };
    const current = get().data;
    const next = current === local ? merged : mergeWorkoutSync(local, current, confirmed.data);
    set({ busy: true });
    try {
      const data = await repo.saveSync(current.revision, next.data, confirmed);
      set({ data, busy: false });
      sent = null;
      closed ??= next.movedToHistory ?? data.history.find(workout => workout.id === current.active?.id) ?? null;
      if (!sameSyncData(data, confirmed.data)) return 'again';
      settled = data.revision;
      return 'done';
    } catch (error) {
      set({ busy: false });
      throw error;
    }
  }
  return async function sync(cloud: WorkoutCloud, canApply: () => boolean): Promise<SyncOutcome> {
    if (!isSynced(repository)) return { status: 'failed', problem: 'other', message: 'Sync storage is unavailable.' };
    closed = null;
    for (let tries = 0; tries < MAX_TRIES; tries += 1) {
      try {
        const outcome = await attempt(repository, cloud, canApply);
        if (outcome === 'again') continue;
        return outcome === 'done' ? { status: 'synced', closed } : outcome;
      } catch (error) {
        // Another device or another tab saved in between, so the next try starts from what they saved.
        if (error instanceof CloudError ? error.problem === 'stale' : error instanceof WorkoutError && error.kind === 'conflict') continue;
        if (error instanceof CloudError) return { status: 'failed', problem: error.problem, message: error.message };
        return { status: 'failed', problem: 'other', message: error instanceof WorkoutError ? error.message : 'Sync stopped unexpectedly. It will try again.' };
      }
    }
    return { status: 'held' };
  };
}
