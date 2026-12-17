import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { WorkoutEditor } from './WorkoutEditor';

// Voice control finds a button by the words on it, so a button's accessible name must contain its visible label in
// every state, including the moment a save relabels it.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement; let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
const field = (text: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === text)!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const form = () => container.querySelector<HTMLFormElement>('form[aria-label="Log a set for Bench"]')!;
const submitButton = () => form().querySelector<HTMLButtonElement>('button[type="submit"]')!;
/** The name assistive technology uses: aria-label when present, otherwise the button's own text. */
const nameOf = (button: HTMLButtonElement) => button.getAttribute('aria-label') ?? button.textContent ?? '';
async function settle() { while (store.getState().busy) await act(async () => { await new Promise(resolve => setTimeout(resolve, 1)); }); }
/** Holds the next library save until `release` runs, so the saving state can be inspected. */
function holdNextSave() {
  const save = repository.save;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  vi.spyOn(repository, 'save').mockImplementationOnce(async (revision, next) => { await gate; return save(revision, next); });
  return async () => { await act(async () => { release(); }); await settle(); };
}
beforeEach(async () => {
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), active: { id: 'w', name: 'Synthetic', unit: 'kg', startedAt: 1000, finishedAt: null,
    exercises: [{ id: 'e', name: 'Bench', sets: [] }] } });
  store = createWorkoutStore(repository); await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

it('names the set button by its visible label while logging, saving and editing', async () => {
  expect(nameOf(submitButton())).toBe('Log set');
  await type(field('Reps'), '5'); await type(field('Weight (kg)'), '60');
  const release = holdNextSave();
  await act(async () => { form().requestSubmit(); });
  expect(submitButton().textContent).toBe('Saving…');
  expect(nameOf(submitButton())).toBe('Saving…');
  await release();
  expect(nameOf(submitButton())).toBe('Log set');

  await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Edit set 1 for Bench"]')!.click(); });
  expect(nameOf(submitButton())).toBe('Save set');
  const releaseEdit = holdNextSave();
  await act(async () => { form().requestSubmit(); });
  expect(nameOf(submitButton())).toBe('Saving…');
  await releaseEdit();
  expect(nameOf(submitButton())).toBe('Log set');
});

it('keeps every button in the set form named with its visible words while Repeat last set saves', async () => {
  await type(field('Reps'), '5'); await type(field('Weight (kg)'), '60');
  await act(async () => { form().requestSubmit(); }); await settle();
  const release = holdNextSave();
  await act(async () => { form().querySelector<HTMLButtonElement>('button[aria-label="Repeat last set for Bench"]')!.click(); });
  for (const button of form().querySelectorAll('button')) {
    expect(nameOf(button).toLowerCase()).toContain(button.textContent!.trim().toLowerCase());
  }
  await release();
});

/** Re-renders with an earlier finished Bench workout, so the Previous workout list offers its sets. */
async function withPreviousWorkout() {
  await act(async () => root.unmount());
  const data = await repository.load();
  await repository.save(data.revision, { ...data, history: [{ id: 'old', name: 'Earlier', unit: 'kg', startedAt: 100, finishedAt: 500,
    exercises: [{ id: 'old-e', name: 'Bench', sets: [{ id: 's1', reps: 8, weight: 60 }, { id: 's2', reps: 6, weight: 65 }] }] }] });
  await store.getState().load();
  root = createRoot(container);
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
}

it('names each previous-workout Use values button with its visible words first, then the set it copies', async () => {
  await withPreviousWorkout();
  const buttons = [...container.querySelectorAll<HTMLButtonElement>('details.previous-values button')];
  expect(buttons.map(button => button.textContent)).toEqual(['Use values', 'Use values']);
  expect(buttons.map(nameOf)).toEqual(['Use values from previous set 1 for Bench', 'Use values from previous set 2 for Bench']);
});

it('names every button on the active workout with its visible words', async () => {
  await withPreviousWorkout();
  await type(field('Reps'), '5'); await type(field('Weight (kg)'), '60');
  await act(async () => { form().requestSubmit(); }); await settle();
  for (const summary of container.querySelectorAll('summary')) await act(async () => { summary.click(); });
  // A catalog entry shows its exercise name above a muscle and equipment line; its name carries the exercise name.
  const catalog = [...container.querySelectorAll<HTMLButtonElement>('form[aria-label="Add an exercise"] li button')];
  for (const button of [...container.querySelectorAll('button')].filter(button => !catalog.includes(button))) {
    expect(nameOf(button).toLowerCase()).toContain(button.textContent!.trim().toLowerCase());
  }
});
