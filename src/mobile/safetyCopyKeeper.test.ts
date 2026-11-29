import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSafetyCopy, parseSafetyCopy, safetyCopyPaths } from '@/core/safetyCopy';
import { emptyWorkoutData } from '@/core/workouts';
import type { WorkoutData } from '@/types/workout';
import { createSafetyCopyKeeper, type SafetyCopyFs } from './safetyCopyKeeper';

vi.mock('@capacitor/filesystem', () => ({ Directory: { Library: 'LIBRARY' }, Encoding: { UTF8: 'utf8' } }));

const name = 'gymbro-workouts';
const [slotA, slotB] = safetyCopyPaths(name);
function library(revision: number, workouts = 1): WorkoutData {
  return { ...emptyWorkoutData(), revision, history: Array.from({ length: workouts }, (_, index) => ({
    id: `w${index}`, name: 'Legs', unit: 'kg' as const, startedAt: 1000 + index, finishedAt: 2000 + index,
    exercises: [{ id: `e${index}`, name: 'Squat', sets: [{ id: `s${index}`, reps: 5, weight: 100 }] }] })) };
}
function fakeFs(files = new Map<string, string>()) {
  const fs: SafetyCopyFs & { files: Map<string, string>; failWrites: boolean } = {
    files, failWrites: false,
    readFile: vi.fn(async ({ path, directory }) => {
      expect(directory).toBe('LIBRARY');
      const data = files.get(path);
      if (data === undefined) throw new Error('File does not exist');
      return { data };
    }),
    writeFile: vi.fn(async ({ path, data, directory }) => {
      expect(directory).toBe('LIBRARY');
      if (fs.failWrites) throw new Error('disk full');
      files.set(path, data);
    }),
  };
  return fs;
}
const keeperFor = (fs: SafetyCopyFs, onError?: (m: string) => void) =>
  createSafetyCopyKeeper({ fs, libraryName: name, now: () => 9000, delayMs: 3000, onError });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('safety copy keeper', () => {
  it('starts writing at once when no copy exists, and coalesces a burst of saves into one write', async () => {
    const fs = fakeFs();
    const keeper = keeperFor(fs);
    expect(await keeper.start(emptyWorkoutData())).toBeNull();
    keeper.schedule(library(1)); keeper.schedule(library(2)); keeper.schedule(library(3));
    await vi.advanceTimersByTimeAsync(2999);
    expect(fs.writeFile).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fs.writeFile).toHaveBeenCalledTimes(1);
    expect(parseSafetyCopy(fs.files.get(slotA)!).revision).toBe(3);
  });

  it('alternates slots so the previous copy survives a failed write', async () => {
    const fs = fakeFs();
    const keeper = keeperFor(fs);
    await keeper.start(emptyWorkoutData());
    keeper.schedule(library(1)); await keeper.flush();
    keeper.schedule(library(2)); await keeper.flush();
    expect(parseSafetyCopy(fs.files.get(slotA)!).revision).toBe(1);
    expect(parseSafetyCopy(fs.files.get(slotB)!).revision).toBe(2);
    fs.failWrites = true;
    keeper.schedule(library(3)); await keeper.flush();
    expect(parseSafetyCopy(fs.files.get(slotB)!).revision).toBe(2);
  });

  it('writes after the newest of two existing slots, never over it', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy(library(8), 1)], [slotB, createSafetyCopy(library(7), 1)]]));
    const keeper = keeperFor(fs);
    expect(await keeper.start(library(8))).toBeNull();
    keeper.schedule(library(9)); await keeper.flush();
    expect(parseSafetyCopy(fs.files.get(slotA)!).revision).toBe(8);
    expect(parseSafetyCopy(fs.files.get(slotB)!).revision).toBe(9);
  });

  it('uses the other slot when one is damaged', async () => {
    const fs = fakeFs(new Map([[slotA, '{"broken'], [slotB, createSafetyCopy(library(20, 2), 1)]]));
    const copy = await keeperFor(fs).start(emptyWorkoutData());
    expect(copy?.revision).toBe(20);
  });

  it('offers the copy and writes nothing after the phone cleared the library', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy(library(40, 3), 1)]]));
    const keeper = keeperFor(fs);
    const copy = await keeper.start(emptyWorkoutData());
    expect(copy?.backup.data.history).toHaveLength(3);
    keeper.schedule(library(1)); await keeper.flush();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fs.writeFile).not.toHaveBeenCalled();
    keeper.allowWrites();
    keeper.schedule(library(41, 3)); await keeper.flush();
    expect(parseSafetyCopy(fs.files.get(slotB)!).revision).toBe(41);
  });

  it('replaces both slots after a resolved offer so the old copy cannot return at the next launch', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy(library(40, 3), 1)]]));
    const keeper = keeperFor(fs);
    expect(await keeper.start(emptyWorkoutData())).not.toBeNull();
    // A restore into the empty library leaves it at revision 1, below the copy's 40.
    keeper.allowWrites();
    keeper.schedule(library(1, 3)); await keeper.flush();
    expect(parseSafetyCopy(fs.files.get(slotA)!).revision).toBe(1);
    expect(parseSafetyCopy(fs.files.get(slotB)!).revision).toBe(1);
    expect(await keeperFor(fs).start(library(1, 3))).toBeNull();
    // Later writes alternate again, one slot at a time.
    keeper.schedule(library(2, 3)); await keeper.flush();
    expect([parseSafetyCopy(fs.files.get(slotA)!).revision, parseSafetyCopy(fs.files.get(slotB)!).revision].sort()).toEqual([1, 2]);
  });

  it('replaces both slots when an empty copy from an older library has a higher revision', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy({ ...emptyWorkoutData(), revision: 50 }, 1)], [slotB, createSafetyCopy(library(3), 1)]]));
    const keeper = keeperFor(fs);
    expect(await keeper.start(library(3))).toBeNull();
    keeper.schedule(library(4)); await keeper.flush();
    expect(parseSafetyCopy(fs.files.get(slotA)!).revision).toBe(4);
    expect(parseSafetyCopy(fs.files.get(slotB)!).revision).toBe(4);
  });

  it('does not double-write when writes were allowed from the start', async () => {
    const fs = fakeFs();
    const keeper = keeperFor(fs);
    await keeper.start(emptyWorkoutData());
    keeper.allowWrites();
    keeper.schedule(library(1)); await keeper.flush();
    expect(fs.writeFile).toHaveBeenCalledTimes(1);
  });

  it('skips a write when the revision did not change', async () => {
    const fs = fakeFs();
    const keeper = keeperFor(fs);
    await keeper.start(emptyWorkoutData());
    keeper.schedule(library(1)); await keeper.flush();
    keeper.schedule(library(1)); await keeper.flush();
    expect(fs.writeFile).toHaveBeenCalledTimes(1);
  });

  it('reports a write failure once and never throws', async () => {
    const fs = fakeFs(); fs.failWrites = true;
    const onError = vi.fn();
    const keeper = keeperFor(fs, onError);
    await keeper.start(emptyWorkoutData());
    keeper.schedule(library(1)); await keeper.flush();
    keeper.schedule(library(2)); await keeper.flush();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toMatch(/could not be updated/);
  });

  it('writes a pending change on dispose and nothing after it', async () => {
    const fs = fakeFs();
    const keeper = keeperFor(fs);
    await keeper.start(emptyWorkoutData());
    keeper.schedule(library(1));
    await keeper.dispose();
    expect(fs.writeFile).toHaveBeenCalledTimes(1);
    keeper.schedule(library(2)); await vi.advanceTimersByTimeAsync(10_000);
    expect(fs.writeFile).toHaveBeenCalledTimes(1);
  });
});
