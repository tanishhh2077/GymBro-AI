import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { createUnsavedChanges, UnsavedChangesContext, type UnsavedChanges } from './unsavedChanges';
import { WorkoutEditor } from './WorkoutEditor';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let repository: ReturnType<typeof createWorkoutRepository>;
let root: Root; let container: HTMLDivElement; let store: WorkoutStore; let unsaved: UnsavedChanges;
const button = (name: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === name)!;
async function click(el: HTMLElement) { await act(async () => { el.click(); }); }
async function kind(value: string) {
  const field = [...container.querySelectorAll('label')].find(l => l.textContent === 'Set type')!.control as HTMLSelectElement;
  await act(async () => { field.value = value; field.dispatchEvent(new Event('change', { bubbles: true })); });
}
beforeEach(async () => {
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), active: { id: 'w', name: 'Synthetic', unit: 'kg', startedAt: 1000, finishedAt: null,
    exercises: [{ id: 'e', name: 'Bench', sets: [{ id: 's1', reps: 5, weight: 60 }, { id: 's2', reps: 8, weight: 20, kind: 'warmup' }] }] } });
  store = createWorkoutStore(repository); await store.getState().load(); unsaved = createUnsavedChanges();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<UnsavedChangesContext.Provider value={unsaved}><WorkoutEditor store={store} onFinished={() => {}} /></UnsavedChangesContext.Provider>));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

it('guards a type-only edit before switching sets or cancelling', async () => {
  await click(container.querySelector<HTMLButtonElement>('button[aria-label="Edit set 1 for Bench"]')!);
  expect(unsaved.forms.size).toBe(0); await kind('warmup');
  expect(unsaved.forms.size).toBe(1);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await click(container.querySelector<HTMLButtonElement>('button[aria-label="Edit set 2 for Bench"]')!);
  expect(confirm).toHaveBeenCalledWith('Discard unsaved changes?');
  expect(container.querySelector<HTMLInputElement>('input[type="number"]')!.value).toBe('5');
  await click(button('Cancel edit'));
  expect(button('Save set')).toBeDefined();
  expect(store.getState().data.active!.exercises[0].sets[0].kind).toBeUndefined();
});

it('clears the type-only dirty flag after saving and after an explicit discard', async () => {
  await click(container.querySelector<HTMLButtonElement>('button[aria-label="Edit set 1 for Bench"]')!);
  await kind('warmup');
  await act(async () => {
    container.querySelector<HTMLFormElement>('form[aria-label="Log a set for Bench"]')!.requestSubmit();
    while (store.getState().busy) await new Promise(resolve => setTimeout(resolve, 1));
  });
  expect(store.getState().data.active!.exercises[0].sets[0].kind).toBe('warmup');
  expect(unsaved.forms.size).toBe(0);
  await click(container.querySelector<HTMLButtonElement>('button[aria-label="Edit set 1 for Bench"]')!);
  await kind('regular'); expect(unsaved.forms.size).toBe(1);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  await click(button('Cancel edit'));
  expect(confirm).toHaveBeenCalledWith('Discard unsaved changes?');
  expect(unsaved.forms.size).toBe(0);
  expect(store.getState().data.active!.exercises[0].sets[0].kind).toBe('warmup');
});

it('drops a discarded edit from the entry instead of offering it as a new set', async () => {
  await click(container.querySelector<HTMLButtonElement>('button[aria-label="Edit set 1 for Bench"]')!);
  const weight = [...container.querySelectorAll('label')].find(l => l.textContent === 'Weight (kg)')!.control as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(weight, '600');
    weight.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await kind('warmup');
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await click(button('Cancel edit'));
  // The typed 600 was discarded, so the entry shows the set's own values, not a ready-to-log 600 kg.
  expect(weight.value).toBe('60');
  const type = [...container.querySelectorAll('label')].find(l => l.textContent === 'Set type')!.control as HTMLSelectElement;
  expect(type.value).toBe('regular');
  expect(button('Log set')).toBeDefined();
  expect(unsaved.forms.size).toBe(0);
});

it('tracks and clears a new-entry type change when reverted', async () => {
  await kind('warmup'); expect(unsaved.forms.size).toBe(1);
  await kind('regular'); expect(unsaved.forms.size).toBe(0);
});

async function exerciseName(value: string) {
  const input = container.querySelector<HTMLInputElement>('#exercise-name')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('guards a typed exercise name before finish and clears the guard when reverted', async () => {
  await exerciseName('Custom curl'); expect(unsaved.forms.size).toBe(1);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await click(button('Finish workout'));
  expect(confirm).toHaveBeenCalledWith('Discard unsaved changes?');
  expect(store.getState().data.active).not.toBeNull();
  expect(container.querySelector<HTMLInputElement>('#exercise-name')!.value).toBe('Custom curl');
  await exerciseName(''); expect(unsaved.forms.size).toBe(0);
});

it('keeps failed exercise entry dirty and clears it only after a successful add', async () => {
  await exerciseName('Custom curl');
  const save = vi.spyOn(repository, 'save').mockRejectedValueOnce(new WorkoutError('storage', 'Try again'));
  const submit = async () => act(async () => {
    container.querySelector<HTMLFormElement>('form[aria-label="Add an exercise"]')!.requestSubmit();
    while (store.getState().busy) await new Promise(resolve => setTimeout(resolve, 1));
  });
  await submit(); expect(unsaved.forms.size).toBe(1);
  expect(container.querySelector<HTMLInputElement>('#exercise-name')!.value).toBe('Custom curl');
  save.mockRestore(); await act(async () => { await store.getState().load(); }); await submit();
  expect(store.getState().data.active!.exercises.at(-1)?.name).toBe('Custom curl');
  expect(container.querySelector<HTMLInputElement>('#exercise-name')!.value).toBe('');
  expect(unsaved.forms.size).toBe(0);
});

it('fills tiny saved weights in ordinary decimals for Edit set and Use values, and saves an edit back unchanged', async () => {
  await act(async () => root.unmount());
  const data = await repository.load();
  await repository.save(data.revision, { ...data,
    active: { ...data.active!, exercises: [{ id: 'e', name: 'Bench', sets: [{ id: 's1', reps: 5, weight: 1e-7 }] }] },
    history: [{ id: 'old', name: 'Earlier', unit: 'kg', startedAt: 100, finishedAt: 500,
      exercises: [{ id: 'old-e', name: 'Bench', sets: [{ id: 'p1', reps: 8, weight: 2.5e-8 }] }] }] });
  await store.getState().load();
  root = createRoot(container);
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
  const weight = () => [...container.querySelectorAll('label')].find(l => l.textContent === 'Weight (kg)')!.control as HTMLInputElement;

  // String() writes "1e-7" and "2.5e-8", which read as codes and invite a "correction".
  await click(container.querySelector<HTMLButtonElement>('button[aria-label="Edit set 1 for Bench"]')!);
  expect(weight().value).toBe('0.0000001');
  await act(async () => {
    container.querySelector<HTMLFormElement>('form[aria-label="Log a set for Bench"]')!.requestSubmit();
    while (store.getState().busy) await new Promise(resolve => setTimeout(resolve, 1));
  });
  expect((await repository.load()).active!.exercises[0].sets[0].weight).toBe(1e-7);

  await click(container.querySelector<HTMLButtonElement>('details.previous-values button')!);
  expect(weight().value).toBe('0.000000025');
});
