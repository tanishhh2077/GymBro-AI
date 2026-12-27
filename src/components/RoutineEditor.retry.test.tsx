import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { RoutineEditor } from './RoutineEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement; let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
beforeEach(async () => {
  repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository); await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(s => { if (!s.busy) { off(); resolve(); } }); });
}
const input = (text: string) => document.getElementById([...container.querySelectorAll('label')].find(l => l.textContent === text)!.htmlFor) as HTMLInputElement;
async function type(el: HTMLInputElement, value: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); });
}
async function save() {
  await act(async () => { container.querySelector<HTMLFormElement>('form[aria-label="Save routine"]')!.requestSubmit(); await idle(); });
}
async function fill(onClose: (saved: boolean) => void) {
  await act(async () => root.render(<RoutineEditor store={store} expectedRevision={store.getState().data.revision} onClose={onClose} />));
  await type(input('Routine name'), 'Pull day'); await type(input('Exercise 1 name'), 'Row');
}
const storedNames = async () => ((await repository.load()).routines ?? []).map(r => r.name);

it('creates a routine once when Save routine is pressed again after an unconfirmed save that landed', async () => {
  const onClose = vi.fn();
  await fill(onClose);
  // The write is stored, but the app hears a failure, as when the commit finishes after the 10 s bound.
  const write = repository.save;
  vi.spyOn(repository, 'save').mockImplementationOnce(async (revision, next) => {
    await write(revision, next);
    throw new WorkoutError('storage', 'The save or read could not be confirmed. Reload saved workouts before trying again.');
  });
  await save();
  expect(onClose).not.toHaveBeenCalled();
  expect(await storedNames()).toEqual(['Pull day']);

  // Reload saved workouts reloads in place, so the editor and its typed plan stay open.
  await act(async () => { await store.getState().load(); });
  expect(input('Routine name').value).toBe('Pull day');
  await save();

  expect(onClose).toHaveBeenCalledWith(true);
  expect(await storedNames()).toEqual(['Pull day']);
});

it('creates two routines with one name from two editor openings', async () => {
  for (let opening = 0; opening < 2; opening++) {
    const onClose = vi.fn();
    await fill(onClose);
    await save();
    expect(onClose).toHaveBeenCalledWith(true);
    await act(async () => root.render(<></>));
  }
  expect(await storedNames()).toEqual(['Pull day', 'Pull day']);
});
