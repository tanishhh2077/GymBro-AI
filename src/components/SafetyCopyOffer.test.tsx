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
const factory = (libraryName: string, onProblem: (m: string | null) => void) =>
  createSafetyCopyKeeper({ fs, libraryName, delayMs: 5, onProblem });
const copyFiles = () => [...files.keys()].filter(path => !path.endsWith('-hold.json'));
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
const button = (label: string) => [...host.querySelectorAll('button')].find(b => b.textContent === label);
async function mount(isNative = true) {
  await act(async () => root.render(<SafetyCopyOffer store={store} libraryName={name} isNative={isNative} createKeeper={factory} />));
  await act(async () => { await store.getState().load(); });
  await settle();
}

beforeEach(() => {
  files = new Map();
  fs = {
    readFile: vi.fn(async ({ path }) => { const data = files.get(path); if (data === undefined) throw Object.assign(new Error('missing'), { code: 'OS-PLUG-FILE-0008' }); return { data }; }),
    writeFile: vi.fn(async ({ path, data }) => { files.set(path, data); }),
  };
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

describe('SafetyCopyOffer', () => {
  it('does nothing in a browser run', async () => {
    await mount(false);
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    await settle();
    expect(fs.readFile).not.toHaveBeenCalled();
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(host.textContent).toBe('');
  });

  it('keeps the copy current after saves when there is nothing to restore', async () => {
    await mount();
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    await settle();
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
    await settle();
    expect(store.getState().data.history).toHaveLength(3);
    expect(host.textContent).toBe('');
    // Both slots now hold the restored library, so the old copy cannot be offered again.
    for (const slot of [slotA, slotB]) expect(parseSafetyCopy(files.get(slot)!).backup.data.history).toHaveLength(3);
  });

  it('replaces the copy only after confirmation', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    await mount();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    await act(async () => { button('Replace safety copy')!.click(); });
    await settle();
    expect(copyFiles()).toEqual([slotA]);
    confirm.mockReturnValueOnce(true);
    await act(async () => { button('Replace safety copy')!.click(); });
    await settle();
    for (const slot of [slotA, slotB]) expect(parseSafetyCopy(files.get(slot)!).backup.data.history).toHaveLength(0);
  });

  it('shows a paused line on Not now, keeps the copy unchanged and can reopen the offer', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    await mount();
    await act(async () => { button('Not now')!.click(); });
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    await settle();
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
    await settle();
    expect(files.get(slotA)).toBe('{"broken');
    expect(copyFiles()).toEqual([slotA]);
  });

  it('writes a pending change when the app goes to the background', async () => {
    const slow = (libraryName: string, onProblem: (m: string | null) => void) =>
      createSafetyCopyKeeper({ fs, libraryName, delayMs: 60_000, onProblem });
    await act(async () => root.render(<SafetyCopyOffer store={store} libraryName={name} isNative createKeeper={slow} />));
    await act(async () => { await store.getState().load(); });
    await settle();
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    expect(fs.writeFile).not.toHaveBeenCalled();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await settle();
    expect(fs.writeFile).toHaveBeenCalledTimes(1);
  });
});
