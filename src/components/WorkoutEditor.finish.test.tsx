import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { createUnsavedChanges, UnsavedChangesContext } from './unsavedChanges';
import { WorkoutEditor } from './WorkoutEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
let now: number;
const onFinished = vi.fn();

beforeEach(async () => {
  onFinished.mockReset();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), active: {
    id: 'w1', name: 'Upper', unit: 'kg', startedAt: 1000, finishedAt: null,
    exercises: [
      { id: 'e1', name: 'Bench press', sets: [{ id: 's1', reps: 5, weight: 60 }] },
      { id: 'e2', name: 'Curl', sets: [] },
    ],
  } });
  now = 2000;
  store = createWorkoutStore(repository, { id: () => "new-set", now: () => now });
  await store.getState().load();
  await act(async () => root.render(<UnsavedChangesContext.Provider value={createUnsavedChanges()}>
    <WorkoutEditor store={store} onFinished={onFinished} />
  </UnsavedChangesContext.Provider>));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

const button = (name: string) => [...container.querySelectorAll('button')].find(el => el.textContent?.trim() === name);
async function settle() {
  for (let i = 0; i < 200 && store.getState().busy; i++) {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  }
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
}

it('explains next to Finish which exercises have no sets, instead of failing silently off screen', async () => {
  await act(async () => { button('Finish workout')!.click(); });
  await settle();
  const finish = button('Finish workout')!;
  const message = finish.parentElement!.querySelector('[role="alert"]');
  expect(message?.textContent).toContain('Curl has no logged sets');
  expect(store.getState().data.active).not.toBeNull();
  expect(onFinished).not.toHaveBeenCalled();
});

it('removes the empty exercises and finishes in one tap when the user asks', async () => {
  await act(async () => { button('Finish workout')!.click(); });
  await settle();
  await act(async () => { button('Remove empty exercise and finish')!.click(); });
  await settle();
  expect(store.getState().data.active).toBeNull();
  expect(store.getState().data.history[0].exercises.map(e => e.name)).toEqual(['Bench press']);
  expect(onFinished).toHaveBeenCalledWith('w1');
});

it('withdraws the empty-exercise warning once a set is logged, keeping the new set saved', async () => {
  await act(async () => { button('Finish workout')!.click(); });
  await settle();
  expect(container.textContent).toContain('Curl has no logged sets');
  await act(async () => { await store.getState().addSet('e2', 8, 12); });
  // The warning described the workout before this save; it must not keep claiming Curl is empty.
  expect(container.textContent).not.toContain('Curl has no logged sets');
  expect(button('Remove empty exercise and finish')).toBeUndefined();
  expect(button('Finish workout')!.parentElement!.querySelector('[role="alert"]')).toBeNull();
  expect(store.getState().data.active?.exercises.find(e => e.id === 'e2')?.sets).toEqual([{ id: 'new-set', reps: 8, weight: 12 }]);
  expect(onFinished).not.toHaveBeenCalled();
  await act(async () => { button('Finish workout')!.click(); }); await settle();
  expect(store.getState().data.history[0].exercises).toHaveLength(2);
});

it('asks again about newly typed input when the cleanup action would finish the workout', async () => {
  await act(async () => { button('Finish workout')!.click(); });
  const note = container.querySelector<HTMLTextAreaElement>('textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(note, 'keep this unsaved note');
    note.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const before = store.getState().data;
  await act(async () => { button('Remove empty exercise and finish')!.click(); }); await settle();
  expect(confirm).toHaveBeenCalledWith('Discard unsaved changes?');
  expect(store.getState().data).toBe(before);
  expect(note.value).toBe('keep this unsaved note');
  expect(onFinished).not.toHaveBeenCalled();
});

it('does not remove an empty exercise when finishing fails clock validation', async () => {
  await act(async () => { button('Finish workout')!.click(); });
  const before = store.getState().data; now = 999;
  await act(async () => { button('Remove empty exercise and finish')!.click(); }); await settle();
  expect(store.getState().data).toEqual(before);
  // App's page alert shows the store error; App.workout-flow checks it appears exactly once.
  expect(store.getState().error).toContain('device clock');
  expect(onFinished).not.toHaveBeenCalled();
});

it('keeps distinct child identities when workout state changes', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  await act(async () => { await store.getState().addSet('e2', 8, 12); });
  expect(error.mock.calls.some(args => args.join(' ').includes('same key'))).toBe(false);
  expect(container.querySelector('section[aria-label="Bench press"]')).not.toBeNull();
  expect(container.querySelector('form[aria-label="Active workout note"]')).not.toBeNull();
});

// Discard keeps this editor on screen and swaps in the start form, so App's view-change focus never runs.
it('focuses the Start a workout heading after Discard workout instead of dropping focus to the page', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await act(async () => { const discard = button('Discard workout')!; discard.focus(); discard.click(); });
  await settle();
  expect(store.getState().data.active).toBeNull();
  expect(document.activeElement?.tagName).toBe('H1');
  expect(document.activeElement?.textContent).toBe('Start a workout');
});

it('leaves focus alone when a failed Discard is followed by the workout ending some other way', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new WorkoutError('validation', 'Not saved'));
  await act(async () => { const discard = button('Discard workout')!; discard.focus(); discard.click(); });
  await settle();
  expect(store.getState().data.active).not.toBeNull();
  const outside = document.createElement('button'); document.body.append(outside); outside.focus();
  await act(async () => { await store.getState().discardWorkout(); });
  expect(container.querySelector('h1')?.textContent).toBe('Start a workout');
  expect(document.activeElement).toBe(outside);
  outside.remove();
});
