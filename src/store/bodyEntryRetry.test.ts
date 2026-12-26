// @vitest-environment node
import { IDBDatabase, IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import type { BodyEntry } from '@/types/body';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

let repository: ReturnType<typeof createWorkoutRepository>;
let ids: number;
const input = { date: 86_400_000, weight: 80.5, unit: 'kg' as const };
async function open(bodyLog: BodyEntry[] = []) {
  if (bodyLog.length) await repository.save(0, { ...emptyWorkoutData(), bodyLog });
  const store = createWorkoutStore(repository, { id: () => `id-${++ids}`, now: () => 1000 });
  await store.getState().load();
  return store;
}
beforeEach(() => { repository = createWorkoutRepository(new IDBFactory()); ids = 0; });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

/**
 * Lets each read-write transaction commit but holds its complete event, as a slow phone can deliver it after
 * the repository's 10 s bound. The bound's abort() then throws on the finished transaction, so the write stays
 * stored while the app reports that the save could not be confirmed.
 */
function holdCompleteEvents() {
  const held: (() => void)[] = [];
  const transaction = IDBDatabase.prototype.transaction;
  vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (this: IDBDatabase, ...args) {
    const opened = transaction.apply(this, args);
    if (args[1] !== 'readwrite') return opened;
    let handler: ((event: Event) => void) | null = null;
    Object.defineProperty(opened, 'oncomplete', {
      configurable: true,
      get: () => handler && ((event: Event) => { held.push(() => handler!.call(opened, event)); }),
      set: value => { handler = value; },
    });
    return opened;
  });
  return held;
}
async function saveThatLandsAfterTheTimeout(save: () => Promise<{ ok: boolean }>) {
  const held = holdCompleteEvents();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const result = save();
  // fake-indexeddb runs on setImmediate, which keeps running while setTimeout is faked.
  while (!held.length) await new Promise(resolve => setImmediate(resolve));
  await vi.advanceTimersByTimeAsync(10_000);
  const outcome = await result;
  held.forEach(release => release());
  vi.useRealTimers(); vi.restoreAllMocks();
  return outcome;
}

it('stores a timed-out entry once when the same form saves again after the reload', async () => {
  const store = await open();
  const failed = await saveThatLandsAfterTheTimeout(() => store.getState().addBodyEntry(input, 'draft-1'));
  expect(failed).toEqual({ ok: false, message: expect.stringContaining('could not be confirmed'), id: 'draft-1' });
  expect(store.getState().needsReload).toBe(true);
  // The write landed even though the app was told it failed.
  expect((await repository.load()).bodyLog?.map(entry => entry.weight)).toEqual([80.5]);

  expect(await store.getState().load()).toEqual({ ok: true });
  expect(await store.getState().addBodyEntry(input, 'draft-1')).toEqual({ ok: true, id: 'draft-1' });
  expect((await repository.load()).bodyLog?.map(entry => entry.weight)).toEqual([80.5]);
  expect((await repository.load()).bodyLog).toEqual([{ id: 'draft-1', ...input }]);
  expect(store.getState().data.bodyLog).toEqual([{ id: 'draft-1', ...input }]);
});

it('writes nothing when an unconfirmed entry with every field is saved again unchanged', async () => {
  // Raw text as typed, so the retry is compared after the store's own note cleanup rather than before it.
  const full = { date: 86_400_000, weight: 80.5, unit: 'kg' as const, lengthUnit: 'cm' as const,
    measurements: { neck: 38, waist: 82.5, leftArm: 35, rightThigh: 58 }, note: 'Morning weigh-in.\r\nBefore food. ' };
  const stored = { id: 'draft-1', date: 86_400_000, weight: 80.5, unit: 'kg', measurements: { neck: 38, waist: 82.5,
    leftArm: 35, rightThigh: 58 }, lengthUnit: 'cm', note: 'Morning weigh-in.\nBefore food.' };
  const store = await open();
  await saveThatLandsAfterTheTimeout(() => store.getState().addBodyEntry(full, 'draft-1'));
  await store.getState().load();
  const before = await repository.load();
  expect(before.bodyLog).toEqual([stored]);
  expect(await store.getState().addBodyEntry(full, 'draft-1')).toEqual({ ok: true, id: 'draft-1' });
  expect(await repository.load()).toEqual(before);
  expect(store.getState().data.revision).toBe(before.revision);
});

it('adds changed values as a new entry and leaves the landed one unchanged', async () => {
  const other: BodyEntry = { id: 'b0', date: 1, weight: 70, unit: 'kg' };
  const store = await open([other]);
  await saveThatLandsAfterTheTimeout(() => store.getState().addBodyEntry(input, 'draft-1'));
  await store.getState().load();
  // The person may have reused the open form for another day, so the landed entry is never overwritten.
  expect(await store.getState().addBodyEntry({ ...input, date: 2 * 86_400_000 }, 'draft-1')).toEqual({ ok: true, id: 'id-1' });
  expect((await repository.load()).bodyLog).toEqual([other, { id: 'draft-1', ...input },
    { id: 'id-1', ...input, date: 2 * 86_400_000 }]);
});

it('refuses an entry ID that is not text before writing', async () => {
  const store = await open();
  const result = await store.getState().addBodyEntry(input, 7 as never);
  expect(result).toEqual({ ok: false, message: expect.stringContaining('entry ID is invalid') });
  expect(store.getState().needsReload).toBe(false);
  expect((await repository.load()).bodyLog).toBeUndefined();
});

it('adds the entry once when the timed-out write never landed', async () => {
  const store = await open();
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  expect((await store.getState().addBodyEntry(input, 'draft-1')).ok).toBe(false);
  expect((await repository.load()).bodyLog).toBeUndefined();
  await store.getState().load();
  expect(await store.getState().addBodyEntry(input, 'draft-1')).toEqual({ ok: true, id: 'draft-1' });
  expect((await repository.load()).bodyLog).toEqual([{ id: 'draft-1', ...input }]);
});

it('refuses a save while the store needs a reload and writes nothing', async () => {
  const store = await open();
  await saveThatLandsAfterTheTimeout(() => store.getState().addBodyEntry(input, 'draft-1'));
  const before = await repository.load();
  expect(await store.getState().addBodyEntry(input, 'draft-1')).toEqual({ ok: false, message: 'Reload saved workouts before editing.' });
  expect(await repository.load()).toEqual(before);
});

it('saves an ordinary new entry under the form\'s ID, and a new ID per form', async () => {
  const store = await open();
  const first = store.getState().newId(), second = store.getState().newId();
  expect(first).not.toBe(second);
  expect(await store.getState().addBodyEntry(input, first)).toEqual({ ok: true, id: first });
  expect(await store.getState().addBodyEntry({ ...input, date: 2 * 86_400_000 }, second)).toEqual({ ok: true, id: second });
  // An identical second save of the same form writes nothing new.
  const revision = store.getState().data.revision;
  expect(await store.getState().addBodyEntry(input, first)).toEqual({ ok: true, id: first });
  expect(store.getState().data.revision).toBe(revision);
  expect((await repository.load()).bodyLog).toEqual([{ id: first, ...input }, { id: second, ...input, date: 2 * 86_400_000 }]);
});

it('at the limit, writes nothing for an identical retry and refuses a changed one', async () => {
  const full: BodyEntry[] = Array.from({ length: 999 }, (_, i) => ({ id: `b${i}`, date: i, weight: 80, unit: 'kg' }));
  const store = await open(full);
  await saveThatLandsAfterTheTimeout(() => store.getState().addBodyEntry(input, 'draft-1'));
  await store.getState().load();
  const before = await repository.load();
  expect(before.bodyLog).toHaveLength(1000);
  expect(await store.getState().addBodyEntry(input, 'draft-1')).toEqual({ ok: true, id: 'draft-1' });
  expect(await store.getState().addBodyEntry({ ...input, weight: 81 }, 'draft-1'))
    .toEqual({ ok: false, message: expect.stringContaining('already has 1000 entries') });
  expect(await repository.load()).toEqual(before);
  expect(before.bodyLog![999]).toEqual({ id: 'draft-1', ...input });
});

it('reports the fresh ID a changed retry used, also when that save times out too, so the form can follow it', async () => {
  const store = await open();
  await saveThatLandsAfterTheTimeout(() => store.getState().addBodyEntry(input, 'draft-1'));
  await store.getState().load();
  const changed = { ...input, weight: 81 };
  // The changed values go under a fresh ID, and this save lands without confirmation as well.
  expect(await saveThatLandsAfterTheTimeout(() => store.getState().addBodyEntry(changed, 'draft-1')))
    .toEqual({ ok: false, message: expect.stringContaining('could not be confirmed'), id: 'id-1' });
  await store.getState().load();
  // The form now saves under the reported ID: the same changed values write nothing.
  expect(await store.getState().addBodyEntry(changed, 'id-1')).toEqual({ ok: true, id: 'id-1' });
  expect((await repository.load()).bodyLog).toEqual([{ id: 'draft-1', ...input }, { id: 'id-1', ...changed }]);
});

it('reports no ID when the save is refused before an ID is chosen', async () => {
  const store = await open();
  await saveThatLandsAfterTheTimeout(() => store.getState().addBodyEntry(input, 'draft-1'));
  expect(await store.getState().addBodyEntry(input, 'draft-1')).toEqual({ ok: false, message: 'Reload saved workouts before editing.' });
});
