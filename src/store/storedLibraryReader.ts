import { WorkoutError } from '@/core/workouts';

/**
 * Reads the stored library record without validating it, for the rescue file
 * offered when the library cannot be opened. Read-only: it never creates the
 * database or object store and never writes, so the stored record is untouched.
 */
export function readStoredLibrary(factory: IDBFactory | undefined, databaseName: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let database: IDBDatabase | undefined;
    const finish = (error: WorkoutError | null, value?: unknown) => {
      if (settled) return;
      settled = true; clearTimeout(timer); database?.close();
      if (error) reject(error); else resolve(value);
    };
    const failed = () => finish(new WorkoutError('storage', 'The saved data could not be read. It has not been changed.'));
    const timer = setTimeout(failed, 10_000);
    if (!factory) { finish(new WorkoutError('storage', 'Workout storage is unavailable on this device.')); return; }
    try {
      const request = factory.open(databaseName);
      // A brand-new database means nothing was ever saved; abort so none is created.
      request.onupgradeneeded = () => { request.transaction?.abort(); };
      request.onerror = () => {
        if (request.error?.name === 'AbortError') finish(null, undefined); else failed();
      };
      request.onblocked = failed;
      request.onsuccess = () => {
        database = request.result;
        if (settled) { database.close(); return; }
        if (!database.objectStoreNames.contains('library')) { finish(null, undefined); return; }
        try {
          const read = database.transaction('library', 'readonly').objectStore('library').get('current');
          read.onsuccess = () => finish(null, read.result);
          read.onerror = failed;
        } catch { failed(); }
      };
    } catch { failed(); }
  });
}
