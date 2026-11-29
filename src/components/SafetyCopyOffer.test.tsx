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
const factory = (libraryName: string, onError: (m: string) => void) =>
  createSafetyCopyKeeper({ fs, libraryName, delayMs: 5, onError });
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
    readFile: vi.fn(async ({ path }) => { const data = files.get(path); if (data === undefined) throw new Error('missing'); return { data }; }),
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
    const written = [...files.values()].map(text => parseSafetyCopy(text).revision);
    expect(Math.max(...written)).toBe(store.getState().data.revision);
    expect(store.getState().data.active?.name).toBe('Push');
  });

  it('offers the copy after the phone cleared the library, and restores it', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), Date.UTC(2026, 10, 20)));
    await mount();
    expect(host.textContent).toMatch(/Restore from this phone’s safety copy\?/);
    expect(host.textContent).toMatch(/with 3 completed workouts/);
    expect(host.textContent).toMatch(/Restoring adds 3 workouts/);
    expect(fs.writeFile).not.toHaveBeenCalled();
    await act(async () => { button('Restore from safety copy')!.click(); });
    await settle();
    expect(store.getState().data.history).toHaveLength(3);
    expect(host.textContent).toBe('');
    // The surviving copy stays in slot A; the restored library goes to slot B.
    expect(parseSafetyCopy(files.get(slotA)!).revision).toBe(40);
    expect(parseSafetyCopy(files.get(slotB)!).backup.data.history).toHaveLength(3);
  });

  it('replaces the copy only after confirmation', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    await mount();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    await act(async () => { button('Replace safety copy')!.click(); });
    await settle();
    expect(fs.writeFile).not.toHaveBeenCalled();
    confirm.mockReturnValueOnce(true);
    await act(async () => { button('Replace safety copy')!.click(); });
    await settle();
    expect(parseSafetyCopy(files.get(slotB)!).backup.data.history).toHaveLength(0);
    expect(parseSafetyCopy(files.get(slotA)!).revision).toBe(40);
  });

  it('hides the offer on Not now and keeps the copy unchanged', async () => {
    files.set(slotA, createSafetyCopy(library(40, 3), 1));
    await mount();
    await act(async () => { button('Not now')!.click(); });
    await act(async () => { await store.getState().startWorkout('Push', 'kg'); });
    await settle();
    expect(host.textContent).toBe('');
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it('writes a pending change when the app goes to the background', async () => {
    const slow = (libraryName: string, onError: (m: string) => void) =>
      createSafetyCopyKeeper({ fs, libraryName, delayMs: 60_000, onError });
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
