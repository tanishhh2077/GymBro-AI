import { prepareNavigation, settleLoadingScreen } from './testNavigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutBackup } from '@/core/workoutBackup';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout, WorkoutData } from '@/types/workout';
import App from './App';
// These screens load on demand. Import them with the file, which has no time limit, so tests
// wait on rendering, not on loading; a timed hook failed when a busy machine slowed the import.
import '@/components/WorkoutBackup';
import '@/components/WorkoutHistory';
import '@/components/WorkoutImport';
import '@/components/WorkoutProgress';
import '@/components/WorkoutRoutines';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
const workout = (weight = 20, finishedAt: number | null = 2): Workout => ({ id: 'imported', name: 'Synthetic upper',
  unit: 'kg', startedAt: 1, finishedAt, exercises: [{ id: 'e', name: 'Bench', sets: [{ id: 's', reps: 5, weight }] }] });
const data = (): WorkoutData => ({ ...emptyWorkoutData(), history: [workout()],
  routines: [{ id: 'r', name: 'Upper', unit: 'lb', exercises: [{ id: 'entry', name: 'Row', targetReps: 8 }] }] });
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  repository = createWorkoutRepository(new IDBFactory()); store = createWorkoutStore(repository);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:backup'), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => {
    const unsubscribe = store.subscribe(state => { if (!state.busy) { unsubscribe(); resolve(); } });
  });
}
async function render() { await act(async () => root.render(<App workouts={store} />)); await act(idle); }
function button(name: string) {
  const found = [...document.querySelectorAll('button')].find(item => item.textContent?.trim() === name);
  if (!found) throw new Error(`Missing button ${name}`);
  return found;
}
async function click(name: string) {
  const target = await prepareNavigation(name);
  if (target === null) return;
  name = target;
  await act(async () => { button(name).click(); await idle(); }); await settleLoadingScreen(); }
async function choose(value = createWorkoutBackup(data(), 1000)) {
  const input = container.querySelector('input[type="file"]')!;
  const read = FileReader.prototype.readAsArrayBuffer;
  const loaded = new Promise<void>(resolve => {
    vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(function (this: FileReader, file) {
      this.addEventListener('loadend', () => resolve(), { once: true }); read.call(this, file);
    });
  });
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([value], 'synthetic-backup.json')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await loaded;
  });
}

async function holdBackupRead() {
  const reads: FileReader[] = [];
  vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(function (this: FileReader) { reads.push(this); });
  await act(async () => {
    const input = container.querySelector('input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([createWorkoutBackup(data(), 1000)], 'old-backup.json')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(container.textContent).toContain('Reading backup');
  return reads[0];
}

it('replaces a stalled selection and ignores its late load callback after preview cancellation', async () => {
  await render(); await click('Backup and restore');
  const save = vi.spyOn(repository, 'save');
  const pending = await holdBackupRead();
  const lateLoad = pending.onload!;
  const replacement = { ...data(), history: [{ ...workout(), id: 'replacement', name: 'Replacement backup' }] };
  await choose(createWorkoutBackup(replacement, 2000));
  expect(pending.onload).toBeNull();
  expect(pending.onerror).toBeNull();
  expect(pending.onabort).toBeNull();
  expect(container.textContent).toContain('Restore preview');
  await click('Cancel preview');
  Object.defineProperty(pending, 'result', { value: new TextEncoder().encode(createWorkoutBackup(data(), 1000)).buffer });
  await act(async () => {
    pending.addEventListener('load', lateLoad, { once: true });
    pending.dispatchEvent(new ProgressEvent('load'));
  });
  expect(container.textContent).not.toContain('Restore preview');
  expect(container.textContent).not.toContain('Reading backup');
  expect(save).not.toHaveBeenCalled();
  await choose(createWorkoutBackup(replacement, 2000)); await click('Restore additions');
  expect((await repository.load()).history.map(value => value.name)).toEqual(['Replacement backup']);
});

it.each(['reload', 'save'] as const)('invalidates a stalled read on library %s and keeps later selections usable', async operation => {
  await render(); await click('Backup and restore');
  const pending = await holdBackupRead();
  const lateLoad = pending.onload!;
  await act(async () => {
    if (operation === 'reload') await store.getState().load();
    else await store.getState().startWorkout('Saved during file read', 'kg');
  });
  Object.defineProperty(pending, 'result', { value: new TextEncoder().encode(createWorkoutBackup(data(), 1000)).buffer });
  await act(async () => {
    pending.addEventListener('load', lateLoad, { once: true });
    pending.dispatchEvent(new ProgressEvent('load'));
  });
  expect(container.textContent).not.toContain('Restore preview');
  expect(container.textContent).not.toContain('Reading backup');
  expect((await repository.load()).history).toHaveLength(0);
  await choose(); await click('Restore additions');
  expect((await repository.load()).history).toHaveLength(1);
  if (operation === 'save') expect((await repository.load()).active?.name).toBe('Saved during file read');
});

it('shows a stalled-read timeout and permits a new file without saving the failed selection', async () => {
  await render(); await click('Backup and restore');
  const save = vi.spyOn(repository, 'save');
  vi.useFakeTimers();
  const pending = await holdBackupRead();
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(container.textContent).toContain('Reading the backup timed out');
  expect(container.textContent).not.toContain('Restore preview');
  expect(pending.onload).toBeNull();
  expect(save).not.toHaveBeenCalled();
  vi.useRealTimers();
  await choose(); await click('Restore additions');
  expect((await repository.load()).history).toHaveLength(1);
});
it('opens backup from Home and requests export of saved records without a write', async () => {
  await render(); await click('Backup and restore');
  expect(container.querySelector('h1')?.textContent).toBe('Backup and restore');
  vi.useFakeTimers();
  const save = vi.spyOn(repository, 'save');
  await click('Export backup');
  expect(URL.createObjectURL).toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(container.textContent).toContain('Download requested');
  await vi.advanceTimersByTimeAsync(1000);
});
it('says what a restore adds, skips and stops on before a file is chosen', async () => {
  await render(); await click('Backup and restore');
  const intro = container.querySelector('#backup-import-title')!.parentElement!.textContent;
  expect(intro).toContain('Restoring adds records from the backup and never changes or deletes what is already saved here.');
  expect(intro).toContain('If you already have a goal for the same exercise, or a different note for the same exercise, the goal or note from the backup is skipped and yours is kept.');
  expect(intro).toContain('If the backup holds another version of a workout, routine, goal or body entry saved here, yours is kept and the preview names it. A different active workout stops the restore, and nothing is saved.');
  expect(intro).not.toContain('import');
});
it('previews additions before confirmation and makes restored history/routines usable', async () => {
  await render(); await click('Backup and restore'); await choose();
  expect(container.textContent).toContain('Restore preview');
  expect((await repository.load()).history).toHaveLength(0);
  await click('Restore additions');
  expect(store.getState().data.history).toHaveLength(1);
  expect(container.textContent).toContain('Backup additions saved');
  await click('Back to Home'); await click('View progress');
  await act(async () => container.querySelector<HTMLButtonElement>('button[data-group-key]')!.click());
  expect(container.textContent).toContain('20\u00a0kg × 5\u00a0reps');
  await click('Routines');
  expect(container.textContent).toContain('Upper');
});
it('counts goals to add in the preview and restores them', async () => {
  const goals = [{ id: 'g', name: 'Bench', unit: 'kg' as const, weight: 100, reps: 5, createdAt: 1 }];
  await render(); await click('Backup and restore'); await choose(createWorkoutBackup({ ...data(), goals }, 1000));
  const goalCount = [...container.querySelectorAll('dt')].find(item => item.textContent === 'Goals to add');
  expect(goalCount?.nextElementSibling?.textContent).toBe('1');
  await click('Restore additions');
  expect(store.getState().data.goals).toEqual(goals);
});
it('explains goals skipped because the library already has a goal for that exercise', async () => {
  const mine = { id: 'mine', name: 'Bench', unit: 'kg' as const, weight: 100, reps: 5, createdAt: 1 };
  await repository.save(0, { ...data(), goals: [mine] }); await render(); await click('Backup and restore');
  await choose(createWorkoutBackup({ ...data(), goals: [{ ...mine, id: 'theirs', weight: 120 }] }, 1000));
  expect(container.textContent).toContain('1 goal skipped: you already have a goal for that exercise.');
});
it('rejects malformed files, and keeps a saved workout that the backup holds differently', async () => {
  await repository.save(0, data()); await render(); await click('Backup and restore');
  const before = store.getState().data, save = vi.spyOn(repository, 'save');
  await choose('{'); expect(container.textContent).toContain('not valid JSON');
  await choose(createWorkoutBackup({ ...data(), history: [workout(99)] }, 1000));
  expect(container.textContent).toMatch(/1 record is different in the backup\. Yours is kept:workout "/);
  expect(container.textContent).toContain('Nothing in this backup can be added. Your saved records are kept.');
  expect(save).not.toHaveBeenCalled(); expect(store.getState().data).toBe(before);
});
it('treats an identical backup as a no-op and lets the user cancel a new preview', async () => {
  await repository.save(0, data()); await render(); await click('Backup and restore'); await choose();
  expect(container.textContent).toContain('already on this device');
  expect([...document.querySelectorAll('button')].some(item => item.textContent === 'Restore additions')).toBe(false);
  await choose(createWorkoutBackup({ ...emptyWorkoutData(), history: [{ ...workout(), id: 'new' }] }, 1000));
  await click('Cancel preview');
  expect(container.textContent).not.toContain('Restore preview');
  expect(store.getState().data.history).toHaveLength(1);
});
it('invalidates a preview on reload even when the revision is unchanged', async () => {
  await render(); await click('Backup and restore'); await choose();
  const revision = store.getState().data.revision;
  await act(async () => { await store.getState().load(); });
  expect(store.getState().data.revision).toBe(revision);
  expect(container.textContent).not.toContain('Restore preview');
  expect([...document.querySelectorAll('button')].some(item => item.textContent === 'Restore additions')).toBe(false);
});
it('keeps a paused active timer when importing an identical active workout plus new history', async () => {
  const active = { ...workout(30, null), id: 'active' };
  await repository.save(0, { ...emptyWorkoutData(), active });
  await render(); await click('Start rest timer'); await click('Pause timer');
  await click('Backup and restore');
  await choose(createWorkoutBackup({ ...data(), active }, 1000)); await click('Restore additions');
  expect(button('Resume timer')).toBeTruthy();
  expect(store.getState().data.active?.id).toBe('active');
});
it('offers recovery after a failed restore without displaying false success', async () => {
  await render(); await click('Backup and restore'); await choose();
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new WorkoutError('storage', 'Save could not be confirmed'));
  await click('Restore additions');
  expect(store.getState().needsReload).toBe(true);
  expect(container.textContent).not.toContain('Backup additions saved');
  await click('Reload saved workouts');
  await choose(); await click('Restore additions');
  expect(store.getState().data.history).toHaveLength(1);
});
it('cancels a pending file read on navigation and ignores its stale result', async () => {
  await render(); await click('Backup and restore');
  vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(() => {});
  const abort = vi.spyOn(AbortController.prototype, 'abort');
  const input = container.querySelector('input[type="file"]')!;
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['{}'], 'pending.json')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(container.textContent).toContain('Reading backup');
  await click('Back to Home');
  expect(abort).toHaveBeenCalledOnce();
  await click('Backup and restore');
  expect(container.textContent).not.toContain('Restore preview');
  expect(container.textContent).not.toContain('Reading backup');
});

it('previews schema6 body and note additions and explains skipped notes', async () => {
  await repository.save(0, { ...data(), exerciseNotes: { Bench: 'Device note' } });
  await render(); await click('Backup and restore');
  await choose(createWorkoutBackup({ ...data(), bodyLog: [{ id: 'body', date: 1000, weight: 80, unit: 'kg' }], exerciseNotes: { Bench: 'Other note', Row: 'Seat 2' } }, 1000));
  expect(container.textContent).toContain('1 body entry to add.');
  expect(container.textContent).toContain('1 exercise note to add.');
  expect(container.textContent).toContain('1 exercise note skipped: you already have a different note for that exercise. Your saved note is kept.');
  await click('Restore additions');
  expect(store.getState().data.bodyLog).toHaveLength(1);
  expect(store.getState().data.exerciseNotes).toEqual({ Bench: 'Device note', Row: 'Seat 2' });
});
it('does not call a skipped goal or note already on this device when nothing can be added', async () => {
  const goal = { id: 'goal', name: 'Bench', unit: 'kg' as const, weight: 100, reps: 5, createdAt: 1 };
  await repository.save(0, { ...data(), goals: [goal], exerciseNotes: { Bench: 'Device note' } });
  await render(); await click('Backup and restore');
  // The backup differs only in a goal for the same exercise and a note for the same name, and both are skipped.
  await choose(createWorkoutBackup({ ...data(), goals: [{ ...goal, id: 'goal2', weight: 90 }], exerciseNotes: { Bench: 'Other note' } }, 1000));
  expect(container.textContent).toContain('1 goal skipped: you already have a goal for that exercise. Your saved goal is kept.');
  expect(container.textContent).toContain('1 exercise note skipped');
  expect(container.textContent).not.toContain('These records are already on this device.');
  expect(container.textContent).toContain('Nothing in this backup can be added. Your saved records are kept.');
  expect([...document.querySelectorAll('button')].some(item => item.textContent === 'Restore additions')).toBe(false);
});
it('says an empty backup has no records to add rather than that they are already here', async () => {
  await render(); await click('Backup and restore');
  await choose(createWorkoutBackup(emptyWorkoutData(), 1000));
  expect(container.textContent).toContain('This backup has no records to add.');
  expect(container.textContent).not.toContain('These records are already on this device.');
  expect([...document.querySelectorAll('button')].some(item => item.textContent === 'Restore additions')).toBe(false);
});
it('opens the CSV importer from Backup and returns to JSON recovery', async () => {
  await render(); await click('Backup and restore'); await click('Import workout CSV');
  expect(container.querySelector('#workout-import-title')?.textContent).toBe('Import workout CSV');
  expect(container.querySelector('#workout-backup-file')).toBeNull();
  await click('Back to backup and restore');
  expect(container.querySelector('h1')?.textContent).toBe('Backup and restore');
  expect(container.querySelector('#workout-backup-file')).not.toBeNull();
});
it('drops a JSON restore preview when opening the separate CSV importer', async () => {
  await render(); await click('Backup and restore'); await choose();
  expect(container.textContent).toContain('Restore preview');
  await click('Import workout CSV'); await click('Back to backup and restore');
  expect(container.textContent).not.toContain('Restore preview');
  expect((await repository.load()).history).toHaveLength(0);
});
it('cancels an importer read when returning to backup without showing a stale preview', async () => {
  await render(); await click('Backup and restore'); await click('Import workout CSV');
  await act(async () => {
    const offset = container.querySelector<HTMLInputElement>('input[type="number"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(offset, '0');
    offset.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const abort = vi.spyOn(FileReader.prototype, 'abort');
  await act(async () => {
    const input = container.querySelector('input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['Date,Exercise'], 'synthetic.csv')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    button('Back to backup and restore').click();
  });
  expect(abort).toHaveBeenCalledTimes(1);
  expect(container.querySelector('h1')?.textContent).toBe('Backup and restore');
  expect(container.textContent).not.toContain('Import preview');
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect((await repository.load()).history).toHaveLength(0);
});
it('shows a failed CSV import save once, in the page alert', async () => {
  await render(); await click('Backup and restore'); await click('Import workout CSV');
  const importer = container.querySelector('section[aria-labelledby="workout-import-title"]')!;
  await act(async () => {
    const unit = importer.querySelector('select')!; unit.value = 'kg'; unit.dispatchEvent(new Event('change', { bubbles: true }));
    const offset = importer.querySelector<HTMLInputElement>('input[type="number"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(offset, '0');
    offset.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const read = FileReader.prototype.readAsArrayBuffer;
  const loaded = new Promise<void>(resolve => {
    vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(function (this: FileReader, file) {
      this.addEventListener('loadend', () => resolve(), { once: true }); read.call(this, file);
    });
  });
  await act(async () => {
    const input = importer.querySelector('input[type="file"]')!;
    const csv = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n2025-01-02 18:00:00,Synthetic upper,45m,Bench Press,1,60,8';
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([csv], 'synthetic.csv')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await loaded;
  });
  await act(async () => importer.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk unavailable'));
  await click('Import additions');
  const message = store.getState().error!;
  expect(message).toContain('could not be confirmed');
  const alerts = [...container.querySelectorAll('[role="alert"]')].filter(alert => alert.textContent?.includes(message));
  // The page alert outside the importer already reports the store failure.
  expect(alerts.filter(alert => !importer.contains(alert))).toHaveLength(1);
  expect(alerts).toHaveLength(1);
  expect((await repository.load()).history).toHaveLength(0);
});
it('gives the backup and CSV file pickers the same 44 px touch target with native semantics', async () => {
  await render(); await click('Backup and restore');
  const backup = container.querySelector<HTMLInputElement>('#workout-backup-file')!;
  // jsdom has no layout, so the 44 px boxes are measured in a browser; min-h-11 is 2.75rem.
  expect(backup.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-h-11', 'file:min-h-11']));
  expect([backup.type, backup.accept, backup.labels?.[0]?.textContent]).toEqual(['file', '.json,application/json', 'Choose backup JSON file']);
  const backupClasses = backup.className;
  await click('Import workout CSV');
  const csv = container.querySelector<HTMLInputElement>('#workout-import-file')!;
  expect(csv.className).toBe(backupClasses);
  expect([csv.type, csv.accept, csv.labels?.[0]?.textContent]).toEqual(['file', '.csv,text/csv', 'Choose workout CSV file']);
});
