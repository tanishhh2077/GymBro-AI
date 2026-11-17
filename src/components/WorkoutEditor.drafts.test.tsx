import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { createUnsavedChanges, UnsavedChangesContext, type UnsavedChanges } from './unsavedChanges';
import { WorkoutEditor } from './WorkoutEditor';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement; let store: WorkoutStore; let unsaved: UnsavedChanges;
const button = (name: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === name)!;
async function click(el: HTMLElement) { await act(async () => { el.click(); }); }
async function kind(value: string) {
  const field = [...container.querySelectorAll('label')].find(l => l.textContent === 'Set type')!.control as HTMLSelectElement;
  await act(async () => { field.value = value; field.dispatchEvent(new Event('change', { bubbles: true })); });
}
beforeEach(async () => {
  const repository = createWorkoutRepository(new IDBFactory());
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

it('tracks and clears a new-entry type change when reverted', async () => {
  await kind('warmup'); expect(unsaved.forms.size).toBe(1);
  await kind('regular'); expect(unsaved.forms.size).toBe(0);
});
