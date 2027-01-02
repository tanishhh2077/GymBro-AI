import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSafetyCopy, parseSafetyCopy, safetyCopyPaths } from '@/core/safetyCopy';
import { emptyWorkoutData } from '@/core/workouts';
import type { WorkoutData } from '@/types/workout';
import { createSafetyCopyKeeper, eraseSafetyCopy, type SafetyCopyFs } from './safetyCopyKeeper';

vi.mock('@capacitor/filesystem', () => ({ Directory: { Library: 'LIBRARY' }, Encoding: { UTF8: 'utf8' } }));

const name = 'gymbro-workouts';
const [slotA, slotB] = safetyCopyPaths(name);
const hold = slotA.replace('-a.json', '-hold.json');
function library(revision: number, workouts = 1): WorkoutData {
  return { ...emptyWorkoutData(), revision, history: Array.from({ length: workouts }, (_, index) => ({
    id: `w${index}`, name: 'Legs', unit: 'kg' as const, startedAt: 1000 + index, finishedAt: 2000 + index,
    exercises: [{ id: `e${index}`, name: 'Squat', sets: [{ id: `s${index}`, reps: 5, weight: 100 }] }] })) };
}
const notFound = () => Object.assign(new Error('missing'), { code: 'OS-PLUG-FILE-0008' });
function fakeFs(files = new Map<string, string>()) {
  const fs: SafetyCopyFs & { files: Map<string, string>; failWrites: boolean; failReads: Set<string> } = {
    files, failWrites: false, failReads: new Set(),
    readFile: vi.fn(async ({ path, directory }) => {
      expect(directory).toBe('LIBRARY');
      if (fs.failReads.has(path)) throw new Error('I/O error');
      const data = files.get(path);
      if (data === undefined) throw notFound();
      return { data };
    }),
    writeFile: vi.fn(async ({ path, data, directory }) => {
      expect(directory).toBe('LIBRARY');
      if (fs.failWrites) throw new Error('disk full');
      files.set(path, data);
    }),
    deleteFile: vi.fn(async ({ path }) => { if (!files.delete(path)) throw notFound(); }),
  };
  return fs;
}
const copyWrites = (fs: SafetyCopyFs) => vi.mocked(fs.writeFile).mock.calls.filter(([options]) => options.path !== hold).length;
const keeperFor = (fs: SafetyCopyFs, onProblem?: (m: string | null) => void) =>
  createSafetyCopyKeeper({ fs, libraryName: name, now: () => 9000, delayMs: 3000, onProblem });
const revisionIn = (fs: ReturnType<typeof fakeFs>, path: string) => parseSafetyCopy(fs.files.get(path)!).revision;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('safety copy keeper', () => {
  it('starts writing at once when no copy exists, and coalesces a burst of saves into one write', async () => {
    const fs = fakeFs();
    const keeper = keeperFor(fs);
    expect(await keeper.start(emptyWorkoutData())).toEqual({ kind: 'none' });
    keeper.schedule(library(1)); keeper.schedule(library(2)); keeper.schedule(library(3));
    await vi.advanceTimersByTimeAsync(2999);
    expect(copyWrites(fs)).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(copyWrites(fs)).toBe(1);
    expect(revisionIn(fs, slotA)).toBe(3);
  });

  it('writes a copy that failed again when the app is hidden, without waiting for another save', async () => {
    const fs = fakeFs(), problems = vi.fn(), keeper = keeperFor(fs, problems);
    await keeper.start(emptyWorkoutData());
    fs.failWrites = true; keeper.schedule(library(7)); await vi.advanceTimersByTimeAsync(3000);
    expect(problems).toHaveBeenLastCalledWith(expect.stringContaining('could not be updated'));
    fs.failWrites = false; await keeper.flush();
    expect(Math.max(...[slotA, slotB].filter(path => fs.files.has(path)).map(path => revisionIn(fs, path)))).toBe(7);
    expect(problems).toHaveBeenLastCalledWith(null);
  });

  it('replaces both files after a choice, also when the second one failed at first', async () => {
    const fs = fakeFs(new Map([[slotB, createSafetyCopy(library(50, 3), 1)]])), keeper = keeperFor(fs);
    expect(await keeper.start(library(1))).toMatchObject({ kind: 'offer' });
    keeper.resolve(); keeper.schedule(library(2));
    const write = vi.mocked(fs.writeFile), real = write.getMockImplementation()!;
    write.mockImplementation(async options => { if (options.path === slotB) throw new Error('disk full'); await real(options); });
    await keeper.flush();
    write.mockImplementation(real); await keeper.flush();
    expect([revisionIn(fs, slotA), revisionIn(fs, slotB)]).toEqual([2, 2]);
  });

  it('alternates files so the previous copy survives a failed write', async () => {
    const fs = fakeFs();
    const keeper = keeperFor(fs);
    await keeper.start(emptyWorkoutData());
    keeper.schedule(library(1)); await keeper.flush();
    keeper.schedule(library(2)); await keeper.flush();
    expect([revisionIn(fs, slotA), revisionIn(fs, slotB)]).toEqual([1, 2]);
    fs.failWrites = true;
    keeper.schedule(library(3)); await keeper.flush();
    expect(revisionIn(fs, slotB)).toBe(2);
  });

  it('writes after the newest of two existing files, never over it', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy(library(8), 1)], [slotB, createSafetyCopy(library(7), 1)]]));
    const keeper = keeperFor(fs);
    expect(await keeper.start(library(8))).toEqual({ kind: 'none' });
    keeper.schedule(library(9)); await keeper.flush();
    expect([revisionIn(fs, slotA), revisionIn(fs, slotB)]).toEqual([8, 9]);
  });

  it('offers the copy and writes nothing after the phone cleared the library, then replaces both files once resolved', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy(library(40, 3), 1)]]));
    const keeper = keeperFor(fs);
    expect(await keeper.start(emptyWorkoutData())).toMatchObject({ kind: 'offer', unreadable: false });
    keeper.schedule(library(1)); await keeper.flush(); await vi.advanceTimersByTimeAsync(10_000);
    expect(copyWrites(fs)).toBe(0);
    // A restore into the empty library leaves it at revision 1, below the copy's 40.
    keeper.resolve();
    keeper.schedule(library(1, 3)); await keeper.flush();
    expect([revisionIn(fs, slotA), revisionIn(fs, slotB)]).toEqual([1, 1]);
    expect(await keeperFor(fs).start(library(1, 3))).toEqual({ kind: 'none' });
    keeper.schedule(library(2, 3)); await keeper.flush();
    expect([revisionIn(fs, slotA), revisionIn(fs, slotB)].sort()).toEqual([1, 2]);
  });

  it('keeps offering after Not now even when the new library passes the copy revision', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy(library(40, 3), 1)]]));
    expect((await keeperFor(fs).start(emptyWorkoutData())).kind).toBe('offer');
    // A later launch: the person kept logging in the cleared library without choosing.
    const later = { ...emptyWorkoutData(), revision: 41, active: { id: 'a', name: 'Push', unit: 'kg' as const, startedAt: 1, finishedAt: null, exercises: [] } };
    const keeper = keeperFor(fs);
    expect((await keeper.start(later)).kind).toBe('offer');
    keeper.schedule(later); await keeper.flush();
    expect(revisionIn(fs, slotA)).toBe(40);
    expect(fs.files.has(slotB)).toBe(false);
  });

  it('never writes over a copy file that exists but cannot be read', async () => {
    const future = JSON.stringify({ ...JSON.parse(createSafetyCopy(library(40, 3), 1)) as object, version: 2 });
    const fs = fakeFs(new Map([[slotA, future]]));
    const keeper = keeperFor(fs);
    expect(await keeper.start(emptyWorkoutData())).toEqual({ kind: 'unreadable' });
    keeper.schedule(library(1)); await keeper.flush();
    expect(fs.files.get(slotA)).toBe(future);
    expect(copyWrites(fs)).toBe(0);
  });

  it('treats a read error as unreadable, not missing', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy(library(40, 3), 1)]]));
    fs.failReads.add(slotA);
    const keeper = keeperFor(fs);
    expect(await keeper.start(emptyWorkoutData())).toEqual({ kind: 'unreadable' });
    keeper.schedule(library(1)); await keeper.flush();
    expect(copyWrites(fs)).toBe(0);
  });

  it('offers the readable copy when the other file cannot be read', async () => {
    const fs = fakeFs(new Map([[slotA, '{"broken'], [slotB, createSafetyCopy(library(20, 2), 1)]]));
    expect(await keeperFor(fs).start(library(5, 1))).toMatchObject({ kind: 'offer', unreadable: true });
  });

  it('treats a damaged file beside an older readable copy of an intact library as an interrupted write', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy(library(40, 2), 1)], [slotB, '{"partial']]));
    const keeper = keeperFor(fs);
    expect(await keeper.start(library(41, 2))).toEqual({ kind: 'none' });
    keeper.schedule(library(42, 2)); await keeper.flush();
    expect([revisionIn(fs, slotA), revisionIn(fs, slotB)]).toEqual([40, 42]);
  });

  it('still holds writes for a damaged file when the library is empty', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy(library(40, 2), 1)], [slotB, '{"partial']]));
    expect(await keeperFor(fs).start(emptyWorkoutData())).toMatchObject({ kind: 'offer', unreadable: true });
  });

  it('replaces an unreadable file only after an explicit choice', async () => {
    const fs = fakeFs(new Map([[slotA, '{"broken']]));
    const keeper = keeperFor(fs);
    expect((await keeper.start(library(3))).kind).toBe('unreadable');
    keeper.resolve();
    keeper.schedule(library(3)); await keeper.flush();
    expect([revisionIn(fs, slotA), revisionIn(fs, slotB)]).toEqual([3, 3]);
  });

  it('skips a write when the revision did not change', async () => {
    const fs = fakeFs();
    const keeper = keeperFor(fs);
    await keeper.start(emptyWorkoutData());
    keeper.schedule(library(1)); await keeper.flush();
    keeper.schedule(library(1)); await keeper.flush();
    expect(copyWrites(fs)).toBe(1);
  });

  it('reports a write failure once, clears it after a successful write, and never throws', async () => {
    const fs = fakeFs(); fs.failWrites = true;
    const onProblem = vi.fn();
    const keeper = keeperFor(fs, onProblem);
    await keeper.start(emptyWorkoutData());
    keeper.schedule(library(1)); await keeper.flush();
    keeper.schedule(library(2)); await keeper.flush();
    expect(onProblem).toHaveBeenCalledTimes(1);
    expect(onProblem.mock.calls[0][0]).toMatch(/could not be updated/);
    fs.failWrites = false;
    keeper.schedule(library(3)); await keeper.flush();
    expect(onProblem).toHaveBeenLastCalledWith(null);
  });

  it('writes a pending change on dispose and nothing after it', async () => {
    const fs = fakeFs();
    const keeper = keeperFor(fs);
    await keeper.start(emptyWorkoutData());
    keeper.schedule(library(1));
    await keeper.dispose();
    expect(copyWrites(fs)).toBe(1);
    keeper.schedule(library(2)); await vi.advanceTimersByTimeAsync(10_000);
    expect(copyWrites(fs)).toBe(1);
  });

  it('replaces both files when an empty copy from an older library has a higher revision', async () => {
    const fs = fakeFs(new Map([[slotA, createSafetyCopy({ ...emptyWorkoutData(), revision: 50 }, 1)], [slotB, createSafetyCopy(library(3), 1)]]));
    const keeper = keeperFor(fs);
    expect(await keeper.start(library(3))).toEqual({ kind: 'none' });
    keeper.schedule(library(4)); await keeper.flush();
    expect([revisionIn(fs, slotA), revisionIn(fs, slotB)]).toEqual([4, 4]);
  });

  it('erases every file of a removed library, also one a late write would bring back', async () => {
    const fs = fakeFs();
    const keeper = createSafetyCopyKeeper({ fs, libraryName: 'removed' });
    await keeper.start(emptyWorkoutData());
    keeper.schedule(library(1)); await keeper.flush();
    expect(fs.files.size).toBe(1);
    keeper.schedule(library(2));
    await eraseSafetyCopy(fs, 'removed');
    await keeper.dispose();
    expect(fs.files.size).toBe(0);
  });
});
