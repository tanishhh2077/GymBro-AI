import { act, StrictMode, useLayoutEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutBackup } from '@/core/workoutBackup';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { waitUntil } from '@/testWait';
import { WorkoutBackup } from './WorkoutBackup';

// The screen's own effect cleanup aborts a pending backup read. When that cleanup is not an unmount (StrictMode's
// development replay of a first mount, or a new store), the screen must not stay on "Reading backup…".
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
const backup = createWorkoutBackup({ ...emptyWorkoutData(), history: [{ id: 'w', name: 'Synthetic upper', unit: 'kg',
  startedAt: 1, finishedAt: 2, exercises: [{ id: 'e', name: 'Bench', sets: [{ id: 's', reps: 5, weight: 20 }] }] }] }, 1000);

async function loadedStore(): Promise<WorkoutStore> {
  const store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  await store.getState().load();
  return store;
}
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

function pick(input: HTMLInputElement, name = 'synthetic-backup.json') {
  Object.defineProperty(input, 'files', { configurable: true, value: [new File([backup], name)] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
// The backup reminder above keeps its own status region on the page; this is the backup screen's.
const status = () => [...container.querySelectorAll('[role="status"]')]
  .find(region => !region.closest('section[aria-label="Backup reminder"]'))?.textContent ?? '';
const exportButton = () => [...container.querySelectorAll('button')].find(item => item.textContent === 'Export backup')!;

// Chooses the file during the commit that first shows the screen, before React runs its effects. Browsers can deliver
// a file choice there (WebKit did), so StrictMode's replay cleanup then aborts a read that has already started.
function ChooseOnFirstCommit() {
  const chosen = useRef(false);
  useLayoutEffect(() => {
    if (chosen.current) return;
    chosen.current = true;
    pick(document.querySelector<HTMLInputElement>('#workout-backup-file')!);
  }, []);
  return null;
}

it('finishes a backup read that StrictMode replay interrupted and shows its preview', async () => {
  const store = await loadedStore();
  const reads = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer');
  await act(async () => root.render(<StrictMode><WorkoutBackup store={store} onHome={() => {}} /><ChooseOnFirstCommit /></StrictMode>));
  await waitUntil(() => container.textContent!.includes('Restore preview'), 'the backup preview shows');
  expect(container.textContent).toContain('synthetic-backup.json');
  expect(container.textContent).toContain('Completed workouts to add1');
  expect(status()).toBe('');
  expect(exportButton().disabled).toBe(false);
  expect(container.querySelector('[role="alert"]')).toBeNull();
  // The interrupted read and the one that replaced it; nothing reads the file again afterwards.
  expect(reads).toHaveBeenCalledTimes(2);
});

it('asks for the backup again when a new store interrupts a pending read, and the next choice previews', async () => {
  const first = await loadedStore();
  const second = await loadedStore();
  await act(async () => root.render(<WorkoutBackup store={first} onHome={() => {}} />));
  // Hold the first read open so the store change lands while it is pending; later reads use jsdom's FileReader.
  vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(() => {});
  await act(async () => pick(container.querySelector<HTMLInputElement>('#workout-backup-file')!));
  expect(status()).toBe('Reading backup…');
  await act(async () => root.render(<WorkoutBackup store={second} onHome={() => {}} />));
  await waitUntil(() => status() !== 'Reading backup…', 'the read ends');
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('Saved workouts changed while the backup was being read. Choose the backup again.');
  expect(container.textContent).not.toContain('Restore preview');
  expect(exportButton().disabled).toBe(false);
  expect(container.querySelector<HTMLInputElement>('#workout-backup-file')!.disabled).toBe(false);

  await act(async () => pick(container.querySelector<HTMLInputElement>('#workout-backup-file')!));
  await waitUntil(() => container.textContent!.includes('Restore preview'), 'the second choice previews');
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it('drops a pending read silently when the screen closes', async () => {
  const store = await loadedStore();
  await act(async () => root.render(<WorkoutBackup store={store} onHome={() => {}} />));
  const reads = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(() => {});
  await act(async () => pick(container.querySelector<HTMLInputElement>('#workout-backup-file')!));
  const errors = vi.spyOn(console, 'error');
  await act(async () => root.unmount());
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  // Closing the screen ends the read; it must not start the read again for a screen nobody sees.
  expect(reads).toHaveBeenCalledTimes(1);
  expect(errors).not.toHaveBeenCalled();
  root = createRoot(container);
});
