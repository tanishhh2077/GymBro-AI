import { showFullForm } from './testNavigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import App from './App';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
beforeEach(async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  repository = createWorkoutRepository(new IDBFactory());
  let sequence = 0;
  store = createWorkoutStore(repository, { id: () => `product-${++sequence}`, now: () => 1000 });
  await store.getState().load();
  await store.getState().startWorkout('Upper body', 'kg');
  await store.getState().addExercise('Bench press');
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<App workouts={store} />));
  await idle();
  await showFullForm();
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });
function button(name: string) {
  const result = [...host.querySelectorAll<HTMLButtonElement>('button')].find(element =>
    (element.getAttribute('aria-label') ?? element.textContent?.trim()) === name);
  if (!result) throw new Error(`Missing ${name}`);
  return result;
}
const form = () => host.querySelector<HTMLFormElement>('form[aria-label="Log a set for Bench press"]')!;
function input(label: string) {
  const target = [...form().querySelectorAll('label')].find(element => element.textContent === label)!;
  return document.getElementById(target.htmlFor) as HTMLInputElement;
}
async function fill(label: string, value: string) {
  const target = input(label);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(target, value);
    target.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function idle() {
  for (let i = 0; i < 20 && store.getState().busy; i++) await act(async () => new Promise(resolve => setTimeout(resolve, 0)));
}

it('confirms a set beside its entry only after persistence succeeds, without reopening numeric entry', async () => {
  await fill('Reps', '8'); await fill('Weight (kg)', '60'); input('Reps').focus();
  const save = repository.save.bind(repository);
  let release!: () => void;
  vi.spyOn(repository, 'save').mockImplementationOnce(async (...args) => {
    await new Promise<void>(resolve => { release = resolve; });
    return save(...args);
  });
  await act(async () => form().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  try {
    expect(form().textContent).toContain('Saving');
    expect(form().querySelector('[role="status"]')?.textContent ?? '').not.toContain('saved');
    expect(store.getState().data.active!.exercises[0].sets).toHaveLength(0);
  } finally { await act(async () => { release(); }); await idle(); }
  expect(form().querySelector('[role="status"]')?.textContent).toContain('8 reps');
  expect(form().querySelector('[role="status"]')?.textContent).toContain('60 kg');
  expect((await repository.load()).active!.exercises[0].sets).toHaveLength(1);
  expect(document.activeElement).not.toBe(input('Reps'));
  expect(input('Reps').value).toBe('8');
});

it('keeps failed entries and explains the failure beside the action without claiming a save', async () => {
  await fill('Reps', '8'); await fill('Weight (kg)', '60');
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('Storage unavailable'));
  await act(async () => form().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await idle();
  expect(form().querySelector('[role="alert"]')?.textContent).toBeTruthy();
  expect(form().querySelector('[role="status"]')?.textContent ?? '').not.toContain('saved');
  expect(input('Reps').value).toBe('8'); expect(input('Weight (kg)').value).toBe('60');
  expect(store.getState().data.active!.exercises[0].sets).toHaveLength(0);
});

it('puts the entry ahead of the logged-set ledger as the session grows', async () => {
  const exercise = store.getState().data.active!.exercises[0];
  await act(async () => { for (let i = 0; i < 5; i++) await store.getState().addSet(exercise.id, 8, 60); });
  const ledger = host.querySelector('table')!;
  expect(form().compareDocumentPosition(ledger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('takes editing a saved ledger row back to its entry fields', async () => {
  const exercise = store.getState().data.active!.exercises[0];
  await act(async () => { for (let i = 0; i < 5; i++) await store.getState().addSet(exercise.id, i + 5, 60); });
  await act(async () => button('Edit set 5 for Bench press').click());
  expect(input('Reps').value).toBe('9');
  expect(document.activeElement).toBe(input('Reps'));
  expect(button('Save set')).toBeTruthy();
});
