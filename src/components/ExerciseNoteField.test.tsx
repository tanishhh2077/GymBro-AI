import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { UnsavedChangesContext, createUnsavedChanges, useConfirmLeave, type UnsavedChanges } from './unsavedChanges';
import { ExerciseNoteField } from './ExerciseNoteField';

vi.setConfig({ testTimeout: 30_000 });

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
let unsaved: UnsavedChanges;

beforeEach(() => {
  repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  unsaved = createUnsavedChanges();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => {
    const unsubscribe = store.subscribe(state => {
      if (!state.busy) {
        unsubscribe();
        resolve();
      }
    });
  });
}

async function render(name: string, initialNotes?: Record<string, string>) {
  if (initialNotes) {
    await repository.save(0, { ...emptyWorkoutData(), exerciseNotes: initialNotes });
  }
  await store.getState().load();
  await act(async () => {
    root.render(
      <UnsavedChangesContext.Provider value={unsaved}>
        <ExerciseNoteField store={store} name={name} />
      </UnsavedChangesContext.Provider>
    );
  });
}

function textarea(): HTMLTextAreaElement {
  const el = container.querySelector('textarea');
  if (!el) throw new Error('Missing textarea');
  return el;
}

function button(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    item => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === label
  );
  if (!found) throw new Error(`Missing button "${label}"`);
  return found;
}

async function typeNote(value: string) {
  const el = textarea();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submitForm() {
  await act(async () => {
    container.querySelector<HTMLFormElement>('form')!.requestSubmit();
    await idle();
  });
}

describe('ExerciseNoteField', () => {
  it('starts collapsed by default and shows whether a note is present', async () => {
    await render('Bench press');
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details?.open).toBe(false);

    const summary = container.querySelector('summary');
    expect(summary).not.toBeNull();
    expect(summary?.textContent).toContain('Exercise note');
    expect(summary?.textContent?.toLowerCase()).toMatch(/(none|no note|empty)/);
  });

  it('previews existing saved note for exact exercise name when collapsed and truncates long previews', async () => {
    const longNote = 'A very long exercise note exceeding forty characters in length for testing preview truncation.';
    await render('Bench press', { 'Bench press': longNote });
    const summary = container.querySelector('summary');
    expect(summary?.textContent).toContain('Exercise note');
    expect(summary?.textContent).toContain(longNote.slice(0, 37) + '...');

    // Case sensitivity / exact name matching check
    await act(async () => {
      root.render(
        <UnsavedChangesContext.Provider value={unsaved}>
          <ExerciseNoteField store={store} name="bench press" />
        </UnsavedChangesContext.Provider>
      );
    });
    const summary2 = container.querySelector('summary');
    expect(summary2?.textContent?.toLowerCase()).toMatch(/(none|no note|empty)/);
  });

  it('shows textarea with character counter (max 500) and accessible controls', async () => {
    await render('Squat', { Squat: 'Keep chest up.' });
    const ta = textarea();
    expect(ta.value).toBe('Keep chest up.');
    expect(ta.maxLength).toBe(500);

    const label = container.querySelector('label[for="' + ta.id + '"]');
    expect(label).not.toBeNull();
    expect(label?.textContent).toContain('Exercise note');

    const counter = container.querySelector(`[id="${ta.id}-count"]`);
    expect(counter).not.toBeNull();
    expect(counter?.textContent).toContain('14 / 500 characters');

    const saveBtn = button('Save note');
    expect(saveBtn).not.toBeNull();
  });

  it('saves a new exercise note to the store and updates status', async () => {
    await render('Deadlift');
    expect(textarea().value).toBe('');

    await typeNote('Drive through midfoot.');
    expect(textarea().value).toBe('Drive through midfoot.');
    expect(container.textContent).toContain('22 / 500 characters');

    await submitForm();

    expect(store.getState().data.exerciseNotes).toEqual({
      Deadlift: 'Drive through midfoot.',
    });
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Note saved.');
    expect(container.querySelector('summary')?.textContent).toContain('Drive through midfoot.');
  });

  // A screen reader announces a status region when its text changes, not when the region is inserted with its text.
  it('says each save in a region that was already beside Save note', async () => {
    await render('Deadlift');
    const region = container.querySelector('[role="status"]')!;
    expect(region.textContent).toBe('');
    expect(region.className).toBe('sr-only');
    await typeNote('Drive through midfoot.');
    await submitForm();
    expect(container.querySelector('[role="status"]')).toBe(region);
    expect(region.textContent).toBe('Note saved.');
    expect(region.className).toBe('text-sm text-accent');
    await typeNote('Drive through the floor.');
    expect(region.textContent).toBe('');
    await submitForm();
    expect(container.querySelector('[role="status"]')).toBe(region);
    expect(region.textContent).toBe('Note saved.');
  });

  it('removes note when blank or whitespace is saved', async () => {
    await render('Overhead press', { 'Overhead press': 'Brace core.' });
    expect(textarea().value).toBe('Brace core.');

    await typeNote('   ');
    await submitForm();

    expect(store.getState().data.exerciseNotes).toEqual({});
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Note removed.');
    expect(container.querySelector('summary')?.textContent?.toLowerCase()).toMatch(/(none|no note|empty)/);
  });

  it('preserves multi-line notes with newlines and tabs', async () => {
    await render('Barbell Row');
    const multiLine = 'First cue.\nSecond cue.\n\tIndented third cue.';
    await typeNote(multiLine);
    await submitForm();

    expect(store.getState().data.exerciseNotes?.['Barbell Row']).toBe(multiLine);
    expect(textarea().value).toBe(multiLine);
  });

  it('handles revision conflict ("Exercise notes changed..."), keeps draft and provides Load current note button', async () => {
    await render('Pull-up', { 'Pull-up': 'Initial cue.' });
    expect(textarea().value).toBe('Initial cue.');

    // User types an unsaved draft
    await typeNote('My custom draft.');

    // Another note field for Pull-up (the exercise added twice) saves this note in the background
    await act(async () => {
      await store.getState().setExerciseNote('Pull-up', 'Changed elsewhere.');
    });

    // Saving now triggers revision mismatch error
    await submitForm();

    // Draft is kept intact
    expect(textarea().value).toBe('My custom draft.');

    // App's page alert shows the store error (App.store-errors checks it appears once); the field explains the draft
    expect(store.getState().error).toContain('Exercise notes changed');
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('Your typed note is kept above.');

    // "Load current note" button is available
    const loadBtn = button('Load current note');
    expect(loadBtn).not.toBeNull();

    // In the background, Pull-up was updated by someone else
    await act(async () => {
      await store.getState().setExerciseNote('Pull-up', 'Updated from remote.');
    });

    // Clicking "Load current note" loads the current saved note and clears conflict
    await act(async () => {
      loadBtn.click();
    });

    expect(textarea().value).toBe('Updated from remote.');
    expect(container.querySelector('[role="alert"]')).toBeNull();

    // Now editing and saving works without conflict
    await typeNote('Updated from remote with personal addition.');
    await submitForm();
    expect(store.getState().data.exerciseNotes?.['Pull-up']).toBe('Updated from remote with personal addition.');
  });

  it('registers unsaved draft with UnsavedChangesContext and unregisters when saved or reverted', async () => {
    await render('Bench press', { 'Bench press': 'Saved cue.' });
    expect(unsaved.forms.size).toBe(0);

    // Typing sets dirty state
    await typeNote('Saved cue edited.');
    expect(unsaved.forms.size).toBe(1);

    // Saving clears dirty state
    await submitForm();
    expect(unsaved.forms.size).toBe(0);

    // Typing again sets dirty state
    await typeNote('Another edit.');
    expect(unsaved.forms.size).toBe(1);

    // Reverting to saved text clears dirty state
    await typeNote('Saved cue edited.');
    expect(unsaved.forms.size).toBe(0);
  });

  it('resets draft when the exercise name prop changes', async () => {
    await render('Exercise A', { 'Exercise A': 'Cue A.', 'Exercise B': 'Cue B.' });
    expect(textarea().value).toBe('Cue A.');

    await act(async () => {
      root.render(
        <UnsavedChangesContext.Provider value={unsaved}>
          <ExerciseNoteField store={store} name="Exercise B" />
        </UnsavedChangesContext.Provider>
      );
    });

    expect(textarea().value).toBe('Cue B.');
    expect(container.querySelector('summary')?.textContent).toContain('Cue B.');
  });

  it('disables controls when the store is busy', async () => {
    await render('Bench press');
    const fieldset = container.querySelector('fieldset');
    expect(fieldset?.disabled).toBe(false);

    // Set busy state on the store
    await act(async () => {
      store.setState({ busy: true });
    });

    expect(fieldset?.disabled).toBe(true);
  });

  it('does not overflow at 390px with an 80-character exercise name', async () => {
    const longName = 'A'.repeat(80);
    const wrapper = document.createElement('div');
    wrapper.style.width = '390px';
    container.append(wrapper);

    await render(longName, { [longName]: 'Cue for very long exercise name.' });

    const summary = container.querySelector('summary');
    expect(summary).not.toBeNull();
    expect(summary?.className).toContain('break-words');
  });
});

it.each([undefined, { 'Bench press': 'Old cue', Row: 'Keep this note' }])('saves a draft after sets are logged when the saved notes are unchanged (%s)', async initialNotes => {
  await render('Bench press', initialNotes); await typeNote('My typed cue');
  await act(async () => {
    await store.getState().startWorkout('Synthetic', 'kg');
    await store.getState().addExercise('Bench press');
    await store.getState().addSet(store.getState().data.active!.exercises[0].id, 5, 60);
  });
  expect(textarea().value).toBe('My typed cue'); expect(unsaved.forms.size).toBe(1);
  await submitForm();
  expect(store.getState().data.exerciseNotes?.['Bench press']).toBe('My typed cue');
  expect(store.getState().data.active!.exercises[0].sets[0]).toMatchObject({ reps: 5, weight: 60 });
  if (initialNotes) expect(store.getState().data.exerciseNotes?.Row).toBe('Keep this note');
  expect(container.querySelector('[role="alert"]')).toBeNull(); expect(unsaved.forms.size).toBe(0);
});

it('keeps its draft and the remote note when another tab changes the repository', async () => {
  await render('Bench press', { 'Bench press': 'Old cue' }); await typeNote('My typed cue');
  const other = createWorkoutStore(repository); await other.getState().load();
  await other.getState().setExerciseNote('Bench press', 'Changed in other tab');
  await submitForm();
  expect(textarea().value).toBe('My typed cue');
  expect(store.getState().needsReload).toBe(true);
  expect((await repository.load()).exerciseNotes?.['Bench press']).toBe('Changed in other tab');
});

it('accepts unchanged notes after reload even when their key order changes', async () => {
  await render('Bench press', { 'Bench press': 'Old cue', Row: 'Keep row' }); await typeNote('My typed cue');
  const data = await repository.load();
  await repository.save(data.revision, { ...data, exerciseNotes: { Row: 'Keep row', 'Bench press': 'Old cue' } });
  await act(async () => { await store.getState().load(); });
  await submitForm();
  expect((await repository.load()).exerciseNotes).toEqual({ Row: 'Keep row', 'Bench press': 'My typed cue' });
});

it('still rejects a note change after following an unrelated workout save', async () => {
  await render('Bench press', { 'Bench press': 'Old cue' }); await typeNote('My typed cue');
  await act(async () => { await store.getState().startWorkout('Synthetic', 'kg'); });
  await act(async () => { await store.getState().setExerciseNote('Bench press', 'New saved cue'); });
  await submitForm();
  expect((await repository.load()).exerciseNotes?.['Bench press']).toBe('New saved cue');
  expect(textarea().value).toBe('My typed cue');
  expect(store.getState().error).toContain('Exercise notes changed');
  expect(container.textContent).toContain('Your typed note is kept above.');
});

it('makes leave actions elsewhere ask only while a typed note is unsaved', async () => {
  // Finish and screen changes ask through useConfirmLeave, which reads what useUnsavedChanges registered.
  let confirmLeave = () => true;
  function LeaveProbe() { confirmLeave = useConfirmLeave(); return null; }
  await store.getState().load();
  await act(async () => root.render(<UnsavedChangesContext.Provider value={unsaved}>
    <ExerciseNoteField store={store} name="Bench press" /><LeaveProbe /></UnsavedChangesContext.Provider>));
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  expect(confirmLeave()).toBe(true);
  await typeNote('My typed cue');
  expect(confirm).not.toHaveBeenCalled();
  expect(confirmLeave()).toBe(false); expect(confirm).toHaveBeenCalledWith('Discard unsaved changes?');
  await submitForm(); confirm.mockClear();
  expect(confirmLeave()).toBe(true); expect(confirm).not.toHaveBeenCalled();
});

it('keeps a refusal beside the note when the store sets no page alert for it', async () => {
  await render('Bench press'); await typeNote('My typed cue');
  // A save still running elsewhere makes the store refuse without setting its page error.
  await act(async () => { store.setState({ busy: true }); });
  await act(async () => {
    container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  expect(store.getState().error).toBeNull();
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('Wait for the current save or load to finish.');
  expect(textarea().value).toBe('My typed cue');
});

it('saves a typed note after another exercise\'s note is saved, since this note did not change', async () => {
  // A workout shows one note field per exercise: Row's note saved there must not trap Bench press's typed draft, where
  // Load current note would be the only way out and would replace the draft with the same old note.
  await render('Bench press', { 'Bench press': 'Old cue' }); await typeNote('My typed cue');
  await act(async () => { await store.getState().setExerciseNote('Row', 'Squeeze at the top'); });
  await submitForm();
  expect((await repository.load()).exerciseNotes).toEqual({ 'Bench press': 'My typed cue', Row: 'Squeeze at the top' });
  expect(store.getState().error).toBeNull();
  expect(container.textContent).not.toContain('Your typed note is kept above.');
  expect(unsaved.forms.size).toBe(0);
});
