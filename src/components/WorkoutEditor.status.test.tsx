import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { waitUntil } from '@/testWait';
import { WorkoutEditor } from './WorkoutEditor';

// Screen readers announce changes inside a live region they already know; a region inserted together with its text
// is often skipped. The set form keeps its status region mounted and swaps only the text; errors stay inserted alerts.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement; let store: WorkoutStore;
const field = (text: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === text)!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const form = () => container.querySelector<HTMLFormElement>('form[aria-label="Log a set for Bench"]')!;
const region = () => form().querySelector<HTMLElement>('[role="status"]');
const button = (name: string) => [...container.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
async function settle() { while (store.getState().busy) await act(async () => { await new Promise(resolve => setTimeout(resolve, 1)); }); }
async function submit() { await act(async () => { form().requestSubmit(); }); await settle(); }
async function click(name: string) { await act(async () => { button(name).click(); }); await settle(); }
/** The text each mutation of the region left behind, in order; a removal alone leaves ''. */
function watchText(node: HTMLElement) {
  const records: MutationRecord[] = [];
  const observer = new MutationObserver(found => records.push(...found));
  observer.observe(node, { childList: true, characterData: true, subtree: true });
  return () => {
    records.push(...observer.takeRecords()); observer.disconnect();
    return records.map(r => r.type === 'characterData' ? r.target.textContent : [...r.addedNodes].map(n => n.textContent).join(''));
  };
}
beforeEach(async () => {
  const repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), active: { id: 'w', name: 'Synthetic', unit: 'kg', startedAt: 1000, finishedAt: null,
    exercises: [{ id: 'e', name: 'Bench', sets: [] }] } });
  store = createWorkoutStore(repository); await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

it('says a saved set in a status region that was already on the page, not one inserted with its text', async () => {
  const before = region();
  expect(before).not.toBeNull();
  expect(before!.textContent).toBe('');
  expect(before!.getAttribute('aria-live')).toBe('polite');
  await type(field('Reps'), '5'); await type(field('Weight (kg)'), '60');
  await submit();
  expect(region()).toBe(before);
  expect(before!.textContent).toBe('Set 1 saved: 5 reps at 60 kg.');
});

it('says the same saved message again when the same set is saved twice', async () => {
  await type(field('Reps'), '5'); await type(field('Weight (kg)'), '60');
  await submit();
  const node = region()!;
  const texts = watchText(node);
  await click('Edit set 1 for Bench');
  await submit();
  await waitUntil(() => node.textContent === 'Set 1 saved: 5 reps at 60 kg.', 'the saved message returns');
  const said = texts();
  expect(region()).toBe(node);
  // The region empties and the same words come back, which a screen reader hears as a new message.
  expect(said).toContain('');
  expect(said.at(-1)).toBe('Set 1 saved: 5 reps at 60 kg.');
});

it('says a repeated last set in the same region', async () => {
  await type(field('Reps'), '5'); await type(field('Weight (kg)'), '60');
  await submit();
  const node = region()!;
  await click('Repeat last set for Bench');
  await waitUntil(() => node.textContent === 'Set 2 saved: 5 reps at 60 kg.', 'the second set is said');
  expect(region()).toBe(node);
});

it('keeps a failed save as an inserted alert and empties the saved message', async () => {
  await type(field('Reps'), '5'); await type(field('Weight (kg)'), '60');
  await submit();
  const node = region()!;
  await click('Edit set 1 for Bench');
  // The set disappears underneath the edit, as a sync or another screen could remove it.
  await act(async () => { await store.getState().removeSet('e', store.getState().data.active!.exercises[0].sets[0].id); });
  expect(form().querySelector('[role="alert"]')).toBeNull();
  await submit();
  expect(form().querySelector('[role="alert"]')?.textContent).toBeTruthy();
  expect(region()).toBe(node);
  expect(node.textContent).toBe('');
});
