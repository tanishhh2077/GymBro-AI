/**
 * Browser engines may delete a whole origin's stored data, including the
 * workout library, when the device runs low on space. "Persistent" storage is
 * excluded from that automatic eviction. The device decides whether to grant
 * it, and a grant does not stop the user or the system from clearing app data.
 */
export type StorageProtection = 'persisted' | 'not-persisted' | 'unavailable';

export async function requestStorageProtection(storage: StorageManager | undefined): Promise<StorageProtection> {
  if (!storage || typeof storage.persist !== 'function') return 'unavailable';
  try {
    if (typeof storage.persisted === 'function' && await storage.persisted()) return 'persisted';
    return await storage.persist() ? 'persisted' : 'not-persisted';
  } catch {
    return 'unavailable';
  }
}

let pending: Promise<StorageProtection> | undefined;
/** Asks once per app run; later callers share the same answer. */
export function storageProtection(): Promise<StorageProtection> {
  pending ??= requestStorageProtection(globalThis.navigator?.storage);
  return pending;
}

export function storageProtectionMessage(answer: StorageProtection): string {
  return answer === 'persisted'
    ? 'The app asked this device to keep its saved data when storage runs low, and the device agreed. Deleting the app or clearing its data still removes workouts, so keep a backup file.'
    : 'This device did not confirm that it will keep the app’s saved data when storage runs low. Keep a recent backup file somewhere else.';
}
