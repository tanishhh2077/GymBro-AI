import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { WorkoutEditor } from './WorkoutEditor';
import { RoutineEditor } from './RoutineEditor';
import { durationText } from './trainingDetailText';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, container: HTMLDivElement, store: WorkoutStore;
beforeEach(async () => {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  await store.getState().load();
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
const settle = () => act(async () => { do { await new Promise(done => setTimeout(done, 5)); } while (store.getState().busy); });
const byLabel = (text: string) => {
  const label = [...container.querySelectorAll('label')].find(item => item.textContent!.trim() === text)!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
it('says a time the way a person would', () => {
  expect([45, 60, 90, 3600].map(durationText)).toEqual(['45 sec', '1 min', '1 min 30 sec', '60 min']);
});
it('logs a plank in seconds and closes the choice once a set is logged', async () => {
  await store.getState().startWorkout('Core', 'kg'); await store.getState().addExercise('Plank');
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
  await act(async () => byLabel('Timed hold').click()); await settle();
  await type(byLabel('Seconds'), '90'); await type(byLabel('Weight (kg)'), '0');
  await act(async () => byLabel('Seconds').form!.requestSubmit()); await settle();
  expect(store.getState().data.active!.exercises[0].sets[0]).toMatchObject({ seconds: 90 });
  expect(container.querySelector('.set-table')!.textContent).toContain('1 min 30 sec');
  expect(byLabel('Timed hold').disabled).toBe(true);
});
it('keeps a time target when a routine is edited', async () => {
  await store.getState().createRoutine({ name: 'Core', unit: 'kg', exercises: [{ name: 'Plank', timed: true, targetSets: 3, targetSeconds: 60 }] });
  const data = store.getState().data;
  await act(async () => root.render(<RoutineEditor store={store} routine={data.routines![0]} expectedRevision={data.revision} onClose={() => {}} />));
  expect(byLabel('Target seconds for exercise 1').value).toBe('60');
  await type(byLabel('Target seconds for exercise 1'), '75');
  await act(async () => container.querySelector('form')!.requestSubmit()); await settle();
  expect(store.getState().data.routines![0].exercises[0]).toMatchObject({ timed: true, targetSets: 3, targetSeconds: 75 });
});
