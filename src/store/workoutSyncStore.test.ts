import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { CloudError, sameSyncData, type SharedWorkoutSnapshot, type WorkoutCloud } from '@/core/workoutSync';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

afterEach(() => vi.restoreAllMocks());
/** One account's cloud row, with the server's revision check. */
function fakeCloud() {
  const row: { shared: SharedWorkoutSnapshot } = { shared: { revision: 0, data: emptyWorkoutData() } };
  const cloud = {
    read: vi.fn<WorkoutCloud['read']>(async known => known === row.shared.revision ? null : row.shared),
    write: vi.fn<WorkoutCloud['write']>(async (revision, data) => {
      if (revision !== row.shared.revision) throw new CloudError('stale', 'Another device saved first.');
      row.shared = { revision: revision + 1, data }; return revision + 1;
    }),
  };
  return { row, cloud };
}
let row: ReturnType<typeof fakeCloud>['row']; let cloud: ReturnType<typeof fakeCloud>['cloud']; let clock: number;
beforeEach(() => { ({ row, cloud } = fakeCloud()); clock = 1000; });
let ids = 0;
async function device(factory = new IDBFactory()) {
  const repository = createWorkoutRepository(factory);
  const store = createWorkoutStore(repository, { id: () => `id${++ids}`, now: () => ++clock });
  await store.getState().load();
  const state = () => store.getState();
  const free = { now: true };
  return { repository, state, free, factory, sync: () => state().sync(cloud, () => free.now),
    async log(name: string) {
      await state().startWorkout(name, 'kg'); await state().addExercise('Squat');
      await state().addSet(state().data.active!.exercises[0].id, 5, 100);
    },
    async finish(name: string) { await this.log(name); expect((await state().finishWorkout()).ok).toBe(true); } };
}
const names = (data: SharedWorkoutSnapshot['data']) => data.history.map(workout => workout.name);
const synced = { status: 'synced', closed: null };

it('brings two devices together without asking, then costs one small read', async () => {
  const phone = await device(), laptop = await device();
  await phone.finish('Phone'); await laptop.finish('Laptop');
  expect(await phone.sync()).toEqual(synced);
  expect(await laptop.sync()).toEqual(synced);
  expect(await phone.sync()).toEqual(synced);
  expect(names(phone.state().data)).toEqual(['Laptop', 'Phone']);
  expect(sameSyncData(phone.state().data, laptop.state().data)).toBe(true);
  cloud.read.mockClear(); cloud.write.mockClear();
  const revision = phone.state().data.revision;
  expect(await phone.sync()).toEqual(synced);
  expect(cloud.read.mock.calls).toEqual([[row.shared.revision]]);
  expect(cloud.write).not.toHaveBeenCalled();
  expect(phone.state().data.revision).toBe(revision);
});
it('never sends the body log or personal details, and keeps them here', async () => {
  const phone = await device();
  await phone.finish('Phone');
  await phone.state().addBodyEntry({ date: 5, weight: 80, unit: 'kg' });
  await phone.state().savePersonalDetails({ name: 'Sam', injuries: ['knee'] });
  await phone.sync();
  expect(JSON.stringify(cloud.write.mock.calls)).not.toMatch(/bodyLog|about|Sam|knee/);
  expect(JSON.stringify(await phone.repository.loadSync())).not.toMatch(/bodyLog|about|Sam|knee/);
  await (await device()).finish('Other');
  row.shared = { revision: 2, data: { ...row.shared.data, history: [] } };
  await phone.sync();
  expect(phone.state().data).toMatchObject({ history: [], bodyLog: [{ weight: 80 }], about: { name: 'Sam' } });
  // A change to device-only details has nothing to send.
  cloud.write.mockClear();
  await phone.state().savePersonalDetails({ name: 'Alex' }); await phone.sync();
  expect(cloud.write).not.toHaveBeenCalled();
});
it('keeps a set logged while the network is busy, and sends it too', async () => {
  const phone = await device(), laptop = await device();
  await laptop.finish('Laptop'); await laptop.sync();
  await phone.log('Phone');
  const write = cloud.write.getMockImplementation()!;
  cloud.write.mockImplementationOnce(async (revision, data) => {
    const result = await write(revision, data);
    expect((await phone.state().addSet(phone.state().data.active!.exercises[0].id, 3, 120)).ok).toBe(true);
    return result;
  });
  expect(await phone.sync()).toEqual(synced);
  expect(phone.state().data.active!.exercises[0].sets.map(set => set.weight)).toEqual([100, 120]);
  expect(names(phone.state().data)).toEqual(['Laptop']);
  expect(row.shared.data.active!.exercises[0].sets).toHaveLength(2);
  expect(phone.state()).toMatchObject({ busy: false, error: null, needsReload: false });
});
it('waits while the library may not change under an open form, and still sends local-only changes', async () => {
  const phone = await device(), laptop = await device();
  await phone.finish('Phone'); phone.free.now = false;
  expect(await phone.sync()).toEqual(synced);
  expect(names(row.shared.data)).toEqual(['Phone']);
  await laptop.finish('Laptop'); await laptop.sync();
  const before = phone.state().data;
  expect(await phone.sync()).toEqual({ status: 'held' });
  expect(phone.state().data).toBe(before);
  phone.free.now = true;
  expect(await phone.sync()).toEqual(synced);
  expect(names(phone.state().data)).toEqual(['Laptop', 'Phone']);
});
it('does not bring back a set removed while the local save had to wait', async () => {
  const phone = await device(), laptop = await device();
  await laptop.finish('Laptop'); await laptop.sync();
  await phone.log('Phone');
  const write = cloud.write.getMockImplementation()!;
  cloud.write.mockImplementationOnce(async (revision, data) => { phone.free.now = false; return write(revision, data); });
  expect(await phone.sync()).toEqual({ status: 'held' });
  expect(row.shared.data.active!.exercises[0].sets).toHaveLength(1);
  const exercise = phone.state().data.active!.exercises[0];
  await phone.state().removeSet(exercise.id, exercise.sets[0].id);
  phone.free.now = true;
  expect(await phone.sync()).toEqual(synced);
  expect(phone.state().data.active!.exercises[0].sets).toEqual([]);
  expect(row.shared.data.active!.exercises[0].sets).toEqual([]);
  expect(names(phone.state().data)).toEqual(['Laptop']);
});
it('tries again from the newer copy when another device saves first', async () => {
  const phone = await device(), laptop = await device();
  await phone.finish('Phone'); await laptop.finish('Laptop');
  const read = cloud.read.getMockImplementation()!;
  cloud.read.mockImplementationOnce(async known => { const early = await read(known); await laptop.sync(); return early; });
  expect(await phone.sync()).toEqual(synced);
  expect(names(row.shared.data)).toEqual(['Laptop', 'Phone']);
});
it.each(['offline', 'signed-out', 'busy', 'full'] as const)('reports %s without a message over the workout or blocking a save', async problem => {
  const phone = await device(); await phone.finish('Phone');
  cloud.write.mockRejectedValueOnce(new CloudError(problem, 'Not now.'));
  expect(await phone.sync()).toEqual({ status: 'failed', problem, message: 'Not now.' });
  expect(phone.state()).toMatchObject({ busy: false, error: null, needsReload: false });
  await phone.finish('Second');
  expect(await phone.sync()).toEqual(synced);
  expect(names(row.shared.data)).toEqual(['Second', 'Phone']);
});
it('recovers when the cloud saved but this device could not', async () => {
  const phone = await device(), laptop = await device();
  await laptop.finish('Laptop'); await laptop.sync(); await phone.finish('Phone');
  const put = IDBObjectStore.prototype.put;
  let failing = true;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
    if (failing) throw new DOMException('quota', 'QuotaExceededError');
    return put.call(this, value, key);
  });
  expect(await phone.sync()).toMatchObject({ status: 'failed', problem: 'other' });
  expect(phone.state()).toMatchObject({ busy: false, error: null, needsReload: false });
  failing = false;
  expect(await phone.sync()).toEqual(synced);
  expect(names(phone.state().data)).toEqual(['Phone', 'Laptop']);
});
it('shows what another tab saved instead of refusing to sync', async () => {
  const first = await device(), second = await device(first.factory);
  await first.finish('First tab');
  expect(await second.sync()).toEqual(synced);
  expect(names(second.state().data)).toEqual(['First tab']);
  expect((await second.state().startWorkout('Second tab', 'kg')).ok).toBe(true);
});
it('names a workout that a newer one from another device closed, on both devices', async () => {
  const phone = await device(), laptop = await device();
  await phone.log('Forgotten'); await phone.sync();
  await laptop.log('Today');
  expect(await laptop.sync()).toMatchObject({ status: 'synced', closed: { name: 'Forgotten' } });
  expect(await phone.sync()).toMatchObject({ status: 'synced', closed: { name: 'Forgotten' } });
  for (const side of [phone, laptop]) {
    expect(side.state().data.active?.name).toBe('Today');
    expect(names(side.state().data)).toEqual(['Forgotten']);
  }
});
it('carries a deletion made on either device', async () => {
  const phone = await device(), laptop = await device();
  await phone.finish('One'); await phone.finish('Two'); await phone.sync(); await laptop.sync();
  const named = (name: string) => phone.state().data.history.find(workout => workout.name === name)!.id;
  await laptop.state().deleteWorkout(named('One')); await laptop.sync();
  await phone.state().deleteWorkout(named('Two')); await phone.sync(); await laptop.sync();
  expect(names(row.shared.data)).toEqual([]); expect(names(phone.state().data)).toEqual([]); expect(names(laptop.state().data)).toEqual([]);
});
it.each([['below', 0], ['at', 1]] as const)('adds instead of deleting when the cloud was replaced %s the saved revision', async (_where, revision) => {
  const phone = await device(); await phone.finish('Kept workout'); await phone.sync();
  // The cloud row was removed and another device stored its own library, so the baseline is no common ancestor.
  row.shared = { revision, data: revision ? { ...emptyWorkoutData(),
    routines: [{ id: 'r', name: 'Cloud routine', unit: 'kg', exercises: [{ id: 'e', name: 'Row' }] }] } : emptyWorkoutData() };
  const reopened = await device(phone.factory);
  expect(await reopened.sync()).toEqual(synced);
  expect(names(reopened.state().data)).toEqual(['Kept workout']); expect(names(row.shared.data)).toEqual(['Kept workout']);
  if (revision) expect(reopened.state().data.routines?.map(routine => routine.name)).toEqual(['Cloud routine']);
});
it.each(['the app stays open', 'the app is closed in between'])('does not bring back a workout discarded after a write whose answer was lost, when %s', async how => {
  let phone = await device(); await phone.log('Mistake');
  const write = cloud.write.getMockImplementation()!;
  cloud.write.mockImplementationOnce(async (revision, data) => { await write(revision, data); throw new CloudError('offline', 'No answer'); });
  expect(await phone.sync()).toMatchObject({ status: 'failed', problem: 'offline' });
  expect(row.shared.data.active?.name).toBe('Mistake');
  if (how !== 'the app stays open') phone = await device(phone.factory);
  await phone.state().discardWorkout();
  expect(await phone.sync()).toEqual(synced);
  expect(phone.state().data.active).toBeNull(); expect(row.shared.data.active).toBeNull();
});
it('keeps the other device\'s records when a lost write never landed', async () => {
  const phone = await device(), laptop = await device(); await phone.finish('Phone');
  cloud.write.mockRejectedValueOnce(new CloudError('offline', 'No signal')); await phone.sync();
  await laptop.finish('Laptop'); await laptop.sync();
  expect(await phone.sync()).toEqual(synced);
  expect(names(phone.state().data).sort()).toEqual(['Laptop', 'Phone']);
  expect(await phone.repository.loadPending()).toBeNull();
});
it('keeps both sets when one device timed an exercise and the other logged reps on it', async () => {
  const phone = await device(), laptop = await device();
  await phone.state().startWorkout('Core', 'kg'); await phone.state().addExercise('Plank'); await phone.sync(); await laptop.sync();
  const exercise = phone.state().data.active!.exercises[0].id;
  expect((await laptop.state().setExerciseTimed(exercise, true)).ok).toBe(true);
  expect((await laptop.state().addSet(exercise, 60, 0)).ok).toBe(true); await phone.state().addSet(exercise, 10, 0);
  for (const one of [phone, laptop, phone, laptop]) expect((await one.sync()).status).toBe('synced');
  const sets = phone.state().data.active!.exercises.map(item => ({ name: item.name, timed: item.timed, sets: item.sets.map(set => set.seconds ?? set.reps) }));
  expect(sets.sort((a, b) => a.sets[0]! - b.sets[0]!)).toEqual([{ name: 'Plank', timed: undefined, sets: [10] }, { name: 'Plank', timed: true, sets: [60] }]);
  expect(sameSyncData(phone.state().data, laptop.state().data)).toBe(true);
  expect((await phone.state().addSet(exercise, 12, 0)).ok).toBe(true); await phone.sync();
  expect(phone.state().data.active!.exercises).toHaveLength(2);
});
