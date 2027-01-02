import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import App from '@/App';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository, type WorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { settleLoadingScreen } from '@/testNavigation';
import type { Workout, WorkoutData } from '@/types/workout';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, store: WorkoutStore, repository: WorkoutRepository;
const past = (weeks: number, name: string, exercise: string, weight: number): Workout => { const at = new Date(); at.setDate(at.getDate() - weeks * 7); const id = `${exercise.replace(" ", "-")}-${weeks}`; return { id, name, unit: 'kg', startedAt: at.getTime() - 1000, finishedAt: at.getTime(),
  exercises: [{ id: `${id}-e`, name: exercise, targetSets: 2, targetReps: 5, sets: [{ id: `${id}-s`, reps: 5, weight }] }] }; };
beforeEach(() => {
  localStorage.clear(); repository = createWorkoutRepository(new IDBFactory());
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('min-width: 1024px'), addEventListener() {}, removeEventListener() {} }));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.unstubAllGlobals(); });

async function idle() { for (let i = 0; i < 200 && (store.getState().busy || !store.getState().loaded); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 1)); }); }
async function open(data: Partial<WorkoutData> = {}) {
  await repository.save(0, { ...emptyWorkoutData(), ...data }); store = createWorkoutStore(repository);
  await act(async () => root.render(<App workouts={store} />)); await idle();
  await vi.waitFor(async () => { await act(async () => {}); expect(host.querySelector('.desk')).not.toBeNull(); });
}
const spoken = (item: Element) => (item.getAttribute('aria-label') ?? item.textContent!).trim();
async function press(name: string | RegExp) {
  const all = [...document.querySelectorAll('button')], target = all.find(item => typeof name === 'string' ? spoken(item) === name : name.test(spoken(item)));
  if (!target) throw new Error(`Missing ${name} among ${all.map(spoken).join(' | ')}`);
  await act(async () => target.click()); await idle(); await settleLoadingScreen();
}
const title = () => host.querySelector('main h1')!.textContent;
const slider = () => host.querySelector<HTMLInputElement>('input[type="range"]')!;
async function slide(week: number) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider(), String(week)); slider().dispatchEvent(new Event('input', { bubbles: true })); });
}
const history = [past(4, 'Leg Day', 'Back squat', 80), past(4, 'Push Day', 'Bench press', 50), past(0, 'Leg Day', 'Back squat', 100)].reverse();

it('shows every muscle with a lift, and moves all of them to the week chosen on the slider', async () => {
  await open({ history, about: { name: 'Sam' } });
  expect(title()).toContain('Sam');
  const rows = () => [...host.querySelectorAll('.desk-row')].map(row => row.textContent);
  expect(rows()).toEqual([expect.stringMatching(/^Legs Back squat100 kg Up 20 kg since /), expect.stringMatching(/^Chest Bench press50 kg Same since /)]);
  await slide(7);
  expect(title()).toMatch(/^Week of /);
  expect(rows()).toEqual([expect.stringMatching(/80 kg First week$/), expect.stringMatching(/50 kg First week$/)]);
  expect(host.querySelector('.desk-line')!.textContent).toBe('1 day trained. Mostly legs and chest over four weeks.');
  expect(slider().getAttribute('aria-valuetext')).toMatch(/^1 day, week of /);
  await slide(2);
  expect(rows()[0]).toMatch(/–\s?Not trained yet$/);
  expect(host.querySelector('.desk-line')!.textContent).toBe('No workouts this week.');
});

it('opens a muscle at the same week, moves to another and comes back with Escape', async () => {
  await open({ history }); await slide(9); await press(/^Legs/);
  expect(title()).toBe('Legs'); expect(document.activeElement).toBe(host.querySelector('main h1'));
  expect(host.querySelector('.desk-head')!.textContent).toContain('80 kg');
  expect(host.querySelector('.desk-chart svg')!.getAttribute('aria-label')).toBe('Back squat, from 80 kg to 100 kg');
  await press('Core'); expect(title()).toBe('Core'); expect(host.querySelector('.desk-empty')!.textContent).toBe('Log a core exercise and its progress shows up here.');
  await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
  expect(title()).toMatch(/^Week of /);
});

it('opens the next workout without starting it, and reaches the other screens from the top', async () => {
  await open({ history }); await press(/Push Day is next$/);
  expect(title()).toBe('Push Day'); expect(store.getState().data.active).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  for (const [name, heading] of [['History', 'Workout history'], ['Progress', 'Progress']]) {
    await act(async () => root.render(<App key={name} workouts={store} />)); await idle();
    await vi.waitFor(async () => { await act(async () => {}); expect(host.querySelector('.desk')).not.toBeNull(); });
    await press(name); expect(title()).toBe(heading);
  }
});

it('opens the future you, and comes back to the laptop Home', async () => {
  await open({ history }); await press('Meet the future you');
  await vi.waitFor(() => expect(title()).toBe('Meet the future you'));
  await press('Back to Home'); expect(host.querySelector('.desk')).not.toBeNull();
});

it('says what will be here before the first workout, with no slider over nothing', async () => {
  await open();
  expect(host.querySelector('.desk-empty')!.textContent).toBe('Your progress shows up here after your first workout.');
  expect(host.textContent).not.toContain('future you'); expect(slider()).toBeNull(); expect(host.querySelector('.desk-under p')!.textContent).toBe('');
});

it('asks Mitra beside the body, and what Mitra moves changes what is next', async () => {
  await open({ history }); await press('Ask Mitra');
  const sheet = () => document.querySelector('[role="dialog"]')!, field = sheet().querySelector('input')!;
  expect(sheet().querySelector('h2')!.textContent).toBe('Ask Mitra');
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'I can’t train today'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await press('Send');
  await vi.waitFor(() => expect(sheet().querySelector('.mitra-answer')).not.toBeNull());
  await press('Close');
  await vi.waitFor(() => expect(document.activeElement).toBe(host.querySelector('main h1')));
  expect(host.querySelector('.desk')).not.toBeNull();
});

it('adjusts the plan for what is going on, and opens sore spots and the two minutes', async () => {
  await open({ history: [past(1, 'Leg Day', 'Back squat', 80)] }); await press('Ask Mitra'); await press('Life happens'); await press('Exams'); await press('Adjust the plan');
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"] .mitra-answer')!.textContent).toMatch(/^Exams until/));
  await press('Close'); expect(host.querySelector('.desk-line')!.textContent).toMatch(/^Exams until /);
  await press('Ask Mitra'); await press('Sore spot'); expect(title()).toBe('Where does it hurt?');
  await press('Back to Home'); await press('Ask Mitra'); await press('Sat all day'); expect(title()).toBe('Two minutes after sitting');
});

it('keeps the list beside the chosen workout in History, with the top line in place of the tab bar', async () => {
  await open({ history }); await press('History');
  const nav = [...host.querySelectorAll('nav[aria-label="Main navigation"]')], rows = () => [...host.querySelectorAll<HTMLElement>('[data-workout-id]')];
  expect(nav).toHaveLength(1); expect(nav[0].className).toBe('desk-nav'); expect(nav[0].querySelector('[aria-current="page"]')!.textContent).toBe('History');
  // The newest one shows before anything is chosen.
  const chosen = () => host.querySelector('[aria-label="Chosen workout"]')!;
  expect(chosen().querySelector('h2')!.textContent).toBe('Leg Day'); expect(chosen().textContent).toMatch(/100\s?kg/);
  await act(async () => rows()[1].click());
  expect(chosen().querySelector('h2')!.textContent).toBe('Push Day'); expect(rows()).toHaveLength(3);
  expect(host.querySelectorAll('h1')).toHaveLength(1); expect(rows().map(row => row.getAttribute('aria-current'))).toEqual([null, 'true', null]);
  // Narrowing the list shows something that is in it.
  const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'squat'); search.dispatchEvent(new Event('input', { bubbles: true })); });
  expect(rows()).toHaveLength(2); expect(chosen().querySelector('h2')!.textContent).toBe('Leg Day');
});

it('shows the most trained exercise beside the list in Progress, and all training on its own', async () => {
  await open({ history }); await press('Progress');
  const pane = () => host.querySelector('.desk-pane')!;
  expect(title()).toBe('Progress'); expect(pane().querySelector('h2')!.textContent).toBe('Back squat (kg)');
  await press(/^Bench press \(kg\)/); expect(pane().querySelector('h2')!.textContent).toBe('Bench press (kg)');
  expect(pane().querySelectorAll('svg[role="img"]')).toHaveLength(1);
  await press('All training'); expect(pane().textContent).toContain('Last seven days'); expect(pane().textContent).toContain('Weekly consistency');
  await press('Home'); expect(host.querySelector('.desk')).not.toBeNull();
});

it('keeps the phone’s first message in Progress when nothing is logged', async () => {
  await open(); await press('Progress');
  expect(host.querySelector('.desk-split')).toBeNull(); expect(host.textContent).toContain('No workouts logged yet');
});
