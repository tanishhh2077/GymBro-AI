import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository, type WorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

function storeWith(repository: WorkoutRepository) {
  let counter = 0;
  return createWorkoutStore(repository, { id: () => `id-${++counter}`, now: () => 1000 });
}
function putRaw(factory: IDBFactory, value: unknown) {
  return new Promise<void>(resolve => {
    const open = factory.open('gymbro-workouts', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('library');
    open.onsuccess = () => {
      const tx = open.result.transaction('library', 'readwrite');
      tx.objectStore('library').put(value, 'current');
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  });
}

describe('unreadable library rescue', () => {
  it('marks a failed load and hands back the stored record unchanged', async () => {
    const factory = new IDBFactory();
    const broken = { ...emptyWorkoutData(), history: [{ id: 'w1', name: 'Not a valid workout' }] };
    await putRaw(factory, broken);
    const store = storeWith(createWorkoutRepository(factory));
    expect((await store.getState().load()).ok).toBe(false);
    expect(store.getState()).toMatchObject({ loadFailed: true, needsReload: true });
    await expect(store.getState().readStoredRecord()).resolves.toEqual(broken);
  });

  it('clears the mark after a later load succeeds', async () => {
    const factory = new IDBFactory();
    await putRaw(factory, { broken: true });
    const store = storeWith(createWorkoutRepository(factory));
    await store.getState().load();
    await putRaw(factory, emptyWorkoutData());
    expect(await store.getState().load()).toEqual({ ok: true });
    expect(store.getState().loadFailed).toBe(false);
  });

  it('does not mark an uncertain save as a failed load', async () => {
    const factory = new IDBFactory();
    const repository = createWorkoutRepository(factory);
    const store = storeWith({ ...repository, save: async () => { throw new Error('lost'); } });
    await store.getState().load();
    await store.getState().startWorkout('Push', 'kg');
    expect(store.getState()).toMatchObject({ needsReload: true, loadFailed: false });
  });

  it('refuses a rescue read when the repository cannot read raw records', async () => {
    const store = storeWith({ load: async () => emptyWorkoutData(), save: async () => emptyWorkoutData() });
    await expect(store.getState().readStoredRecord()).rejects.toThrow(/cannot be read directly/);
  });
});
