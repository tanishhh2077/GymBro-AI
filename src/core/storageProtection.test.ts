import { describe, expect, it, vi } from 'vitest';
import { requestStorageProtection, storageProtectionMessage } from './storageProtection';

describe('requestStorageProtection', () => {
  it('reports unavailable when the storage manager is missing', async () => {
    await expect(requestStorageProtection(undefined)).resolves.toBe('unavailable');
    await expect(requestStorageProtection({} as StorageManager)).resolves.toBe('unavailable');
  });

  it('does not ask again when storage is already persistent', async () => {
    const persist = vi.fn(async () => true);
    const storage = { persisted: async () => true, persist } as unknown as StorageManager;
    await expect(requestStorageProtection(storage)).resolves.toBe('persisted');
    expect(persist).not.toHaveBeenCalled();
  });

  it('asks once and reports the answer', async () => {
    const granted = { persisted: async () => false, persist: vi.fn(async () => true) } as unknown as StorageManager;
    await expect(requestStorageProtection(granted)).resolves.toBe('persisted');
    expect(granted.persist).toHaveBeenCalledTimes(1);
    const refused = { persisted: async () => false, persist: async () => false } as unknown as StorageManager;
    await expect(requestStorageProtection(refused)).resolves.toBe('not-persisted');
  });

  it('reports unavailable instead of failing when the request throws', async () => {
    const broken = { persisted: async () => { throw new Error('denied'); }, persist: async () => true } as unknown as StorageManager;
    await expect(requestStorageProtection(broken)).resolves.toBe('unavailable');
    const brokenPersist = { persist: async () => { throw new Error('denied'); } } as unknown as StorageManager;
    await expect(requestStorageProtection(brokenPersist)).resolves.toBe('unavailable');
  });

  it('describes each answer without promising more than the device granted', () => {
    expect(storageProtectionMessage('persisted')).toMatch(/asked this device to keep/i);
    expect(storageProtectionMessage('persisted')).toMatch(/backup/i);
    for (const answer of ['not-persisted', 'unavailable'] as const) {
      expect(storageProtectionMessage(answer)).toMatch(/did not confirm/i);
      expect(storageProtectionMessage(answer)).toMatch(/backup/i);
    }
  });
});
