import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository, type WorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { waitUntil } from '@/testWait';
import { DROPPED_COMMA, RETYPED, keys, keysThenSubmit, type Keystroke } from '@/testDropped';
import type { Workout } from '@/types/workout';
import { DROPPED_TEXT } from './useDroppedInput';
import { REPS_DROPPED_TEXT } from './repsDroppedText';
import { CompletedWorkoutEditor } from './CompletedWorkoutEditor';

// A dropped comma turns a corrected 22,5 kg into 225 kg; the correction must not save until the weight is retyped.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const workout: Workout = { id: 'w', name: 'Upper', unit: 'kg', startedAt: 100, finishedAt: 200,
  exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight: 60 }, { id: 't', reps: 8, weight: 60 }] }] };
let root: Root; let container: HTMLDivElement; let store: WorkoutStore; let repository: WorkoutRepository; let close: ReturnType<typeof vi.fn<() => void>>;
const weight = (set: number) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === `Exercise 1 set ${set} weight (kg)`)!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
const alerts = () => [...container.querySelectorAll('[role=alert]')].map(alert => alert.textContent);
const savedWeights = async () => (await repository.load()).history[0].exercises[0].sets.map(set => set.weight);
async function save() {
  await act(async () => { container.querySelector('form')!.requestSubmit(); });
  await waitUntil(() => !store.getState().busy, 'the save settles');
}
beforeEach(async () => {
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), history: [workout] });
  store = createWorkoutStore(repository); await store.getState().load();
  close = vi.fn<() => void>();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<CompletedWorkoutEditor store={store} workout={workout} expectedRevision={1} onClose={close} />));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

it('flags a corrected weight that dropped a comma and keeps the draft unsaved until it is retyped', async () => {
  const field = weight(2);
  // Select all, then type 22,5 over the saved 60.
  await keys(field, DROPPED_COMMA);
  expect(field.value).toBe('225');
  expect(alerts()).toContain(DROPPED_TEXT);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toContain(container.querySelector(`[role=alert]`)!.id);
  await save();
  expect(close).not.toHaveBeenCalled();
  expect(await savedWeights()).toEqual([60, 60]);
  expect(field.value).toBe('225');
  expect(alerts()).toContain('Corrections not saved. Retype the flagged weight first.');
  expect(document.activeElement).toBe(field);
  // Selecting the whole weight and retyping it withdraws the flag.
  await keys(field, RETYPED);
  expect(alerts()).not.toContain(DROPPED_TEXT);
  expect(field.hasAttribute('aria-invalid')).toBe(false);
  await save();
  expect(close).toHaveBeenCalledTimes(1);
  expect(await savedWeights()).toEqual([60, 22.5]);
});

it('refuses a dropped comma when Save follows the last key with no timer turn in between', async () => {
  await keysThenSubmit(weight(1), DROPPED_COMMA);
  await waitUntil(() => !store.getState().busy, 'the save settles');
  expect(close).not.toHaveBeenCalled();
  expect(await savedWeights()).toEqual([60, 60]);
});

it.each([['102.5', [['1', '1'], ['0', '10'], ['2', '102'], ['.', '102'], ['5', '102.5']]], ['.5', [['.', ''], ['5', '.5']]]] as const)(
  'saves an ordinary typed weight %s with no flag', async (_, typed) => {
    const field = weight(1);
    await keys(field, [['', '']], 'deleteContentBackward');
    await keys(field, typed);
    expect(alerts()).toEqual([]);
    await save();
    expect(close).toHaveBeenCalledTimes(1);
  });

// Chromium drops the comma or space of a rep range "8,12" and keeps 812, which passes the 1000-rep limit.
const REPS_DROPPED: readonly Keystroke[] = [['8', '8'], [',', null], ['1', '81'], ['2', '812']];
const REPS_RETYPED: readonly Keystroke[] = [['1', '1'], ['0', '10']];
const reps = (set: number) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === `Exercise 1 set ${set} reps`)!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
const savedReps = async () => (await repository.load()).history[0].exercises[0].sets.map(set => set.reps);

it('flags corrected reps that dropped a character and keeps the draft unsaved until they are retyped', async () => {
  const field = reps(2);
  // Select all, then type "8,12" over the saved 8.
  await keys(field, REPS_DROPPED);
  expect(field.value).toBe('812');
  expect(alerts()).toContain(REPS_DROPPED_TEXT);
  expect(alerts()).not.toContain(DROPPED_TEXT);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toBe(container.querySelector('[role=alert]')!.id);
  await save();
  expect(close).not.toHaveBeenCalled();
  expect(await savedReps()).toEqual([8, 8]);
  expect(alerts()).toContain('Corrections not saved. Retype the flagged reps first.');
  expect(document.activeElement).toBe(field);
  await keys(field, REPS_RETYPED);
  expect(alerts()).not.toContain(REPS_DROPPED_TEXT);
  expect(field.hasAttribute('aria-invalid')).toBe(false);
  await save();
  expect(close).toHaveBeenCalledTimes(1);
  expect(await savedReps()).toEqual([8, 10]);
});

it('refuses dropped reps when Save follows the last key with no timer turn in between', async () => {
  await keysThenSubmit(reps(1), REPS_DROPPED);
  await waitUntil(() => !store.getState().busy, 'the save settles');
  expect(close).not.toHaveBeenCalled();
  expect(await savedReps()).toEqual([8, 8]);
});

it('focuses the first flagged field in screen order and keeps the weight wording for a weight', async () => {
  await keys(weight(1), DROPPED_COMMA);
  await keys(reps(2), REPS_DROPPED);
  await save();
  expect(alerts()).toContain('Corrections not saved. Retype the flagged weight first.');
  expect(document.activeElement).toBe(weight(1));
  await keys(weight(1), RETYPED);
  await save();
  expect(alerts()).toContain('Corrections not saved. Retype the flagged reps first.');
  expect(document.activeElement).toBe(reps(2));
});
