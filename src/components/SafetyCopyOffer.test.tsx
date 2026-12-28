import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSafetyCopy, parseSafetyCopy, safetyCopyPaths } from '@/core/safetyCopy';
import { emptyWorkoutData } from '@/core/workouts';
import { createSafetyCopyKeeper, type SafetyCopyFs } from '@/mobile/safetyCopyKeeper';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { WorkoutData } from '@/types/workout';
import { SafetyCopyOffer } from './SafetyCopyOffer';
import { REPEAT_GAP_MS } from './LiveStatus';
import { waitUntil } from '@/testWait';
import { emulateChromiumDisabledBlur } from '@/testFocus';

vi.mock('@capacitor/filesystem', () => ({ Directory: { Library: 'LIBRARY' }, Encoding: { UTF8: 'utf8' }, Filesystem: {} }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const name = 'gymbro-workouts';
const [slotA, slotB] = safetyCopyPaths(name);
let root: Root, host: HTMLDivElement, store: WorkoutStore, files: Map<string, string>, fs: SafetyCopyFs;
function library(revision: number, workouts: number): WorkoutData {
  return { ...emptyWorkoutData(), revision, history: Array.from({ length: workouts }, (_, index) => ({
    id: `w${index}`, name: 'Legs', unit: 'kg' as const, startedAt: 1000 + index, finishedAt: 2000 + index,
    exercises: [{ id: `e${index}`, name: 'Squat', sets: [{ id: `s${index}`, reps: 5, weight: 100 }] }] })) };
}
let started: Promise<unknown> | undefined;
/** A real keeper whose start check the test can await. */
const keeperWith = (delayMs: number) => (libraryName: string, onProblem: (m: string | null) => void) => {
  const keeper = createSafetyCopyKeeper({ fs, libraryName, delayMs, onProblem });
  return { ...keeper, start: (data: WorkoutData) => (started = keeper.start(data)) };
};
const factory = keeperWith(5);
const copyFiles = () => [...files.keys()].filter(path => !path.endsWith('-hold.json'));
/** The component handles the start result first, as it subscribed to it first. */
const untilStarted = () => act(async () => { await started; });
// Kept as a pause because it proves no write follows: the keeper writes only from
// its 5 ms timer, and timers fire in order, so a wrong write lands before this ends.
const pastWriteDelay = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
const slotsHold = (workouts: number) => [slotA, slotB]
  .every(slot => files.has(slot) && parseSafetyCopy(files.get(slot)!).backup.data.history.length === workouts);
const button = (label: string) => [...host.querySelectorAll('button')].find(b => b.textContent === label);
async function mount(isNative = true) {
  await act(async () => root.render(<SafetyCopyOffer store={store} libraryName={name} isNative={isNative} createKeeper={factory} />));
  await act(async () => { await store.getState().load(); });
  await untilStarted();
}

beforeEach(() => {
  started = undefined;
  files = new Map();
  fs = {
    readFile: vi.fn(async ({ path }) => { const data = files.get(path); if (data === undefined) throw Object.assign(new Error('missing'), { code: 'OS-PLUG-FILE-0008' }); return { data }; }),
    writeFile: vi.fn(async ({ path, data }) => { files.set(path, data); }),
    deleteFile: vi.fn(async ({ path }) => { files.delete(path); }),
  };
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

describe('SafetyCopyOffer', () => {
  it('does nothing in a browser run', async () => {
    await mount(false);
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    // A keeper would read the files as soon as the loaded library reached it, so
    // after the awaited save no read means no write can follow either.
    expect(fs.readFile).not.toHaveBeenCalled();
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(host.textContent).toBe('');
  });

  it('keeps the copy current after saves when there is nothing to restore', async () => {
    await mount();
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    const revision = store.getState().data.revision;
    await waitUntil(() => copyFiles().some(path => parseSafetyCopy(files.get(path)!).revision === revision),
      'the copy holds the saved workout');
    expect(host.textContent).toBe('');
    const written = copyFiles().map(path => parseSafetyCopy(files.get(path)!).revision);
    expect(Math.max(...written)).toBe(store.getState().data.revision);
    expect(store.getState().data.active?.name).toBe('Push');
  });

  it('offers the copy after the phone cleared the library, and restores it', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), Date.UTC(2026, 10, 20)));
    await mount();
    expect(host.textContent).toMatch(/Restore from this phone’s safety copy\?/);
    expect(host.textContent).toMatch(/with 3 completed workouts/);
    expect(host.textContent).toMatch(/Restoring adds 3 workouts/);
    expect(copyFiles()).toEqual([slotA]);
    await act(async () => { button('Restore from safety copy')!.click(); });
    await waitUntil(() => slotsHold(3), 'both copy files hold the restored library');
    expect(store.getState().data.history).toHaveLength(3);
    expect(host.textContent).toBe('Safety copy additions saved on this device.');
    // Both slots now hold the restored library, so the old copy cannot be offered again.
    for (const slot of [slotA, slotB]) expect(parseSafetyCopy(files.get(slot)!).backup.data.history).toHaveLength(3);
  });

  it('replaces the copy only after confirmation', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    await mount();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    await act(async () => { button('Replace safety copy')!.click(); });
    await pastWriteDelay();
    expect(copyFiles()).toEqual([slotA]);
    confirm.mockReturnValueOnce(true);
    await act(async () => { button('Replace safety copy')!.click(); });
    await waitUntil(() => slotsHold(0), 'both copy files hold the current library');
    for (const slot of [slotA, slotB]) expect(parseSafetyCopy(files.get(slot)!).backup.data.history).toHaveLength(0);
  });

  it('shows a paused line on Not now, keeps the copy unchanged and can reopen the offer', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    await mount();
    await act(async () => { button('Not now')!.click(); });
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    await pastWriteDelay();
    expect(host.textContent).toMatch(/paused until you choose/);
    expect(copyFiles()).toEqual([slotA]);
    await act(async () => { button('Review safety copy')!.click(); });
    expect(host.textContent).toMatch(/Restore from this phone’s safety copy\?/);
  });

  it('leaves an unreadable copy unchanged and says so', async () => {
    files.set(slotA, '{"broken');
    await mount();
    expect(host.textContent).toMatch(/The safety copy could not be read/);
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    await pastWriteDelay();
    expect(files.get(slotA)).toBe('{"broken');
    expect(copyFiles()).toEqual([slotA]);
  });

  it('writes a pending change when the app goes to the background', async () => {
    const slow = keeperWith(60_000);
    await act(async () => root.render(<SafetyCopyOffer store={store} libraryName={name} isNative createKeeper={slow} />));
    await act(async () => { await store.getState().load(); });
    await untilStarted();
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    expect(fs.writeFile).not.toHaveBeenCalled();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await waitUntil(() => vi.mocked(fs.writeFile).mock.calls.length > 0, 'the pending change is written');
    expect(fs.writeFile).toHaveBeenCalledTimes(1);
  });

  // A screen reader announces a status region when its text changes, not when the region is inserted with its text.
  it('says a copy problem in a region already on the page when there is nothing to restore', async () => {
    await mount();
    const region = host.querySelector('[role="status"]')!;
    expect(region.textContent).toBe('');
    expect(region.className).toBe('sr-only');
    vi.mocked(fs.writeFile).mockRejectedValue(new Error('full'));
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    await waitUntil(() => region.textContent !== '', 'the failed write is reported');
    expect(host.querySelector('[role="status"]')).toBe(region);
    expect(region.textContent).toContain('could not be updated');
    expect(region.className).toBe('text-warn');
    expect(region.parentElement!.className).toBe('mb-4 text-sm outline-none');
  });

  it('names the safety copy, not a chosen file, when its records do not pass the checks', async () => {
    // A copy is read through these checks before it is offered, so only a defect in the app reaches this.
    const copy = parseSafetyCopy(createSafetyCopy(library(40, 3), 1));
    const data = { ...copy.backup.data, history: [{ ...copy.backup.data.history[0], name: '' }, ...copy.backup.data.history.slice(1)] };
    const offering = (libraryName: string, onProblem: (m: string | null) => void) => ({
      ...createSafetyCopyKeeper({ fs, libraryName, delayMs: 5, onProblem }),
      start: async () => (started = Promise.resolve(), { kind: 'offer' as const, unreadable: false, copy: { ...copy, backup: { ...copy.backup, data } } }) });
    await act(async () => root.render(<SafetyCopyOffer store={store} libraryName={name} isNative createKeeper={offering} />));
    await act(async () => { await store.getState().load(); });
    await waitUntil(() => host.textContent!.includes('Restore from this phone’s safety copy?'), 'the copy is offered');
    expect(host.textContent).toContain("The safety copy on this phone did not pass the workout log's checks, so it cannot be restored. Nothing was changed.");
    expect(button('Restore from safety copy')).toBeUndefined();
  });

  it('names the safety copy and the records open now when they hold different versions of a workout', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    // The open library is older than the copy and holds its own edit of the copy's first workout.
    const open = library(0, 1), first = open.history[0];
    const repository = createWorkoutRepository(new IDBFactory());
    await repository.save(0, { ...open, history: [{ ...first, exercises: [{ ...first.exercises[0], sets: [{ id: 's0', reps: 6, weight: 100 }] }] }] });
    store = createWorkoutStore(repository);
    await mount();
    const finish = new Date(first.finishedAt!);
    const date = `${finish.getFullYear()}-${String(finish.getMonth() + 1).padStart(2, '0')}-${String(finish.getDate()).padStart(2, '0')}`;
    expect(host.textContent).toContain('Restore from this phone’s safety copy?');
    expect(host.textContent).toContain(`The safety copy holds a different version of workout "Legs" dated ${date} than the records open now, ` +
      "so it cannot be restored. Nothing was changed. To restore the safety copy's version, first delete the version open now.");
    expect(button('Restore from safety copy')).toBeUndefined();
  });

  // Each of these buttons goes away when pressed, which leaves keyboard focus on the page body.
  it('moves focus to the paused line on Not now, and to the offer\'s title on Review', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    await mount();
    await act(async () => { button('Not now')!.focus(); button('Not now')!.click(); });
    expect(document.activeElement).toBe(button('Review safety copy'));
    await act(async () => { button('Review safety copy')!.click(); });
    expect(document.activeElement).toBe(host.querySelector('#safety-copy-title'));
    expect(document.activeElement!.textContent).toBe('Restore from this phone’s safety copy?');
  });

  it('says a restore was saved and moves focus to that message as the offer closes', async () => {
    emulateChromiumDisabledBlur();
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    await mount();
    const restore = button('Restore from safety copy')!;
    await act(async () => { restore.focus(); restore.click(); });
    await waitUntil(() => !host.querySelector('section'), 'the offer closes');
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement!.textContent).toBe('Safety copy additions saved on this device.');
    expect(host.contains(document.activeElement)).toBe(true);
    expect(host.querySelector('[role="status"]')!.className).toBe('text-accent');
    // The message sits above every screen, so it goes once focus moves on from it.
    const other = document.createElement('button'); document.body.append(other);
    try { await act(async () => { other.focus(); }); } finally { other.remove(); }
    expect(host.textContent).toBe('');
  });

  it('says what Replace will do and moves focus to that message as the offer closes', async () => {
    for (const copy of [createSafetyCopy(library(40, 3), 1), '{"broken']) {
      files = new Map([[slotA, copy]]);
      await act(async () => root.unmount()); root = createRoot(host);
      store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
      await mount();
      vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
      await act(async () => { button('Replace safety copy')!.focus(); button('Replace safety copy')!.click(); });
      expect(host.querySelector('section')).toBeNull();
      expect(document.activeElement!.textContent).toBe('The safety copy will be replaced with the workouts on this phone.');
      // The unreadable file is still in place until the first write replaces it.
      await waitUntil(() => { try { return slotsHold(0); } catch { return false; } }, 'both copy files hold the current library');
    }
  });

  // A copy newer than the library can still hold only records the library already has; restoring would write nothing.
  it('offers no restore, and says why, when the copy holds nothing the library lacks', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    const repository = createWorkoutRepository(new IDBFactory());
    await repository.save(0, library(0, 3));
    store = createWorkoutStore(repository);
    await mount();
    expect(host.textContent).toContain('Restore from this phone’s safety copy?');
    expect(button('Restore from safety copy')).toBeUndefined();
    expect(host.textContent).not.toContain('Restoring adds');
    expect(host.textContent).toContain('These records are already on this device.');
    expect(button('Replace safety copy')).toBeDefined();
  });

  it('says a refused restore in the offer\'s region, and again when the next try is refused the same way', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    await mount();
    const region = host.querySelector('section [role="status"]')!;
    expect(region.textContent).toBe('');
    store.setState({ restoreBackup: async () => ({ ok: false as const, message: 'The copy could not be added.' }) } as never);
    await act(async () => { button('Restore from safety copy')!.click(); });
    expect(host.querySelector('section [role="status"]')).toBe(region);
    expect(region.textContent).toBe('The copy could not be added.');
    await act(async () => { button('Restore from safety copy')!.click(); });
    expect(region.textContent).toBe('');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, REPEAT_GAP_MS)); });
    expect(host.querySelector('section [role="status"]')).toBe(region);
    expect(region.textContent).toBe('The copy could not be added.');
  });
});
