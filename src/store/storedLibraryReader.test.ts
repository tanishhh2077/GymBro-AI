import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { readStoredLibrary } from './storedLibraryReader';
import { createWorkoutRepository } from './workoutRepository';

function put(factory: IDBFactory, name: string, value: unknown) {
  return new Promise<void>((resolve, reject) => {
    const open = factory.open(name, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('library');
    open.onsuccess = () => {
      const tx = open.result.transaction('library', 'readwrite');
      tx.objectStore('library').put(value, 'current');
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  });
}

describe('readStoredLibrary', () => {
  it('returns a stored record that validation rejects, unchanged', async () => {
    const factory = new IDBFactory();
    const broken = { schema: 99, revision: 'x', history: [{ id: 1 }] };
    await put(factory, 'gymbro-workouts', broken);
    await expect(createWorkoutRepository(factory).load()).rejects.toThrow();
    await expect(readStoredLibrary(factory, 'gymbro-workouts')).resolves.toEqual(broken);
    // Reading again proves the rescue read changed nothing.
    await expect(readStoredLibrary(factory, 'gymbro-workouts')).resolves.toEqual(broken);
  });

  it('reports no record, and creates no database, when nothing was ever saved', async () => {
    const factory = new IDBFactory();
    await expect(readStoredLibrary(factory, 'gymbro-workouts')).resolves.toBeUndefined();
    expect((await factory.databases()).map(db => db.name)).not.toContain('gymbro-workouts');
  });

  it('reads the named account library, not the guest one', async () => {
    const factory = new IDBFactory();
    await put(factory, 'gymbro-workouts', { guest: true });
    await put(factory, 'gymbro-account:x:1', { account: true });
    await expect(readStoredLibrary(factory, 'gymbro-account:x:1')).resolves.toEqual({ account: true });
  });

  it('fails with a storage error when storage is unavailable', async () => {
    await expect(readStoredLibrary(undefined, 'gymbro-workouts')).rejects.toThrow(/unavailable/);
  });
});

describe('readStoredLibrary alongside the repository', () => {
  it('leaves a first-ever launch able to create and save the library', async () => {
    const factory = new IDBFactory();
    await expect(readStoredLibrary(factory, 'gymbro-workouts')).resolves.toBeUndefined();
    const repository = createWorkoutRepository(factory);
    const empty = await repository.load();
    const saved = await repository.save(0, { ...empty, history: [] });
    expect(saved.revision).toBe(1);
    await expect(readStoredLibrary(factory, 'gymbro-workouts')).resolves.toMatchObject({ revision: 1 });
  });

  it('does not disturb a repository opening at the same moment', async () => {
    const factory = new IDBFactory();
    const repository = createWorkoutRepository(factory);
    await Promise.all([readStoredLibrary(factory, 'gymbro-workouts'), repository.load()]);
    expect((await repository.save(0, await repository.load())).revision).toBe(1);
    await expect(readStoredLibrary(factory, 'gymbro-workouts')).resolves.toMatchObject({ revision: 1 });
  });

  it('still reads the record when a later app version left a newer database the repository cannot open', async () => {
    const factory = new IDBFactory();
    await new Promise<void>(resolve => {
      const open = factory.open('gymbro-workouts', 3);
      open.onupgradeneeded = () => open.result.createObjectStore('library');
      open.onsuccess = () => {
        const tx = open.result.transaction('library', 'readwrite');
        tx.objectStore('library').put({ future: true }, 'current');
        tx.oncomplete = () => { open.result.close(); resolve(); };
      };
    });
    await expect(createWorkoutRepository(factory).load()).rejects.toThrow();
    await expect(readStoredLibrary(factory, 'gymbro-workouts')).resolves.toEqual({ future: true });
  });
});
