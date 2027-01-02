import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import App from '@/App';
import { emptyWorkoutData } from '@/core/workouts';
import { dayAhead, NO_MEMORY, parseMitraMemory, writeMitraMemory } from '@/core/mitraMemory';
import { mitraKey } from '@/store/mitraStore';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { settleLoadingScreen } from '@/testNavigation';
import { DeskScreen } from './DeskScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, store: WorkoutStore;
const DAY = 86_400_000;
beforeEach(async () => {
  localStorage.clear(); host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  const repository = createWorkoutRepository(new IDBFactory()), finishedAt = Date.now() - 5 * DAY;
  await repository.save(0, { ...emptyWorkoutData(), history: [{ id: 'w', name: 'Leg Day', unit: 'kg', startedAt: finishedAt - 1000, finishedAt,
    exercises: ['Back squat', 'Leg press', 'Seated leg curl', 'Standing calf raise'].map((name, i) => ({ id: `e${i}`, name, targetSets: 3, targetReps: 5, sets: [{ id: `s${i}`, reps: 5, weight: 50 }] })) }] });
  store = createWorkoutStore(repository);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.useRealTimers(); });
async function idle() { for (let i = 0; i < 200 && (store.getState().busy || !store.getState().loaded); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 1)); }); }
const open = async () => { await act(async () => root.render(<App workouts={store} />)); await idle(); };
const spoken = (item: Element) => (item.getAttribute('aria-label') ?? item.textContent!).trim();
async function press(...names: (string | RegExp)[]) {
  for (const name of names) {
    const all = [...document.querySelectorAll<HTMLButtonElement>('button')], target = all.filter(item => typeof name === 'string' ? spoken(item) === name : name.test(spoken(item))).at(-1);
    if (!target) throw new Error(`Missing ${name} among ${all.map(spoken).join(' | ')}`);
    await act(async () => target.click()); await idle(); await settleLoadingScreen();
  }
}
const memory = () => parseMitraMemory(localStorage.getItem(mitraKey('guest'))!);

it('marks a sore knee, trains around it, and undoes both', async () => {
  await open(); await press(/Leg Day$/, 'Ask Mitra', 'Sore spot', 'Left knee', /^Medium/);
  expect(host.querySelector('[role="status"].care-said')!.textContent).toContain('I’ll go easy on your knees');
  expect(memory().sore).toMatchObject([{ spot: 'left-knee', level: 2 }]); expect(store.getState().data.about?.injuries).toEqual(['Knees']);
  await press('Undo');
  expect(memory().sore ?? []).toEqual([]); expect(store.getState().data.about?.injuries ?? []).toEqual([]);
});
it('keeps the history for a physio after the spot is better', async () => {
  await open(); await press(/Leg Day$/, 'Ask Mitra', 'Sore spot', 'Left knee', /^Mild/, 'Done', /Leg Day$/, 'Ask Mitra', 'Sore spot', 'Left knee', 'It’s better');
  expect(store.getState().data.about?.injuries ?? []).toEqual([]);
  await press('Done', /Leg Day$/, 'Ask Mitra', 'Sore spot', 'History');
  const sheet = document.querySelector('[role="dialog"]')!;
  expect(sheet.querySelector('h3')!.textContent).toBe('Left kneeBetter'); expect([...sheet.querySelectorAll('li b')].map(item => item.textContent)).toEqual(['Better', 'Mild']);
});
it('bends the plan for exams and gives it back with Undo', async () => {
  await open(); await press(/Leg Day$/, 'Ask Mitra', 'Life happens', 'Exams', 'Adjust the plan');
  expect(memory().life).toMatchObject({ kind: 'exams', train: 'shorter' });
  await press('Undo'); expect(memory().life).toBeUndefined();
});
it('never ends something before it begins when it is chosen again', async () => {
  const from = dayAhead(Date.now(), 20), until = dayAhead(Date.now(), 30);
  localStorage.setItem(mitraKey('guest'), writeMitraMemory({ ...NO_MEMORY, life: { kind: 'exams', from, until, train: 'shorter' } }));
  await open(); await press(/Leg Day$/, 'Ask Mitra', 'Life happens', 'Exams', 'Change the plan');
  // Two weeks is what exams usually take, counted from their first day.
  expect(memory().life).toMatchObject({ kind: 'exams', from, until: dayAhead(Date.now(), 33) });
});
it('runs four moves of 30 seconds, and only when started', async () => {
  vi.useFakeTimers({ now: Date.now() });
  const done = vi.fn(); await act(async () => root.render(<DeskScreen data={emptyWorkoutData()} onClose={done} />));
  const text = () => host.textContent!, wait = async (ms: number) => { for (let passed = 0; passed < ms; passed += 1000) await act(async () => { await vi.advanceTimersByTimeAsync(1000); }); };
  await wait(5000); expect(text()).toContain('Two minutes after sitting');
  const click = (name: string) => act(async () => [...host.querySelectorAll('button')].find(item => spoken(item) === name)!.click());
  await click('Start'); await wait(3000); expect(text()).toContain('1 of 4');
  await click('Pause'); const held = host.querySelector('.care-move b')!.textContent; await wait(9000); expect(host.querySelector('.care-move b')!.textContent).toBe(held);
  await click('Carry on'); await wait(28_000); expect(text()).toContain('2 of 4');
  await wait(91_000); expect(text()).not.toContain('of 4');
});
it('keeps sore spots and the area to work around together', async () => {
  const mark = async () => press(/Leg Day$/, 'Ask Mitra', 'Sore spot', 'Left knee', /^Mild/, 'Done');
  await open(); await mark(); await press('Settings', 'You and your plan', /^What Mitra remembers/, /^Forget: Left knee/, 'Close');
  expect(memory().sore).toEqual([]); expect(store.getState().data.about?.injuries ?? []).toEqual([]);
  await press('Back to Home'); await mark(); await press('Settings', 'You and your plan', /^Work around/, 'Knees', 'Save');
  expect(store.getState().data.about?.injuries ?? []).toEqual([]); expect(memory().sore!.at(-1)).toMatchObject({ spot: 'left-knee', level: 0 });
});
