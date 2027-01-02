import { IDBFactory, IDBObjectStore, IDBDatabase } from 'fake-indexeddb';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { emptyWorkoutData, STORAGE_LIMIT_MESSAGE } from '@/core/workouts';
import { createWorkoutRepository } from './workoutRepository';
import { fillLegacySizeCap, legacySetId } from '../../tests/legacySizeCap';
import { fillToLibraryLimit, worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';

let factory: IDBFactory;
beforeEach(() => { factory = new IDBFactory(); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
function next(id = 'a') {
  return { ...emptyWorkoutData(), active: { id, name: 'Workout', unit: 'kg' as const,
    startedAt: 1000, finishedAt: null, exercises: [] } };
}
async function raw(value?: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const open = factory.open('gymbro-workouts', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('library'); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result; const tx = db.transaction('library', value === undefined ? 'readonly' : 'readwrite');
      const request = value === undefined ? tx.objectStore('library').get('current') : tx.objectStore('library').put(value, 'current');
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}
describe('transactional workout repository', () => {
  it('loads a new library without writing fake data', async () => {
    expect(await createWorkoutRepository(factory).load()).toEqual(emptyWorkoutData());
    expect(await raw()).toBeUndefined();
  });
  it('commits a revision and reloads its actual stored values', async () => {
    const repository = createWorkoutRepository(factory);
    expect(await repository.save(0, next())).toEqual({ ...next(), revision: 1 });
    expect(await createWorkoutRepository(factory).load()).toEqual({ ...next(), revision: 1 });
  });
  it('asks the browser to put a save on the disk before reporting it saved', async () => {
    const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction');
    await createWorkoutRepository(factory).save(0, next());
    const writes = transaction.mock.calls.filter(([, mode]) => mode === 'readwrite');
    expect(writes.length).toBeGreaterThan(0);
    for (const [,, options] of writes) expect(options).toEqual({ durability: 'strict' });
  });
  it('normalizes legacy data without writing, then persists v4 only on explicit save', async () => {
    const legacy = { ...next(), version: 1, revision: 4 };
    await raw(legacy); const repository = createWorkoutRepository(factory);
    const normalized = await repository.load();
    expect(normalized).toEqual({ ...legacy, version: 8 }); expect(await raw()).toEqual(legacy);
    await repository.save(4, normalized);
    expect(await raw()).toEqual({ ...legacy, version: 8, revision: 5 });
  });
  it('keeps legacy data readable and unchanged when the first upgraded write fails', async () => {
    const legacy = { ...next(), version: 1, revision: 4 }; await raw(legacy);
    const repository = createWorkoutRepository(factory); const normalized = await repository.load();
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new DOMException('quota', 'QuotaExceededError'); });
    await expect(repository.save(4, normalized)).rejects.toMatchObject({ kind: 'storage' });
    expect(await raw()).toEqual(legacy); expect((await repository.load()).version).toBe(8);
  });
  it('serializes concurrent writers and rejects the stale revision', async () => {
    const results = await Promise.allSettled([
      createWorkoutRepository(factory).save(0, next('a')),
      createWorkoutRepository(factory).save(0, next('b')),
    ]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(r => r.status === 'rejected');
    expect(rejected?.status === 'rejected' && rejected.reason.kind).toBe('conflict');
    expect((await createWorkoutRepository(factory).load()).revision).toBe(1);
  });
  it('reads a legacy library at the old size cap without rewriting it', async () => {
    const record = (index: number) => ({ id: `w-${index}`, name: 'W', unit: 'kg' as const,
      startedAt: 1, finishedAt: 2, exercises: [{ id: `e-${index}`, name: 'E',
        sets: Array.from({ length: 100 }, (_, i) => ({ id: legacySetId(i), reps: 1, weight: 1 })) }] });
    const data = { version: 1, revision: 9, active: null, history: [record(0)] };
    fillLegacySizeCap(data, record);
    expect(JSON.stringify(data).length).toBe(1_000_000);
    await raw(data);
    const loaded = await createWorkoutRepository(factory).load();
    expect(loaded.revision).toBe(9);
    expect(loaded.version).toBe(8);
    expect((await raw() as { version: number }).version).toBe(1);
    expect(JSON.stringify(await raw()).length).toBe(1_000_000);
  });
  // Three full validations of a maximum-size library (two loads, one refused
  // save) are about 70% of this test: 0.17-0.25 s alone, 1.4 s beside a
  // 20-thread CPU burner and 3.6 s with 30 workers beside it, hence 10 s.
  it('preserves a full valid library when revision rollover would exceed the size limit', async () => {
    const data = fillToLibraryLimit(worstCaseLibrary(9), worstCaseWorkout);
    await raw(data);
    const repository = createWorkoutRepository(factory);
    expect((await repository.load()).revision).toBe(9);
    await expect(repository.save(9, data)).rejects.toMatchObject({ kind: 'validation', message: STORAGE_LIMIT_MESSAGE });
    expect((await repository.load()).revision).toBe(9);
    expect(await raw()).toEqual(data);
  }, 10_000);
  it('never replaces an unknown stored schema on read or write', async () => {
    const future = { version: 99, private: 'sentinel' }; await raw(future);
    const repository = createWorkoutRepository(factory);
    await expect(repository.load()).rejects.toMatchObject({ kind: 'storage' });
    await expect(repository.save(0, next())).rejects.toMatchObject({ kind: 'storage' });
    expect(await raw()).toEqual(future);
  });
  it('rejects injected media fields without changing the saved record', async () => {
    const repository = createWorkoutRepository(factory); await repository.save(0, next());
    await expect(repository.save(1, { ...next(), revision: 1, video: 'blob:private' })).rejects.toBeTruthy();
    expect((await repository.load()).revision).toBe(1);
  });
  it('aborts a failed put and keeps the previous committed value', async () => {
    const repository = createWorkoutRepository(factory); await repository.save(0, next('original'));
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new DOMException('quota', 'QuotaExceededError'); });
    await expect(repository.save(1, { ...next('changed'), revision: 1 })).rejects.toMatchObject({ kind: 'storage' });
    expect((await repository.load()).active?.id).toBe('original');
  });
  // Chromium aborts the write transaction with a QuotaExceededError when the device has no room (measured with a
  // CDP quota override on port 4184); fake-indexeddb has no quota, so the abort is applied by hand.
  it('says the device is out of space when the engine aborts a save for lack of room, and keeps the old value', async () => {
    const repository = createWorkoutRepository(factory); await repository.save(0, next('original'));
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      const request = put.apply(this, args);
      (this.transaction as unknown as { _abort(name: string): void })._abort('QuotaExceededError');
      return request;
    });
    const failure = repository.save(1, { ...next('changed'), revision: 1 });
    await expect(failure).rejects.toMatchObject({ kind: 'storage', message: expect.stringMatching(/out of storage space/) });
    await expect(failure).rejects.toMatchObject({ message: expect.stringMatching(/was not saved/) });
    expect((await repository.load()).active?.id).toBe('original');
  });
  // WebKit (the iPhone app) refuses for space on the put request itself: its error event carries the
  // QuotaExceededError, and the transaction's error is still empty when the repository aborts it.
  it.each([['current', 0], ['shared', 1]] as const)('says the device is out of space when the %s write\'s request fails for lack of room', async (_, call) => {
    const repository = createWorkoutRepository(factory); await repository.save(0, next('original'));
    const put = IDBObjectStore.prototype.put;
    let calls = 0;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      if (calls++ !== call) return put.apply(this, args);
      // The engine's own step for this request fails, as WebKit's putOrAdd does, so the request gets an error event.
      const raw = (this as unknown as { _rawObjectStore: { storeRecord: unknown } })._rawObjectStore;
      const store = raw.storeRecord;
      raw.storeRecord = () => { throw new DOMException('Synthetic quota', 'QuotaExceededError'); };
      try { return put.apply(this, args); } finally { raw.storeRecord = store; }
    });
    const saving = call === 0 ? repository.save(1, { ...next('changed'), revision: 1 })
      : repository.saveSync(1, { ...next('changed'), revision: 1 }, { revision: 1, data: { ...next('changed'), revision: 1 } });
    await expect(saving).rejects.toMatchObject({ kind: 'storage', message: expect.stringMatching(/out of storage space/) });
    vi.mocked(IDBObjectStore.prototype.put).mockRestore();
    expect((await repository.load()).active?.id).toBe('original');
  });
  it('says the device is out of space when a write is refused at once for lack of room', async () => {
    const repository = createWorkoutRepository(factory); await repository.save(0, next('original'));
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new DOMException('quota', 'QuotaExceededError'); });
    await expect(repository.save(1, { ...next('changed'), revision: 1 })).rejects.toMatchObject({ message: expect.stringMatching(/out of storage space/) });
  });
  it('keeps the unconfirmed-save message for other failed writes', async () => {
    const repository = createWorkoutRepository(factory); await repository.save(0, next('original'));
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new DOMException('io', 'UnknownError'); });
    await expect(repository.save(1, { ...next('changed'), revision: 1 })).rejects.toMatchObject({ message: expect.stringMatching(/could not be confirmed/) });
  });
  it('reports unavailable storage without creating a memory-only success', async () => {
    const repository = createWorkoutRepository(undefined);
    await expect(repository.load()).rejects.toMatchObject({ kind: 'storage' });
    await expect(repository.save(0, next())).rejects.toMatchObject({ kind: 'storage' });
  });
  it('handles an object-store creation failure without leaking the open request', async () => {
    vi.spyOn(IDBDatabase.prototype, 'createObjectStore').mockImplementationOnce(() => {
      throw new DOMException('schema quota', 'QuotaExceededError');
    });
    await expect(createWorkoutRepository(factory).load()).rejects.toMatchObject({ kind: 'storage' });
  });
  it.each([undefined, NaN, -1, 0.5])('rejects malformed expected revision %s', async revision => {
    const repository = createWorkoutRepository(factory);
    await expect(repository.save(revision as number, next())).rejects.toMatchObject({ kind: 'validation' });
    expect(await raw()).toBeUndefined();
  });
  it('bounds a stalled open and closes a late connection', async () => {
    vi.useFakeTimers();
    const request = { onsuccess: null as null | (() => void), onerror: null, onblocked: null, onupgradeneeded: null,
      result: { close: vi.fn() } };
    vi.spyOn(factory, 'open').mockReturnValue(request as unknown as IDBOpenDBRequest);
    const result = createWorkoutRepository(factory).load().then(() => null, (error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10_001);
    expect(await result).toMatchObject({ kind: 'storage' });
    request.onsuccess?.();
    expect(request.result.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
