import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { waitUntil } from '@/testWait';
import { DROPPED_COMMA, RETYPED, keys, keysThenSubmit } from '@/testDropped';
import { DROPPED_TEXT } from './useDroppedInput';
import { RoutineEditor } from './RoutineEditor';

// A dropped comma turns a 22,5 kg target into 225 kg; the routine must not save until the weight is retyped.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement; let store: WorkoutStore; let close: ReturnType<typeof vi.fn<(saved: boolean) => void>>;
const field = (text: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === text)!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
const weight = (index: number) => field(`Target weight for exercise ${index} (lb)`);
const alerts = () => [...container.querySelectorAll('[role=alert]')].map(alert => alert.textContent);
const routines = () => store.getState().data.routines ?? [];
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
  close = vi.fn<(saved: boolean) => void>();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<RoutineEditor store={store} expectedRevision={0} onClose={close} />));
  await type('Routine name', 'Push');
  await type('Exercise 1 name', 'Bench press');
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

it('flags a target weight that dropped a comma and saves nothing until it is retyped', async () => {
  const target = weight(1);
  await keys(target, DROPPED_COMMA);
  expect(target.value).toBe('225');
  expect(alerts()).toContain(DROPPED_TEXT);
  expect(target.getAttribute('aria-invalid')).toBe('true');
  expect(target.getAttribute('aria-describedby')).toBe(container.querySelector('[role=alert]')!.id);
  await save();
  expect(routines()).toEqual([]);
  expect(close).not.toHaveBeenCalled();
  expect(target.value).toBe('225');
  expect(alerts()).toContain('Routine not saved. Retype the flagged weight first.');
  expect(document.activeElement).toBe(target);
  await keys(target, RETYPED);
  expect(alerts()).not.toContain(DROPPED_TEXT);
  await save();
  expect(close).toHaveBeenCalledWith(true);
  expect(routines()[0].exercises).toMatchObject([{ name: 'Bench press', targetWeight: 22.5 }]);
});

it('refuses a dropped comma when Save follows the last key with no timer turn in between', async () => {
  await keysThenSubmit(weight(1), DROPPED_COMMA);
  await waitUntil(() => !store.getState().busy, 'the save settles');
  expect(routines()).toEqual([]);
});

it('stops refusing once the exercise holding the flagged weight is removed', async () => {
  await click('Add routine exercise');
  await type('Exercise 2 name', 'Squat');
  await keys(weight(2), DROPPED_COMMA);
  expect(alerts()).toContain(DROPPED_TEXT);
  await click('Remove routine exercise 2');
  await save();
  expect(routines()[0].exercises).toMatchObject([{ name: 'Bench press' }]);
});

it.each([['102.5', [['1', '1'], ['0', '10'], ['2', '102'], ['.', '102'], ['5', '102.5']], 102.5], ['.5', [['.', ''], ['5', '.5']], 0.5],
  ['-22.5', [['-', ''], ['2', '-2'], ['2', '-22'], ['.', '-22'], ['5', '-22.5']], -22.5]] as const)(
  'saves an ordinary typed target %s with no flag', async (_, typed, saved) => {
    // Negative targets are assistance, allowed only for a bodyweight exercise.
    if (saved < 0) await act(async () => { field('Bodyweight exercise for exercise 1').click(); });
    const target = saved < 0 ? field('Target added weight for exercise 1 (lb)') : weight(1);
    await keys(target, typed);
    expect(alerts()).toEqual([]);
    await save();
    expect(routines()[0].exercises[0].targetWeight).toBe(saved);
  });
