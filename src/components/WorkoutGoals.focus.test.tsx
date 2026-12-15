import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useStore } from 'zustand';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { WorkoutGoal } from '@/types/workout';
import { emulateChromiumDisabledBlur } from '@/testFocus';
import { WorkoutProgress } from './WorkoutProgress';

// Opening the goal form removes every goal's Edit and Delete buttons and Add goal, and closing it creates them again,
// so the button that was pressed is gone. Saves also disable the form first (emulated here), so Chromium leaves focus
// on the page body unless this screen places it.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
const goal = (id: string, name: string, createdAt: number): WorkoutGoal => ({ id, name, unit: 'lb', weight: 200, reps: 5, createdAt });

function Harness() {
  const state = useStore(store);
  return <WorkoutProgress data={state.data} available={state.loaded && !state.needsReload} store={store}
    onHome={() => {}} onWorkout={() => {}} onHistory={() => {}} />;
}
beforeEach(async () => {
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), goals: [goal('g1', 'Bench press', 1), goal('g2', 'Back squat', 2), goal('g3', 'Deadlift', 3)] });
  store = createWorkoutStore(repository);
  await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<Harness />));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  emulateChromiumDisabledBlur();
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

function button(name: string) {
  const found = [...container.querySelectorAll('button')].find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === name);
  if (!found) throw new Error(`Missing button ${name}`); return found;
}
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(state => { if (!state.busy) { off(); resolve(); } }); });
}
// Focus first, as a keyboard user's Enter would; leaving act() after the click renders the saving state on its own.
async function press(name: string) {
  await act(async () => { const target = button(name); target.focus(); target.click(); });
  await act(idle);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
}
async function fill(label: string, value: string) {
  const input = document.getElementById([...container.querySelectorAll('label')].find(el => el.textContent?.trim() === label)!.htmlFor) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function focused() {
  const element = document.activeElement!;
  if (element === document.body) return 'BODY';
  return `${element.tagName} ${element.getAttribute('aria-label') ?? element.textContent?.trim()}`;
}

it('returns focus to the goal\'s new Edit button after its edit is saved or cancelled', async () => {
  await press('Edit goal for Back squat (lb)');
  await fill('Goal reps', '6');
  await press('Save goal');
  expect(store.getState().data.goals!.find(g => g.id === 'g2')!.reps).toBe(6);
  expect(focused()).toBe('BUTTON Edit goal for Back squat (lb)');
  await press('Edit goal for Back squat (lb)');
  await press('Cancel');
  expect(focused()).toBe('BUTTON Edit goal for Back squat (lb)');
});

it('focuses Add goal after a new goal is saved or cancelled', async () => {
  await press('Add goal');
  await fill('Exercise name', 'Overhead press');
  await fill('Goal weight (lb)', '135');
  await fill('Goal reps', '5');
  await press('Save goal');
  expect(store.getState().data.goals).toHaveLength(4);
  expect(focused()).toBe('BUTTON Add goal');
  await press('Add goal');
  await press('Cancel');
  expect(focused()).toBe('BUTTON Add goal');
});

it('focuses the goal now in the deleted one\'s place, the one before it, or the Goals heading once none is left', async () => {
  await press('Delete goal for Back squat (lb)');
  expect(store.getState().data.goals).toHaveLength(2);
  expect(focused()).toBe('ARTICLE Goal for Deadlift (lb)');
  await press('Delete goal for Deadlift (lb)');
  expect(focused()).toBe('ARTICLE Goal for Bench press (lb)');
  await press('Delete goal for Bench press (lb)');
  expect(focused()).toBe('H2 Goals');
});

it('keeps focus on Delete when the delete fails', async () => {
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new WorkoutError('validation', 'Synthetic failure.'));
  await press('Delete goal for Back squat (lb)');
  expect(store.getState().data.goals).toHaveLength(3);
  expect(focused()).toBe('BUTTON Delete goal for Back squat (lb)');
});

it('announces a second deletion by clearing the message while the delete is saved', async () => {
  await press('Delete goal for Back squat (lb)');
  const region = [...container.querySelectorAll('h2')].find(el => el.textContent === 'Goals')!.closest('section')!.querySelector('[role="status"]')!;
  expect(region.textContent).toBe('Goal deleted.');
  let release!: () => void;
  const save = repository.save.bind(repository);
  vi.spyOn(repository, 'save').mockImplementationOnce(async (...args) => { await new Promise<void>(resolve => { release = resolve; }); return save(...args); });
  await act(async () => { const target = button('Delete goal for Deadlift (lb)'); target.focus(); target.click(); });
  expect(region.textContent).toBe('');
  await act(async () => { release(); await idle(); });
  expect(region.isConnected).toBe(true);
  expect(region.textContent).toBe('Goal deleted.');
});
