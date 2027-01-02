import { emptyWorkoutData, nextRevisionSnapshot, validateWorkoutData, workoutSnapshot, WorkoutError } from '@/core/workouts';
import type { WorkoutData } from '@/types/workout';
import { validatePendingWrite, validateSharedSnapshot, type PendingWrite, type SharedWorkoutSnapshot } from '@/core/workoutSync';
import { readStoredLibrary } from './storedLibraryReader';
export interface WorkoutRepository {
  load: () => Promise<WorkoutData>;
  save: (expectedRevision: number, next: unknown) => Promise<WorkoutData>;
  /** The stored record exactly as read, unvalidated, for a rescue file when load fails. */
  readStored?: () => Promise<unknown>;
}
export interface SyncedWorkoutRepository extends WorkoutRepository {
  loadSync: () => Promise<SharedWorkoutSnapshot>;
  saveSync: (expectedRevision: number, next: unknown, shared: SharedWorkoutSnapshot) => Promise<WorkoutData>;
  /** Records what the cloud confirmed without touching the library, only over the baseline revision last read. */
  saveShared: (expectedSharedRevision: number, shared: SharedWorkoutSnapshot) => Promise<void>;
  /** Remembers a cloud write before it is sent. Saving the baseline, by either call above, forgets it. */
  savePending: (pending: PendingWrite) => Promise<void>;
  loadPending: () => Promise<PendingWrite | null>;
}
/**
 * True when `stored` has exactly the plain-data structure of `known`: same array lengths, same own keys,
 * plain objects only and Object.is-equal values. Validation sees only that structure, so a record equal to a
 * validated document passes validation too, without repeating the deep check on every save.
 */
function sameData(known: unknown, stored: unknown): boolean {
  if (Object.is(known, stored)) return true;
  if (known === null || stored === null || typeof known !== 'object' || typeof stored !== 'object') return false;
  if (Array.isArray(known)) {
    if (!Array.isArray(stored) || known.length !== stored.length) return false;
    for (let index = 0; index < known.length; index += 1) if (!sameData(known[index], stored[index])) return false;
    return true;
  }
  if (Array.isArray(stored) || Object.getPrototypeOf(stored) !== Object.prototype) return false;
  const keys = Object.keys(known);
  if (keys.length !== Object.keys(stored).length) return false;
  return keys.every(key => Object.prototype.hasOwnProperty.call(stored, key) &&
    sameData((known as Record<string, unknown>)[key], (stored as Record<string, unknown>)[key]));
}
/** True when the engine refused a write for lack of room: on the write itself, or by aborting its transaction. */
function outOfSpace(error: unknown, transaction: IDBTransaction | null): boolean {
  try {
    return [error, transaction?.error].some(item => (item as { name?: unknown } | null | undefined)?.name === 'QuotaExceededError');
  } catch { return false; }
}
export function createWorkoutRepository(factory?: IDBFactory, databaseName = 'gymbro-workouts'): SyncedWorkoutRepository {
  // The last library this repository loaded or committed. It is a validated, deep-frozen snapshot.
  let known: WorkoutData | undefined;
  function operation(expectedRevision?: number, next?: unknown, shared?: SharedWorkoutSnapshot, readShared = false, expectedShared?: number,
    pending?: PendingWrite | 'read'): Promise<{ data: WorkoutData; shared: SharedWorkoutSnapshot; pending: PendingWrite | null }> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let database: IDBDatabase | undefined;
      let transaction: IDBTransaction | null = null;
      let result: WorkoutData = emptyWorkoutData();
      let confirmed: WorkoutData | undefined;
      let pendingResult: PendingWrite | null = null;
      let sharedResult: SharedWorkoutSnapshot = { revision: 0, data: emptyWorkoutData() };
      const fail = (error?: unknown) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        try { transaction?.abort(); } catch { /* It may already have completed. */ }
        database?.close();
        reject(error instanceof WorkoutError ? error : new WorkoutError('storage', outOfSpace(error, transaction)
          // The engine aborted the transaction, so nothing was written; reloading alone would only repeat the refusal.
          ? 'This device is out of storage space, so this change was not saved. Free up space on the device, then reload saved workouts and try again.'
          : 'The save or read could not be confirmed. Reload saved workouts before trying again.'));
      };
      const timer = setTimeout(() => fail(), 10_000);
      try {
        if (!factory) throw new WorkoutError('storage', 'Workout storage is unavailable on this device. Try reloading.');
        let candidate: WorkoutData | undefined;
        const sharedCandidate = shared === undefined ? undefined : validateSharedSnapshot(shared);
        if (expectedRevision !== undefined) {
          // A deep-frozen plain-data snapshot cannot change during asynchronous open/transaction events.
          const valid = workoutSnapshot(next);
          if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
              expectedRevision === Number.MAX_SAFE_INTEGER || valid.revision !== expectedRevision) {
            throw new WorkoutError('validation', 'The workout revision is invalid.');
          }
          // Check the incremented revision too: one more digit can cross the size cap.
          candidate = nextRevisionSnapshot(valid);
        }
        const request = factory.open(databaseName, 1);
        request.onblocked = () => fail();
        request.onerror = () => fail();
        request.onupgradeneeded = () => {
          database = request.result; transaction = request.transaction;
          if (settled) { transaction?.abort(); database.close(); return; }
          if (!database.objectStoreNames.contains('library')) database.createObjectStore('library');
        };
        request.onsuccess = () => {
          if (settled) { request.result.close(); return; }
          database = request.result;
          database.onversionchange = () => fail();
          try {
            // 'strict' waits until the record is on the disk itself. Engines otherwise confirm a save the system still
            // holds in memory, so a phone whose battery dies a moment later would lose a set shown as saved.
            transaction = candidate || expectedShared !== undefined || typeof pending === 'object'
              ? database.transaction('library', 'readwrite', { durability: 'strict' }) : database.transaction('library', 'readonly');
            transaction.onabort = () => fail();
            transaction.oncomplete = () => {
              if (settled) return;
              settled = true; clearTimeout(timer); database?.close();
              if (confirmed) known = confirmed;
              resolve({ data: result, shared: sharedResult, pending: pendingResult });
            };
            const store = transaction.objectStore('library');
            /** `settles` is true for the baseline, which records what a pending write was waiting for. */
            const put = (value: unknown, key: 'shared' | 'pending', settles: boolean) => {
              const write = store.put(value, key);
              write.onerror = event => { event.preventDefault(); fail(write.error); };
              if (settles) store.delete('pending');
            };
            if (pending === 'read') {
              const kept = store.get('pending');
              kept.onerror = () => fail();
              // An unreadable record only costs what it was kept for: recognizing this device's own write.
              kept.onsuccess = () => { try { if (kept.result !== undefined) pendingResult = validatePendingWrite(kept.result); } catch { /* As absent. */ } };
            } else if (pending) put(pending, 'pending', false);
            const read = store.get('current');
            read.onerror = () => fail();
            read.onsuccess = () => {
              if (settled) return;
              try {
                let current: WorkoutData;
                // A load keeps a frozen snapshot that later saves reuse. A save only checks the stored record:
                // usually it is still what this repository last confirmed, otherwise it is validated in full.
                try {
                  current = read.result === undefined ? emptyWorkoutData() : !candidate ? workoutSnapshot(read.result)
                    : known && sameData(known, read.result) ? known : validateWorkoutData(read.result);
                }
                catch { throw new WorkoutError('storage', 'Saved workout data could not be opened. Reload saved workouts; existing data has not been replaced.'); }
                if (candidate) {
                  if (current.revision !== expectedRevision) throw new WorkoutError('conflict',
                    'Saved workouts changed in another tab. Reload saved workouts before editing.');
                  result = candidate; confirmed = candidate;
                  // WebKit refuses for space on the request itself, before the transaction records any error, so the
                  // request's error is passed on: fail()'s own abort leaves the transaction's error empty. fail() aborts the
                  // transaction itself, so the error event's default abort is cancelled rather than run a second time.
                  const write = store.put(candidate, 'current');
                  write.onerror = event => { event.preventDefault(); fail(write.error); };
                  if (sharedCandidate) put(sharedCandidate, 'shared', true);
                } else { result = current; if (read.result !== undefined) confirmed = current; }
                if (readShared) {
                  const baseline = store.get('shared');
                  baseline.onerror = () => fail();
                  baseline.onsuccess = () => {
                    // Without a readable baseline the next merge only adds records, so syncing recovers by itself.
                    try { if (baseline.result !== undefined) sharedResult = validateSharedSnapshot(baseline.result); } catch { /* As absent. */ }
                    if (expectedShared === undefined) return;
                    if (sharedResult.revision !== expectedShared) { fail(new WorkoutError('conflict', 'Another tab synced first.')); return; }
                    put(sharedCandidate, 'shared', true);
                  };
                }
              } catch (error) { fail(error); }
            };
          } catch (error) { fail(error); }
        };
      } catch (error) { fail(error); }
    });
  }
  function requireRevision(revision: number) {
    if (!Number.isSafeInteger(revision) || revision < 0) throw new WorkoutError('validation', 'The workout revision is invalid.');
  }
  return {
    load: async () => (await operation()).data,
    save: async (revision, next) => { requireRevision(revision); return (await operation(revision, next)).data; },
    loadSync: async () => (await operation(undefined, undefined, undefined, true)).shared,
    saveSync: async (revision, next, shared) => { requireRevision(revision); return (await operation(revision, next, shared)).data; },
    saveShared: async (expected, shared) => { requireRevision(expected); await operation(undefined, undefined, shared, true, expected); },
    savePending: async pending => { await operation(undefined, undefined, undefined, false, undefined, validatePendingWrite(pending)); },
    loadPending: async () => (await operation(undefined, undefined, undefined, false, undefined, 'read')).pending,
    readStored: () => readStoredLibrary(factory, databaseName),
  };
}
