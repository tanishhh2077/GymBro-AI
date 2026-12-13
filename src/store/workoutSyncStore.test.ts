import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { syncSnapshot, type SharedWorkoutSnapshot, type WorkoutCloud } from '@/core/workoutSync';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

afterEach(() => vi.restoreAllMocks());
async function setup() {
  const repository = createWorkoutRepository(new IDBFactory());
  const store = createWorkoutStore(repository); await store.getState().load();
  let shared: SharedWorkoutSnapshot = { revision: 0, data: emptyWorkoutData() };
  const cloud: WorkoutCloud = { read: async () => shared, write: vi.fn(async (revision, data) => {
    if (revision !== shared.revision) throw new Error('stale');
    shared = { revision: revision + 1, data: syncSnapshot(data) }; return shared;
  }) };
  return { repository, store, cloud };
}
it('previews without uploading and confirms both remote and local snapshots', async () => {
  const { store, repository, cloud } = await setup(); await store.getState().startWorkout('Account workout', 'kg');
  const preview = await store.getState().previewSync(cloud);
  expect(cloud.write).not.toHaveBeenCalled();
  expect((await store.getState().confirmSync(preview, {}, cloud)).ok).toBe(true);
  expect((await repository.loadSync()).data.active?.name).toBe('Account workout');
  expect((await cloud.read()).data.active?.name).toBe('Account workout');
});
it('rejects stale local previews before uploading', async () => {
  const { store, cloud } = await setup(); const preview = await store.getState().previewSync(cloud);
  await store.getState().startWorkout('New workout', 'kg');
  expect((await store.getState().confirmSync(preview, {}, cloud)).ok).toBe(false);
  expect(cloud.write).not.toHaveBeenCalled();
});
it('retains local records after an offline error and allows further workout saves', async () => {
  const { store, cloud } = await setup(); await store.getState().startWorkout('Offline', 'kg');
  const preview = await store.getState().previewSync(cloud);
  cloud.write = async () => { throw new Error('offline'); };
  expect((await store.getState().confirmSync(preview, {}, cloud)).ok).toBe(false);
  expect(store.getState().needsReload).toBe(false);
  expect((await store.getState().addExercise('Bench press')).ok).toBe(true);
});
it('blocks overlapping local operations during confirmation and releases the busy flag', async () => {
  const { store, cloud } = await setup(); const preview = await store.getState().previewSync(cloud);
  let release!: () => void;
  cloud.write = async () => { await new Promise<void>(resolve => { release = resolve; }); return { revision: 1, data: emptyWorkoutData() }; };
  const job = store.getState().confirmSync(preview, {}, cloud);
  expect((await store.getState().startWorkout('Overlapping', 'kg')).ok).toBe(false);
  release(); expect((await job).ok).toBe(true); expect(store.getState().busy).toBe(false);
});
it('retries safely after a remote save succeeds but the local transaction fails', async () => {
  const { store, repository, cloud } = await setup(); await store.getState().startWorkout('Preserved', 'kg');
  const preview = await store.getState().previewSync(cloud);
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new DOMException('quota'); });
  expect((await store.getState().confirmSync(preview, {}, cloud)).ok).toBe(false);
  expect(store.getState().needsReload).toBe(true);
  expect((await repository.loadSync()).revision).toBe(0);
  await store.getState().load();
  expect((await store.getState().confirmSync(await store.getState().previewSync(cloud), {}, cloud)).ok).toBe(true);
  expect((await repository.load()).active?.name).toBe('Preserved');
});
it('adds instead of deleting when the cloud library was reset below the saved baseline', async () => {
  const { store, repository } = await setup();
  let shared: SharedWorkoutSnapshot = { revision: 0, data: emptyWorkoutData() };
  const cloud: WorkoutCloud = { read: async () => shared, write: async (revision, data) => {
    if (revision !== shared.revision) throw new Error('stale');
    shared = { revision: revision + 1, data: syncSnapshot(data) }; return shared;
  } };
  const sync = async () => store.getState().confirmSync(await store.getState().previewSync(cloud), {}, cloud);
  await store.getState().startWorkout('Kept workout', 'kg');
  expect((await sync()).ok).toBe(true);
  await store.getState().addExercise('Bench press');
  expect((await sync()).ok).toBe(true);
  expect((await repository.loadSync()).revision).toBe(2);
  // The account's cloud row was removed, then another device uploaded its own library at revision 1.
  // The saved baseline no longer describes a common ancestor, so absent records are not deletions.
  shared = { revision: 1, data: { ...emptyWorkoutData(), routines: [{ id: 'r', name: 'Cloud routine', unit: 'kg', exercises: [{ id: 'e', name: 'Row' }] }] } };
  expect((await sync()).ok).toBe(true);
  expect(store.getState().data.active?.exercises.map(exercise => exercise.name)).toEqual(['Bench press']);
  expect(store.getState().data.routines?.map(routine => routine.name)).toEqual(['Cloud routine']);
  expect(shared.revision).toBe(2);
  expect(shared.data.active?.name).toBe('Kept workout');
  expect((await repository.loadSync()).revision).toBe(2);
  // An empty cloud at revision 0 is the same reset and must not delete either.
  shared = { revision: 0, data: emptyWorkoutData() };
  expect((await sync()).ok).toBe(true);
  expect(store.getState().data.active?.name).toBe('Kept workout');
  expect(shared.data.routines?.map(routine => routine.name)).toEqual(['Cloud routine']);
});
it('still propagates a deletion made on another device at a newer cloud revision', async () => {
  const { store, cloud } = await setup();
  const sync = async () => store.getState().confirmSync(await store.getState().previewSync(cloud), {}, cloud);
  await store.getState().startWorkout('Removed elsewhere', 'kg');
  expect((await sync()).ok).toBe(true);
  // Another device discards the shared workout and syncs, which advances the cloud revision.
  await cloud.write(1, emptyWorkoutData());
  expect((await sync()).ok).toBe(true);
  expect(store.getState().data.active).toBeNull();
});
function replaceableCloud() {
  const cloudRow = { shared: { revision: 0, data: emptyWorkoutData() } as SharedWorkoutSnapshot };
  const cloud: WorkoutCloud = { read: async () => cloudRow.shared, write: async (revision, data) => {
    if (revision !== cloudRow.shared.revision) throw new Error('stale');
    cloudRow.shared = { revision: revision + 1, data: syncSnapshot(data) }; return cloudRow.shared;
  } };
  return { cloudRow, cloud };
}
async function finishWorkoutNamed(store: Awaited<ReturnType<typeof setup>>['store'], name: string) {
  await store.getState().startWorkout(name, 'kg');
  await store.getState().addExercise('Squat');
  await store.getState().addSet(store.getState().data.active!.exercises[0].id, 5, 100);
  expect((await store.getState().finishWorkout()).ok).toBe(true);
}
it('adds instead of deleting when the cloud was replaced at the saved baseline revision', async () => {
  const { store } = await setup();
  const { cloudRow, cloud } = replaceableCloud();
  const sync = async () => store.getState().confirmSync(await store.getState().previewSync(cloud), {}, cloud);
  await finishWorkoutNamed(store, 'Kept workout');
  expect((await sync()).ok).toBe(true);
  // The cloud row was removed, then a phone that never synced uploaded its own library. The server stored
  // it at revision 1, the same revision as this phone's baseline, with other contents.
  cloudRow.shared = { revision: 1, data: { ...emptyWorkoutData(), routines: [{ id: 'r', name: 'Cloud routine', unit: 'kg', exercises: [{ id: 'e', name: 'Row' }] }] } };
  expect((await sync()).ok).toBe(true);
  expect(store.getState().data.history.map(workout => workout.name)).toEqual(['Kept workout']);
  expect(cloudRow.shared.data.history.map(workout => workout.name)).toEqual(['Kept workout']);
  expect(store.getState().data.routines?.map(routine => routine.name)).toEqual(['Cloud routine']);
});
it("still sends this phone's deletion when the cloud is unchanged at the saved baseline revision", async () => {
  const { store } = await setup();
  const { cloudRow, cloud } = replaceableCloud();
  const sync = async () => store.getState().confirmSync(await store.getState().previewSync(cloud), {}, cloud);
  await finishWorkoutNamed(store, 'Deleted workout');
  expect((await sync()).ok).toBe(true);
  expect((await store.getState().deleteWorkout(store.getState().data.history[0].id)).ok).toBe(true);
  expect((await sync()).ok).toBe(true);
  expect(cloudRow.shared.data.history).toEqual([]);
  expect(store.getState().data.history).toEqual([]);
});
