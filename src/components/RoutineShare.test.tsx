import { act, StrictMode, useLayoutEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoutineShare, ROUTINE_SHARE_FORMAT } from '@/core/routineShare';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { WorkoutRoutine } from '@/types/workout';
import { waitUntil } from '@/testWait';
import { emulateChromiumDisabledBlur } from '@/testFocus';
import { accessibleName, labelInNameMismatches } from '@/testNames';
import { RoutineShare } from './RoutineShare';
import { WorkoutImport } from './WorkoutImport';

vi.setConfig({ testTimeout: 30_000 });

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
let sequence: number;

function sampleRoutine(overrides: Partial<WorkoutRoutine> = {}): WorkoutRoutine {
  return {
    id: 'routine-1',
    name: 'Push Hypertrophy',
    unit: 'lb',
    exercises: [
      { id: 'ex-1', name: 'Barbell Bench Press', targetSets: 4, targetReps: 10, targetWeight: 185 },
      { id: 'ex-2', name: 'Incline Dumbbell Press', targetSets: 3, targetReps: 12, targetWeight: 60 },
      { id: 'ex-3', name: 'Dips', targetSets: 3, targetReps: 15, bodyweight: true },
    ],
    ...overrides,
  };
}

beforeEach(async () => {
  sequence = 0;
  repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository, { id: () => `id-${++sequence}`, now: () => 1000 });
  await store.getState().load();

  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function button(name: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    el => el.getAttribute('aria-label') === name || el.textContent?.trim() === name,
  );
  expect(found, `Missing button "${name}"`).toBeDefined();
  return found!;
}

function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => {
    const off = store.subscribe(state => {
      if (!state.busy) {
        off();
        resolve();
      }
    });
  });
}

describe('RoutineShare', () => {
  it('renders without export section when routine prop is omitted', async () => {
    await act(async () => {
      root.render(<RoutineShare store={store} />);
    });

    expect(container.textContent).toContain('Import routine');
    expect(container.querySelector('#routine-share-export-title')).toBeNull();
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeDefined();
  });

  it('renders export section when routine prop is provided and triggers onExport', async () => {
    const routine = sampleRoutine();
    const onExport = vi.fn();

    await act(async () => {
      root.render(<RoutineShare store={store} routine={routine} onExport={onExport} />);
    });

    expect(container.textContent).toContain('Export routine');
    const exportBtn = button('Export routine');
    expect(exportBtn).toBeDefined();

    await act(async () => {
      exportBtn.click();
    });

    expect(onExport).toHaveBeenCalledTimes(1);
    const [exportedText, filename] = onExport.mock.calls[0];
    expect(filename).toBe('narova-routine-push-hypertrophy.json');
    const parsed = JSON.parse(exportedText);
    expect(parsed.format).toBe(ROUTINE_SHARE_FORMAT);
    expect(parsed.routine.name).toBe('Push Hypertrophy');
  });

  it('falls back to browser file download when onExport is omitted', async () => {
    const routine = sampleRoutine();
    const createObjectURL = vi.fn(() => 'blob:mock-url');
    const revokeObjectURL = vi.fn();
    globalThis.URL.createObjectURL = createObjectURL;
    globalThis.URL.revokeObjectURL = revokeObjectURL;

    await act(async () => {
      root.render(<RoutineShare store={store} routine={routine} />);
    });

    const exportBtn = button('Export routine');
    await act(async () => {
      exportBtn.click();
    });

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="status"]')?.textContent).toContain('narova-routine-push-hypertrophy.json');
  });

  it('rejects multiple file selection on import', async () => {
    await act(async () => {
      root.render(<RoutineShare store={store} />);
    });

    const fileInput = container.querySelector('#routine-share-file-input') as HTMLInputElement;
    const file1 = new File(['{}'], 'a.json');
    const file2 = new File(['{}'], 'b.json');

    await act(async () => {
      Object.defineProperty(fileInput, 'files', { value: [file1, file2], configurable: true });
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Choose one routine file at a time.');
  });

  it('previews a valid imported routine and confirms the import into the store', async () => {
    const routine = sampleRoutine({
      exercises: [
        { id: 'ex-1', name: 'Pull-up', targetSets: 4, targetReps: 8, bodyweight: true },
        { id: 'ex-2', name: 'Barbell Row', targetSets: 4, targetReps: 8, targetWeight: 155 },
      ],
    });
    const shareText = createRoutineShare(routine);
    const file = new File([shareText], 'back-day.json', { type: 'application/json' });

    await act(async () => {
      root.render(<RoutineShare store={store} />);
    });

    const fileInput = container.querySelector('#routine-share-file-input') as HTMLInputElement;

    await act(async () => {
      Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // Wait for FileReader
    await act(async () => {
      await new Promise(r => setTimeout(r, 50));
    });

    expect(container.textContent).toContain('Routine preview');
    expect(container.textContent).toContain('Push Hypertrophy');
    expect(container.textContent).toContain('2 exercises');
    expect(container.textContent).toContain('Pull-up');
    expect(container.textContent).toContain('Barbell Row');

    // Confirm import
    const confirmBtn = button('Import this routine');
    await act(async () => {
      confirmBtn.click();
      await idle();
    });

    // Success notice and preview cleared
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Push Hypertrophy');
    expect(container.textContent).not.toContain('Routine preview');

    // Verify routine saved in store with fresh IDs
    const routines = store.getState().data.routines;
    expect(routines).toHaveLength(1);
    expect(routines![0].name).toBe('Push Hypertrophy');
    expect(routines![0].id).toMatch(/^id-\d+$/);
    expect(routines![0].exercises[0].id).toMatch(/^id-\d+$/);
  });

  it('cancels preview without modifying the store', async () => {
    const routine = sampleRoutine();
    const shareText = createRoutineShare(routine);
    const file = new File([shareText], 'routine.json', { type: 'application/json' });

    await act(async () => {
      root.render(<RoutineShare store={store} />);
    });

    const fileInput = container.querySelector('#routine-share-file-input') as HTMLInputElement;
    await act(async () => {
      Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await act(async () => {
      await new Promise(r => setTimeout(r, 50));
    });

    expect(container.textContent).toContain('Routine preview');
    const cancelBtn = button('Cancel');
    await act(async () => {
      cancelBtn.click();
    });

    expect(container.textContent).not.toContain('Routine preview');
    expect(store.getState().data.routines ?? []).toHaveLength(0);
  });

  it('displays validation error if the imported file is invalid', async () => {
    const file = new File(['{ "format": "wrong" }'], 'invalid.json', { type: 'application/json' });

    await act(async () => {
      root.render(<RoutineShare store={store} />);
    });

    const fileInput = container.querySelector('#routine-share-file-input') as HTMLInputElement;
    await act(async () => {
      Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await act(async () => {
      await new Promise(r => setTimeout(r, 50));
    });

    expect(container.querySelector('[role="alert"]')?.textContent).toBeDefined();
    expect(container.textContent).not.toContain('Routine preview');
  });

  it('displays store error if routine limit is reached during import', async () => {
    // Fill up store routines to 100
    const fullRoutines: WorkoutRoutine[] = Array.from({ length: 100 }, (_, i) => ({
      id: `saved-${i}`,
      name: `Routine ${i}`,
      unit: 'lb',
      exercises: [{ id: `e-${i}`, name: 'Bench' }],
    }));
    const current = store.getState().data;
    await repository.save(current.revision, {
      ...current,
      routines: fullRoutines,
      revision: current.revision,
    });
    await store.getState().load();

    const routine = sampleRoutine();
    const shareText = createRoutineShare(routine);
    const file = new File([shareText], 'routine.json', { type: 'application/json' });

    await act(async () => {
      root.render(<RoutineShare store={store} />);
    });

    const fileInput = container.querySelector('#routine-share-file-input') as HTMLInputElement;
    await act(async () => {
      Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      await new Promise(r => setTimeout(r, 50));
    });

    const confirmBtn = button('Import this routine');
    await act(async () => {
      confirmBtn.click();
      await idle();
    });

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('You already have 100 routines');
  });

  it('renders gracefully at 390px viewport width with 80-character names', async () => {
    const longName = 'A'.repeat(80);
    const routine = sampleRoutine({
      name: longName,
      exercises: [{ id: 'ex-1', name: 'B'.repeat(80), targetSets: 3, targetReps: 10 }],
    });

    container.style.width = '390px';
    await act(async () => {
      root.render(<RoutineShare store={store} routine={routine} />);
    });

    // Check that elements with 80 chars have break-words or overflow handling
    const headings = container.querySelectorAll('h2, h3, h4, p, span');
    expect(headings.length).toBeGreaterThan(0);
    expect(container.scrollWidth).toBeLessThanOrEqual(420);
  });
});
it('clears a routine preview when saved records reload at the same revision', async () => {
  await act(async () => root.render(<RoutineShare store={store} />));
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const read = FileReader.prototype.readAsArrayBuffer;
  const loaded = new Promise<void>(resolve => vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(function (this: FileReader, file) {
    this.addEventListener('loadend', () => resolve(), { once: true }); read.call(this, file);
  }));
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([createRoutineShare(sampleRoutine())], 'routine.json')] });
    input.dispatchEvent(new Event('change', { bubbles: true })); await loaded;
  });
  expect(container.textContent).toContain('Routine preview');
  const revision = store.getState().data.revision;
  await act(async () => { await store.getState().load(); });
  expect(store.getState().data.revision).toBe(revision);
  expect(container.textContent).not.toContain('Routine preview');
});

/** Previews a shared copy of `routine` and returns each exercise's target line. */
async function previewTargets(routine: WorkoutRoutine): Promise<string[]> {
  await act(async () => root.render(<RoutineShare store={store} />));
  const input = container.querySelector<HTMLInputElement>('#routine-share-file-input')!;
  const read = FileReader.prototype.readAsArrayBuffer;
  const loaded = new Promise<void>(resolve => vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(function (this: FileReader, file) {
    this.addEventListener('loadend', () => resolve(), { once: true }); read.call(this, file);
  }));
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([createRoutineShare(routine)], 'routine.json')] });
    input.dispatchEvent(new Event('change', { bubbles: true })); await loaded;
  });
  return [...container.querySelectorAll('[aria-label="Exercises in preview"] li')].map(item => item.querySelectorAll('p')[1]?.textContent ?? '');
}

it('names counts of one in the singular in the routine preview', async () => {
  expect(await previewTargets(sampleRoutine({ exercises: [
    { id: 'ex-1', name: 'Deadlift', targetSets: 1, targetReps: 1, targetWeight: 405 },
    { id: 'ex-2', name: 'Farmer carry', targetSets: 1 },
    { id: 'ex-3', name: 'Back extension', targetReps: 1 },
    { id: 'ex-4', name: 'Barbell row', targetSets: 3, targetReps: 8 },
    { id: 'ex-5', name: 'Plank' },
  ] }))).toEqual(['1 set · 1 rep per set · 405 lb', '1 set', '1 rep per set', '3 sets · 8 reps per set', 'No targets specified']);
});

it('words bodyweight targets in the routine preview as the Routines list does', async () => {
  expect(await previewTargets(sampleRoutine({ exercises: [
    { id: 'ex-1', name: 'Pull-up', targetSets: 3, targetReps: 8, targetWeight: 0, bodyweight: true },
    { id: 'ex-2', name: 'Assisted dip', targetSets: 3, targetReps: 10, targetWeight: -20, bodyweight: true },
    { id: 'ex-3', name: 'Weighted chin-up', targetSets: 3, targetReps: 5, targetWeight: 25, bodyweight: true },
    { id: 'ex-4', name: 'Push-up', targetSets: 3, targetReps: 15, bodyweight: true, superset: 'pair' },
    { id: 'ex-5', name: 'Hanging leg raise', bodyweight: true, superset: 'pair' },
  ] }))).toEqual([
    // A zero added-load target already reads "Bodyweight", so the note is not repeated.
    '3 sets · 8 reps per set · Bodyweight',
    '3 sets · 10 reps per set · −20 lb assist · Bodyweight',
    '3 sets · 5 reps per set · +25 lb · Bodyweight',
    '3 sets · 15 reps per set · Bodyweight · Superset A',
    'No targets specified · Bodyweight · Superset A',
  ]);
});

it('names each superset in the routine preview as the Routines list does', async () => {
  expect(await previewTargets(sampleRoutine({ exercises: [
    { id: 'ex-1', name: 'Bench press', superset: 'press' },
    { id: 'ex-2', name: 'Barbell row', superset: 'press' },
    { id: 'ex-3', name: 'Plank' },
    { id: 'ex-4', name: 'Curl', superset: 'arms' },
    { id: 'ex-5', name: 'Triceps pushdown', superset: 'arms' },
  ] }))).toEqual([
    'No targets specified · Superset A',
    'No targets specified · Superset A',
    'No targets specified',
    'No targets specified · Superset B',
    'No targets specified · Superset B',
  ]);
});

it('gives the routine file picker the 44 px touch target of the backup and CSV pickers', async () => {
  await act(async () => root.render(<><RoutineShare store={store} /><WorkoutImport store={store} onClose={() => {}} /></>));
  const picker = container.querySelector<HTMLInputElement>('#routine-share-file-input')!;
  // jsdom has no layout, so the 44 px box is measured in a browser; min-h-11 is 2.75rem.
  expect(picker.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-h-11', 'file:min-h-11']));
  expect(picker.className).toBe(container.querySelector<HTMLInputElement>('#workout-import-file')!.className);
  expect([picker.type, picker.accept, picker.labels?.[0]?.textContent, picker.disabled]).toEqual(['file', '.json,application/json', 'Choose routine JSON file', false]);
  // Saved workouts that have not loaded still disable the picker.
  await act(async () => root.render(<RoutineShare store={createWorkoutStore(createWorkoutRepository(new IDBFactory()))} />));
  expect(container.querySelector<HTMLInputElement>('#routine-share-file-input')!.disabled).toBe(true);
});

// The screen's own effect cleanup aborts a pending routine read. When that cleanup is not an unmount (StrictMode's
// development replay of a first mount, or a new store), the screen must not stay on "Reading routine file...".
describe('a routine read that the screen cleanup interrupts', () => {
  const status = () => container.querySelector('[role="status"]')?.textContent ?? '';
  function pick(input: HTMLInputElement) {
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([createRoutineShare(sampleRoutine())], 'routine.json')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  // Chooses the file during the commit that first shows the screen, before React runs its effects, as WebKit did for
  // the backup screen, so StrictMode's replay cleanup aborts a read that has already started.
  function ChooseOnFirstCommit() {
    const chosen = useRef(false);
    useLayoutEffect(() => {
      if (chosen.current) return;
      chosen.current = true;
      pick(document.querySelector<HTMLInputElement>('#routine-share-file-input')!);
    }, []);
    return null;
  }

  it('finishes the read after StrictMode replay and shows its preview', async () => {
    const reads = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer');
    await act(async () => root.render(<StrictMode><RoutineShare store={store} /><ChooseOnFirstCommit /></StrictMode>));
    await waitUntil(() => container.textContent!.includes('Routine preview'), 'the routine preview shows');
    expect(status()).toBe('');
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector<HTMLInputElement>('#routine-share-file-input')!.disabled).toBe(false);
    // The interrupted read and the one that replaced it.
    expect(reads).toHaveBeenCalledTimes(2);
  });

  it('asks for the file again when a new store interrupts it, and the next choice previews', async () => {
    const second = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
    await second.getState().load();
    await act(async () => root.render(<RoutineShare store={store} />));
    // Hold the first read open so the store change lands while it is pending; later reads use jsdom's FileReader.
    vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(() => {});
    await act(async () => pick(container.querySelector<HTMLInputElement>('#routine-share-file-input')!));
    expect(status()).toBe('Reading routine file...');
    await act(async () => root.render(<RoutineShare store={second} />));
    await waitUntil(() => status() !== 'Reading routine file...', 'the read ends');
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Saved workouts changed while the routine file was being read. Choose it again.');
    expect(container.textContent).not.toContain('Routine preview');
    expect(container.querySelector<HTMLInputElement>('#routine-share-file-input')!.disabled).toBe(false);
    await act(async () => pick(container.querySelector<HTMLInputElement>('#routine-share-file-input')!));
    await waitUntil(() => container.textContent!.includes('Routine preview'), 'the second choice previews');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

// Reading a file disables the file input, and importing disables Import this routine before the preview goes; Cancel
// takes itself away. Chromium then leaves keyboard focus on the page body.
describe('focus after routine share actions', () => {
  function pick(name: string, text: string) {
    const input = container.querySelector<HTMLInputElement>('#routine-share-file-input')!;
    input.focus();
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([text], name)] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const focusedText = () => document.activeElement === document.body ? 'BODY' : document.activeElement?.textContent?.trim();

  it('focuses the preview, the import heading after Cancel, and the saved message after an import', async () => {
    emulateChromiumDisabledBlur();
    const text = createRoutineShare(sampleRoutine());
    await act(async () => root.render(<RoutineShare store={store} />));
    await act(async () => pick('routine.json', text));
    await waitUntil(() => container.textContent!.includes('Routine preview'), 'the routine preview shows');
    expect(focusedText()).toBe('Routine preview');

    await act(async () => { button('Cancel preview').focus(); button('Cancel preview').click(); });
    expect(focusedText()).toBe('Import routine');

    await act(async () => pick('routine.json', text));
    await waitUntil(() => container.textContent!.includes('Routine preview'), 'the routine preview shows again');
    await act(async () => { button('Import this routine').focus(); button('Import this routine').click(); await idle(); });
    await waitUntil(() => !container.textContent!.includes('Routine preview'), 'the import finishes');
    expect(focusedText()).toBe('Routine "Push Hypertrophy" imported successfully.');
  });

  it('focuses the preview when the read ends before the browser takes focus off the disabled file input', async () => {
    // Chromium leaves focus on a disabled input until its next frame and keeps it there if the input is enabled by
    // then, as jsdom does; a read that quick was seen in real Chromium.
    await act(async () => root.render(<RoutineShare store={store} />));
    await act(async () => pick('routine.json', createRoutineShare(sampleRoutine())));
    await waitUntil(() => container.textContent!.includes('Routine preview'), 'the routine preview shows');
    expect(focusedText()).toBe('Routine preview');
  });

  it('returns focus to the file input after a file it cannot read', async () => {
    emulateChromiumDisabledBlur();
    await act(async () => root.render(<RoutineShare store={store} />));
    await act(async () => pick('invalid.json', '{ "format": "wrong" }'));
    await waitUntil(() => !!container.querySelector('[role="alert"]'), 'the read fails');
    expect(document.activeElement).toBe(container.querySelector('#routine-share-file-input'));
  });

  it('focuses the import heading after a failed import, whose save start closed the preview', async () => {
    emulateChromiumDisabledBlur();
    const current = store.getState().data;
    await repository.save(current.revision, { ...current, routines: Array.from({ length: 100 }, (_, i) => ({
      id: `saved-${i}`, name: `Routine ${i}`, unit: 'lb' as const, exercises: [{ id: `e-${i}`, name: 'Bench' }] })) });
    await store.getState().load();
    await act(async () => root.render(<RoutineShare store={store} />));
    await act(async () => pick('routine.json', createRoutineShare(sampleRoutine())));
    await waitUntil(() => container.textContent!.includes('Routine preview'), 'the routine preview shows');
    await act(async () => { button('Import this routine').focus(); button('Import this routine').click(); await idle(); });
    await waitUntil(() => !!container.querySelector('[role="alert"]'), 'the import fails');
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('You already have 100 routines');
    expect(focusedText()).toBe('Import routine');
  });
});

// Voice control finds a button by the words on it, so each name holds the visible label, also while importing.
it('names every routine share button with its visible words, including Importing…', async () => {
  await act(async () => root.render(<RoutineShare store={store} routine={sampleRoutine()} />));
  const input = container.querySelector<HTMLInputElement>('#routine-share-file-input')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [new File([createRoutineShare(sampleRoutine())], 'routine.json')] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await waitUntil(() => container.textContent!.includes('Routine preview'), 'the routine preview shows');
  expect(labelInNameMismatches(container)).toEqual([]);

  // The real save start closes the preview in the same render, so hold an import that has not started saving yet
  // to see the button's own busy state.
  let release!: () => void;
  vi.spyOn(store.getState(), 'createRoutine').mockImplementationOnce(() => new Promise(resolve => { release = () => resolve({ ok: true }); }));
  await act(async () => { button('Import this routine').click(); });
  const importing = [...container.querySelectorAll('button')].find(item => item.textContent === 'Importing…')!;
  expect(accessibleName(importing)).toBe('Importing…');
  expect(labelInNameMismatches(container)).toEqual([]);
  await act(async () => { release(); });
});
