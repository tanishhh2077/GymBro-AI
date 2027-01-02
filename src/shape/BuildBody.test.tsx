import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import App from '@/App';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore } from '@/store/useWorkoutStore';
import { settleLoadingScreen } from '@/testNavigation';
import type { WorkoutStore } from '@/store/useWorkoutStore';

// jsdom draws no 3D figure; the figure itself is tested in src/body3d and tests/browser/build-your-body.spec.ts.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, store: WorkoutStore;
beforeEach(() => { localStorage.clear(); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); });

const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
async function open(about?: object) {
  const repository = createWorkoutRepository(new IDBFactory()); await repository.save(0, emptyWorkoutData());
  store = createWorkoutStore(repository);
  await act(async () => root.render(<App workouts={store} />));
  for (let i = 0; i < 200 && !store.getState().loaded; i++) await settle();
  if (about) await act(async () => { await store.getState().savePersonalDetails(about); });
  await press('Settings', 'Build your body');
}
async function press(...names: string[]) {
  for (const name of names) {
    const target = [...document.querySelectorAll<HTMLButtonElement>('button')].filter(item => (item.getAttribute('aria-label') ?? item.textContent!).trim().startsWith(name)).at(-1);
    if (!target) throw new Error(`Missing ${name}`);
    await act(async () => target.click()); await settle(); await settleLoadingScreen();
  }
}
async function type(field: string, value: string) {
  await act(async () => document.querySelector<HTMLButtonElement>(`[data-field="${field}"]`)!.click()); await settle();
  const input = document.querySelector<HTMLInputElement>('.shape-amount input')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
  await press('Done');
}
const text = () => document.body.textContent!;

it('asks for 18 and over first, and remembers it without any measurement', async () => {
  await open();
  expect(document.querySelector('[data-field]')).toBeNull();
  await press('I’m 18 or over');
  expect(document.querySelectorAll('[data-field]')).toHaveLength(2);
  const saved = Object.entries(localStorage).filter(([key]) => key.startsWith('gymbro-shape'));
  expect(saved).toEqual([['gymbro-shape-v1:guest', '{"ok":true,"hidden":false,"fat":false}']]);
});
it('is closed to someone whose birth year makes them younger', async () => {
  await open({ birthYear: new Date().getFullYear() - 16 });
  expect(text()).toContain('This is for people 18 and over.'); expect(text()).not.toContain('I’m 18 or over');
});
it('saves only the numbers that were typed, and keeps showing them', async () => {
  await open({ height: 175, lengthUnit: 'cm', weight: 80, unit: 'kg' });
  await press('I’m 18 or over'); await type('waist', '84');
  expect(store.getState().data.bodyLog ?? []).toHaveLength(0);
  await press('Save this body');
  expect(text()).toContain('Saved.');
  const log = store.getState().data.bodyLog!;
  expect(log).toHaveLength(1); expect(log[0].weight).toBeUndefined(); expect(Object.keys(log[0].measurements!)).toEqual(['waist']);
  expect(document.querySelector('[data-field="waist"]')!.textContent).toContain('84');
  await type('waist', '83'); await press('Save this body');
  expect(store.getState().data.bodyLog).toHaveLength(1);
});
it('undoes what was not saved', async () => {
  await open({ height: 175, lengthUnit: 'cm', weight: 80, unit: 'kg' });
  await press('I’m 18 or over'); await type('weight', '90'); await press('Undo');
  expect(document.querySelector('[data-field="weight"]')!.textContent).toContain('80');
  expect(document.querySelector<HTMLButtonElement>('.lift-go')!.disabled).toBe(true);
});
