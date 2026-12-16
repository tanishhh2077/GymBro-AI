import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useStore } from 'zustand';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { waitUntil } from '@/testWait';
import { DROPPED_COMMA, RETYPED, keys, keysThenSubmit } from '@/testDropped';
import { DROPPED_TEXT } from './useDroppedInput';
import { WorkoutGoals } from './WorkoutGoals';

// A dropped comma turns a 22,5 lb goal into 225 lb; the goal must not save until the weight is retyped.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement; let store: WorkoutStore;
function Harness() {
  const state = useStore(store);
  return <WorkoutGoals data={state.data} store={store} onHistory={() => {}} />;
}
const field = (text: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === text)!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
const alerts = () => [...container.querySelectorAll('[role=alert]')].map(alert => alert.textContent);
const goals = () => store.getState().data.goals ?? [];
async function type(label: string, value: string) {
  await act(async () => {
    const input = field(label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function click(name: string) {
  await act(async () => { [...container.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === name)!.click(); });
}
async function save() {
  await act(async () => { container.querySelector('form')!.requestSubmit(); });
  await waitUntil(() => !store.getState().busy, 'the save settles');
}
beforeEach(async () => {
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory())); await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<Harness />));
  await click('Add goal');
  await type('Exercise name', 'Bench press');
  await type('Goal reps', '5');
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

it('flags a goal weight that dropped a comma and saves nothing until it is retyped', async () => {
  const weight = field('Goal weight (lb)');
  await keys(weight, DROPPED_COMMA);
  expect(weight.value).toBe('225');
  expect(alerts()).toContain(DROPPED_TEXT);
  expect(weight.getAttribute('aria-invalid')).toBe('true');
  expect(weight.getAttribute('aria-describedby')).toBe(container.querySelector('[role=alert]')!.id);
  await save();
  expect(goals()).toEqual([]);
  expect(weight.value).toBe('225');
  expect(field('Exercise name').value).toBe('Bench press');
  expect(alerts()).toContain('Goal not saved. Retype the flagged weight first.');
  expect(document.activeElement).toBe(weight);
  await keys(weight, RETYPED);
  expect(alerts()).not.toContain(DROPPED_TEXT);
  await save();
  expect(goals()).toMatchObject([{ name: 'Bench press', weight: 22.5, reps: 5 }]);
});

it('refuses a dropped comma when Save follows the last key with no timer turn in between', async () => {
  await keysThenSubmit(field('Goal weight (lb)'), DROPPED_COMMA);
  await waitUntil(() => !store.getState().busy, 'the save settles');
  expect(goals()).toEqual([]);
});

it.each([['102.5', [['1', '1'], ['0', '10'], ['2', '102'], ['.', '102'], ['5', '102.5']], 102.5], ['.5', [['.', ''], ['5', '.5']], 0.5],
  ['-22.5', [['-', ''], ['2', '-2'], ['2', '-22'], ['.', '-22'], ['5', '-22.5']], -22.5]] as const)(
  'saves an ordinary typed goal weight %s with no flag', async (_, typed, saved) => {
    // Negative weights are assistance, allowed only for a bodyweight exercise.
    if (saved < 0) await act(async () => { field('Bodyweight exercise').click(); });
    await keys(field(saved < 0 ? 'Added weight (lb)' : 'Goal weight (lb)'), typed);
    expect(alerts()).toEqual([]);
    await save();
    expect(goals()).toMatchObject([{ weight: saved }]);
  });
