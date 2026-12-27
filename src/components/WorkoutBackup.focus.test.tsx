import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutBackup } from '@/core/workoutBackup';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { emulateChromiumDisabledBlur } from '@/testFocus';
import { WorkoutBackup } from './WorkoutBackup';
// Loaded on demand by the screen; importing it here lets the tests wait on rendering, not on loading.
import './WorkoutImport';

// Restoring or importing disables the pressed button (Chromium then drops focus to the page, emulated here) and
// the preview holding it goes as the save starts. Cancel and the importer's open and back buttons also take
// themselves away. Nothing brings focus back unless the screen places it.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
const backup = (id: string) => createWorkoutBackup({ ...emptyWorkoutData(), history: [{ id, name: 'Synthetic upper', unit: 'kg',
  startedAt: 1, finishedAt: 2, exercises: [{ id: 'e', name: 'Bench', sets: [{ id: 's', reps: 5, weight: 20 }] }] }] }, 1000);
const csv = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n2025-01-02 18:00:00,Synthetic import,45m,Bench Press,1,60,8';

beforeEach(async () => {
  repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<WorkoutBackup store={store} onHome={() => {}} />));
  emulateChromiumDisabledBlur();
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

function button(name: string) {
  const found = [...container.querySelectorAll('button')].find(el => el.textContent?.trim() === name);
  if (!found) throw new Error(`Missing button ${name}`); return found;
}
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(state => { if (!state.busy) { off(); resolve(); } }); });
}
async function settle() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); }
// Focus first, as a keyboard user's Enter would; leaving act() after the click renders the saving state on its own.
async function press(name: string) {
  await act(async () => { const target = button(name); target.focus(); target.click(); });
  await act(idle);
  await settle();
}
async function choose(contents: string, name: string) {
  const input = container.querySelector('input[type="file"]')!;
  const read = FileReader.prototype.readAsArrayBuffer;
  const loaded = new Promise<void>(resolve => {
    vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(function (this: FileReader, file) {
      this.addEventListener('loadend', () => resolve(), { once: true }); read.call(this, file);
    });
  });
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([contents], name)] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await loaded;
  });
  await settle();
}
async function field(selector: string, value: string) {
  await act(async () => {
    const element = container.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}
function focused() {
  const element = document.activeElement!;
  if (element === document.body) return 'BODY';
  return `${element.tagName}${element.getAttribute('role') ? `[${element.getAttribute('role')}]` : ''} ${element.textContent?.trim()}`;
}
async function openImporter() {
  await press('Import workout CSV');
  for (let tries = 0; tries < 20 && !container.querySelector('#workout-import-title'); tries++) await settle();
}

// The picker returns focus to the file field, and the status region goes from "Reading" to empty, so nothing said the
// preview had appeared, and on a phone it opened below the screen's bottom edge.
it('focuses the preview heading when a chosen backup or CSV is ready to review', async () => {
  container.querySelector<HTMLInputElement>('#workout-backup-file')!.focus();
  await choose(backup('restored'), 'synthetic-backup.json');
  expect(focused()).toBe('H2 Restore preview');
  await openImporter();
  await field('select[aria-label="Strong file weight unit"]', 'kg');
  await field('input[aria-label="Source UTC offset in minutes"]', '0');
  container.querySelector<HTMLInputElement>('#workout-import-file')!.focus();
  await choose(csv, 'synthetic.csv');
  expect(focused()).toBe('H2 Import preview');
});

// A large file can take a while to read, and the other controls stay usable meanwhile.
async function chooseHeld(contents: string, name: string, during: () => void) {
  const input = container.querySelector('input[type="file"]')!;
  const read = FileReader.prototype.readAsArrayBuffer;
  let release = () => {};
  const loaded = new Promise<void>(resolve => {
    vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(function (this: FileReader, file) {
      this.addEventListener('loadend', () => resolve(), { once: true });
      release = () => read.call(this, file);
    });
  });
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([contents], name)] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => during());
  await act(async () => { release(); await loaded; });
  await settle();
}
it('leaves focus where the person moved it while the file was read', async () => {
  container.querySelector<HTMLInputElement>('#workout-backup-file')!.focus();
  await chooseHeld(backup('restored'), 'synthetic-backup.json', () => button('Back to Workout').focus());
  expect(container.textContent).toContain('Restore preview');
  expect(focused()).toBe('BUTTON Back to Workout');
  await openImporter();
  await field('select[aria-label="Strong file weight unit"]', 'kg');
  await field('input[aria-label="Source UTC offset in minutes"]', '0');
  container.querySelector<HTMLInputElement>('#workout-import-file')!.focus();
  const unit = container.querySelector<HTMLSelectElement>('select[aria-label="Strong file weight unit"]')!;
  await chooseHeld(csv, 'synthetic.csv', () => unit.focus());
  expect(container.textContent).toContain('Import preview');
  expect(document.activeElement).toBe(unit);
});

// Saved records changing (another screen's save, or a reload) take the preview away, and with it a focused heading.
it('moves focus to the section heading when a change of saved records closes a focused preview', async () => {
  container.querySelector<HTMLInputElement>('#workout-backup-file')!.focus();
  await choose(backup('restored'), 'synthetic-backup.json');
  expect(focused()).toBe('H2 Restore preview');
  await act(async () => { await store.getState().startWorkout('Synthetic push', 'kg'); });
  expect(container.textContent).not.toContain('Restore preview');
  expect(focused()).toBe('H2 Restore from a file');
  await act(async () => { await store.getState().discardWorkout(); });
  await openImporter();
  await field('select[aria-label="Strong file weight unit"]', 'kg');
  await field('input[aria-label="Source UTC offset in minutes"]', '0');
  container.querySelector<HTMLInputElement>('#workout-import-file')!.focus();
  await choose(csv, 'synthetic.csv');
  // A control inside the preview, not only its heading.
  await act(async () => button('Cancel import preview').focus());
  await act(async () => { await store.getState().startWorkout('Synthetic push', 'kg'); });
  expect(container.textContent).not.toContain('Import preview');
  expect(focused()).toBe('H1 Import workout CSV');
});

it('leaves focus on the file field when the chosen file is refused', async () => {
  container.querySelector<HTMLInputElement>('#workout-backup-file')!.focus();
  await choose('{', 'synthetic-backup.json');
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('not valid JSON');
  expect(document.activeElement?.id).toBe('workout-backup-file');
});

it('focuses the restore section heading after Cancel preview', async () => {
  await choose(backup('restored'), 'synthetic-backup.json');
  await press('Cancel preview');
  expect(container.textContent).not.toContain('Restore preview');
  expect(focused()).toBe('H2 Restore from a file');
});

it('focuses the saved message after Restore additions, or the restore heading when the restore fails', async () => {
  await choose(backup('restored'), 'synthetic-backup.json');
  await press('Restore additions');
  expect(store.getState().data.history).toHaveLength(1);
  expect(focused()).toBe('P[status] Backup additions saved on this device.');
  await choose(backup('second'), 'synthetic-backup.json');
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new WorkoutError('validation', 'Synthetic failure.'));
  await press('Restore additions');
  expect(store.getState().data.history).toHaveLength(1);
  expect(focused()).toBe('H2 Restore from a file');
});

it('focuses the importer heading when it opens, and Import workout CSV again after Back', async () => {
  await openImporter();
  expect(focused()).toBe('H1 Import workout CSV');
  await press('Back to backup and restore');
  expect(focused()).toBe('BUTTON Import workout CSV');
});

it('focuses the importer heading after Cancel import preview, and the saved message after Import additions', async () => {
  await openImporter();
  await field('select[aria-label="Strong file weight unit"]', 'kg');
  await field('input[aria-label="Source UTC offset in minutes"]', '0');
  await choose(csv, 'synthetic.csv');
  await press('Cancel import preview');
  expect(container.textContent).not.toContain('Import preview');
  expect(focused()).toBe('H1 Import workout CSV');
  await choose(csv, 'synthetic.csv');
  await act(async () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await press('Import additions');
  expect(store.getState().data.history).toHaveLength(1);
  expect(focused()).toBe('P[status] Imported workout additions saved on this device.');
});

// Empty and on screen, the notice still took the screen's 24 px gap below the restore section.
it('keeps the empty notice out of the layout and says the saved message in the same region', async () => {
  const region = container.querySelector('[role="status"][tabindex]')!;
  expect(region.textContent).toBe('');
  expect(region.className).toBe('sr-only');
  await choose(backup('restored'), 'synthetic-backup.json');
  await press('Restore additions');
  expect(container.querySelector('[role="status"][tabindex]')).toBe(region);
  expect(region.textContent).toBe('Backup additions saved on this device.');
  expect(region.className).toBe('text-sm text-accent outline-none');
});
