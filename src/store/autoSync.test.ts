import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { CloudError, type SharedWorkoutSnapshot, type WorkoutCloud } from '@/core/workoutSync';
import { createAutoSync, type AutoSync } from './autoSync';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

let shared: SharedWorkoutSnapshot; let sync: AutoSync | undefined; let mayApply: boolean; let visibility: DocumentVisibilityState;
let cloud: { read: ReturnType<typeof vi.fn<WorkoutCloud['read']>>; write: ReturnType<typeof vi.fn<WorkoutCloud['write']>> };
let store: ReturnType<typeof createWorkoutStore>; const onClosed = vi.fn();
beforeEach(() => {
  // fake-indexeddb runs on setImmediate, which stays real.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  shared = { revision: 0, data: emptyWorkoutData() }; mayApply = true; visibility = 'visible'; onClosed.mockClear();
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  cloud = { read: vi.fn<WorkoutCloud['read']>(async known => known === shared.revision ? null : shared),
    write: vi.fn<WorkoutCloud['write']>(async (revision, data) => { shared = { revision: revision + 1, data }; return revision + 1; }) };
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
});
afterEach(() => { sync?.dispose(); sync = undefined; vi.useRealTimers(); vi.restoreAllMocks(); });
/** Lets storage and promises finish without moving the clock. */
async function settle() { for (let i = 0; i < 60; i++) await new Promise(resolve => setImmediate(resolve)); }
async function pass(ms: number) { await vi.advanceTimersByTimeAsync(ms); await settle(); }
async function open() {
  sync = createAutoSync({ store, cloud, canApply: () => mayApply, onClosed });
  await store.getState().load(); await settle();
}
async function go(state: DocumentVisibilityState) { visibility = state; document.dispatchEvent(new Event('visibilitychange')); await settle(); }
const phase = () => sync!.getStatus().phase;

it('syncs when the library opens and a few seconds after a change', async () => {
  await open();
  expect(phase()).toBe('synced'); expect(cloud.write).not.toHaveBeenCalled();
  await store.getState().createRoutine({ name: 'Push', unit: 'kg', exercises: [{ name: 'Bench press' }] }); await settle();
  expect(cloud.write).not.toHaveBeenCalled();
  await pass(3_000);
  expect(shared.data.routines).toHaveLength(1);
  expect(sync!.getStatus()).toMatchObject({ phase: 'synced', syncedAt: Date.now() });
});
it('does not upload after every set, and sends the workout at once when it finishes', async () => {
  await open();
  await store.getState().startWorkout('Push', 'kg'); await settle(); await pass(3_000);
  await store.getState().addExercise('Bench press');
  const exercise = store.getState().data.active!.exercises[0].id;
  for (let set = 0; set < 5; set++) { await store.getState().addSet(exercise, 5, 100); await settle(); await pass(20_000); }
  expect(cloud.write).toHaveBeenCalledTimes(1);
  await store.getState().finishWorkout(); await settle(); await pass(3_000);
  expect(cloud.write).toHaveBeenCalledTimes(2);
  expect(shared.data.history[0].exercises[0].sets).toHaveLength(5);
});
it('sends a workout in progress within five minutes, and at once when the app goes to the background', async () => {
  await open();
  await store.getState().startWorkout('Push', 'kg'); await settle(); await pass(3_000);
  await store.getState().addExercise('Bench press'); await settle(); await pass(5 * 60_000);
  expect(shared.data.active!.exercises).toHaveLength(1);
  await store.getState().addExercise('Row'); await settle();
  await go('hidden');
  expect(shared.data.active!.exercises).toHaveLength(2);
  cloud.read.mockClear(); await go('hidden');
  expect(cloud.read).not.toHaveBeenCalled();
});
it('checks for the other device while the app is open, on return and when back online', async () => {
  await open(); cloud.read.mockClear();
  await pass(2 * 60_000); expect(cloud.read).toHaveBeenCalledTimes(1);
  await go('hidden'); await pass(10 * 60_000); expect(cloud.read).toHaveBeenCalledTimes(1);
  await go('visible'); expect(cloud.read).toHaveBeenCalledTimes(2);
  await go('visible'); expect(cloud.read).toHaveBeenCalledTimes(2);
  window.dispatchEvent(new Event('online')); await settle(); expect(cloud.read).toHaveBeenCalledTimes(3);
});
it('waits quietly offline, tries less and less often, and catches up on its own', async () => {
  cloud.read.mockRejectedValue(new CloudError('offline', 'Saved here.'));
  await open();
  expect(sync!.getStatus()).toEqual({ phase: 'waiting', message: 'Saved here.', syncedAt: null });
  for (const wait of [30_000, 2 * 60_000, 5 * 60_000, 5 * 60_000]) {
    const calls = cloud.read.mock.calls.length;
    await pass(wait - 1); expect(cloud.read).toHaveBeenCalledTimes(calls);
    await pass(1); expect(cloud.read).toHaveBeenCalledTimes(calls + 1);
  }
  cloud.read.mockImplementation(async () => shared);
  window.dispatchEvent(new Event('online')); await settle();
  expect(phase()).toBe('synced');
});
it('holds the other device\'s changes until the form is closed', async () => {
  await open(); mayApply = false;
  shared = { revision: 4, data: { ...emptyWorkoutData(), routines: [{ id: 'r', name: 'Pull', unit: 'kg', exercises: [{ id: 'e', name: 'Row' }] }] } };
  await sync!.syncNow(); expect(phase()).toBe('waiting');
  const reads = cloud.read.mock.calls.length;
  await pass(60_000); expect(cloud.read).toHaveBeenCalledTimes(reads); expect(store.getState().data.routines).toBeUndefined();
  mayApply = true; await pass(5_000);
  expect(phase()).toBe('synced'); expect(store.getState().data.routines).toHaveLength(1);
});
it('stops asking once the sign-in has ended', async () => {
  await open(); cloud.read.mockRejectedValue(new CloudError('signed-out', 'Sign in again to sync.'));
  await sync!.syncNow(); expect(sync!.getStatus()).toMatchObject({ phase: 'signed-out', message: 'Sign in again to sync.' });
  const reads = cloud.read.mock.calls.length;
  await store.getState().startWorkout('Push', 'kg'); await settle(); await pass(20 * 60_000);
  window.dispatchEvent(new Event('online')); await go('visible');
  expect(cloud.read).toHaveBeenCalledTimes(reads);
});
it('shows a problem that needs the person and names a workout closed by a newer one', async () => {
  cloud.write.mockRejectedValueOnce(new CloudError('full', 'Delete old workouts.'));
  await open(); await store.getState().startWorkout('Today', 'kg'); await store.getState().addExercise('Row'); await settle(); await pass(3_000);
  expect(sync!.getStatus()).toMatchObject({ phase: 'problem', message: 'Delete old workouts.' });
  const old = { id: 'old', name: 'Forgotten', unit: 'kg' as const, startedAt: 5, finishedAt: null, exercises: [{ id: 'e', name: 'Row', sets: [{ id: 's', reps: 5, weight: 40 }] }] };
  shared = { revision: 1, data: { ...emptyWorkoutData(), active: old } };
  await sync!.syncNow();
  expect(onClosed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'Forgotten' }));
});
it('does nothing more after it is disposed', async () => {
  await open(); const reads = cloud.read.mock.calls.length, listener = vi.fn(); sync!.subscribe(listener);
  sync!.dispose();
  await store.getState().startWorkout('Push', 'kg'); await settle(); await pass(10 * 60_000);
  window.dispatchEvent(new Event('online')); await go('hidden'); await sync!.syncNow();
  expect(cloud.read).toHaveBeenCalledTimes(reads); expect(listener).not.toHaveBeenCalled();
});
