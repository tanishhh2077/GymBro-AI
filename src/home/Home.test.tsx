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
import { HomeStat } from './HomeStat';
import { NextSheet } from './NextSheet';

// jsdom draws no 3D figure, so every muscle is a button here, as it is on a phone that cannot draw it.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, store: WorkoutStore, repository: WorkoutRepository;
const DAY = 86_400_000;
const past = (name: string, ago: number, exercise: string, weight: number): Workout => { const id = `${name.replace(' ', '-')}-${ago}`; return { id, name, unit: 'kg', startedAt: Date.now() - ago * DAY - 1000, finishedAt: Date.now() - ago * DAY,
  exercises: [{ id: `${id}-e`, name: exercise, targetSets: 2, targetReps: 5, sets: [{ id: `${id}-s`, reps: 5, weight }] }] }; };
beforeEach(() => {
  localStorage.clear(); repository = createWorkoutRepository(new IDBFactory());
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.useRealTimers(); vi.restoreAllMocks(); });

async function idle() { for (let i = 0; i < 200 && (store.getState().busy || !store.getState().loaded); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 1)); }); }
async function open(data: Partial<WorkoutData> = {}) {
  await repository.save(0, { ...emptyWorkoutData(), ...data }); store = createWorkoutStore(repository);
  await act(async () => root.render(<App workouts={store} />)); await idle();
}
const spoken = (item: Element) => (item.getAttribute('aria-label') ?? item.textContent!).trim();
const buttons = (scope: ParentNode = document) => [...scope.querySelectorAll<HTMLButtonElement>('button')];
async function press(...names: (string | RegExp)[]) {
  for (const name of names) {
    const target = buttons().filter(item => typeof name === 'string' ? spoken(item) === name : name.test(spoken(item))).at(-1);
    if (!target) throw new Error(`Missing ${name} among ${buttons().map(spoken).join(' | ')}`);
    target.focus();
    await act(async () => target.click()); await idle(); await settleLoadingScreen();
  }
}
const title = () => host.querySelector('main h1')!.textContent;
const sheet = () => document.querySelector('[role="dialog"]');

it('shows the days trained, one line about what is next, Lift and Check form, and no more', async () => {
  await open({ history: [past('Push Day', 0, 'Bench press', 70), past('Leg Day', 5, 'Back squat', 100)] });
  expect(title()).toBe('Home');
  expect(host.querySelector('.home-stat')!.textContent).toMatch(/^1 day Trained this week$|^2 days Trained this week$/);
  expect(buttons(host.querySelector('.home-foot')!).map(spoken)).toEqual(['Meet the future you', 'Push Day done today Leg Day is next', 'Lift', 'Check form']);
});

it('opens progress for a muscle, moves to another one there and leaves for all progress', async () => {
  await open({ history: [past('Leg Day', 2, 'Back squat', 100), past('Leg Day', 9, 'Back squat', 90)] });
  await press('Legs');
  expect(sheet()!.querySelector('h2')!.textContent).toBe('Legs');
  expect(sheet()!.textContent).toContain('Back squat, up 10 kg since');
  expect([...sheet()!.querySelectorAll('tbody td:last-child')].map(cell => cell.textContent)).toEqual(['90 kg', '100 kg']);
  const chart = sheet()!.querySelector('svg[role="img"]')!;
  expect(chart.getAttribute('aria-label')).toBe('Back squat, from 90 kg to 100 kg');
  await act(async () => { chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); });
  expect(chart.querySelector('.home-chart-value')!.textContent).toMatch(/^90 kg, /);
  await press('Core');
  expect(sheet()!.querySelector('h2')!.textContent).toBe('Core'); expect(sheet()!.textContent).toContain('Nothing logged yet');
  await press('All progress'); expect(title()).toBe('Progress');
});

it.each(['Chest', /Leg Day is next$/])('gives the focus back to Home when the sheet of %s closes', async name => {
  await open({ history: [past('Push Day', 1, 'Bench press', 70), past('Leg Day', 5, 'Back squat', 100)] }); await press(name, 'Close');
  expect(sheet()).toBeNull();
  await vi.waitFor(() => expect(document.activeElement).toBe(host.querySelector('h1')));
});

it('explains the next workout and opens its list without starting it', async () => {
  await open({ history: [past('Push Day', 1, 'Bench press', 70), past('Leg Day', 5, 'Back squat', 100)] });
  await press(/Leg Day is next$/);
  expect(sheet()!.textContent).toContain('The one you did longest ago'); expect(sheet()!.textContent).toContain('Legs last trained5 days ago');
  await press('Open Leg Day');
  expect(title()).toBe('Leg Day'); expect(store.getState().data.active).toBeNull();
  await press('Start workout');
  expect(store.getState().data.active).toMatchObject({ name: 'Leg Day', exercises: [{ name: 'Back squat', sets: [] }] });
});

it('resumes a workout in progress and suggests no other', async () => {
  await open({ active: { ...past('Leg Day', 0, 'Back squat', 100), finishedAt: null } });
  await press('Home');
  expect(host.querySelector('.home-foot')!.textContent).toContain('1 of 2 sets done');
  expect(buttons(host.querySelector('.home-foot')!).map(spoken)).toEqual(['Resume workout', 'Check form']);
  await press('Resume workout'); expect(host.querySelector('.app-lifting')).not.toBeNull(); expect(title()).not.toBe('Home');
});

it.each([['the days trained', /Trained this week$/, 'Workout history'], ['Settings', 'Routines', 'Routines']])('reaches %s', async (_what, name, heading) => {
  await open();
  if (name === 'Routines') await press('Settings');
  await press(name); expect(title()).toBe(heading);
});

it('starts a new count of days when the week turns, and stops following the clock when it closes', async () => {
  vi.useFakeTimers();
  // Any week has a turn within seven days.
  const start = new Date(2026, 11, 30, 23, 59, 30).getTime(); vi.setSystemTime(start);
  const history = [{ ...past('Push Day', 0, 'Bench press', 70), finishedAt: start }];
  await act(async () => root.render(<HomeStat history={history} onHistory={() => {}} />));
  expect(host.textContent).toBe('1 day Trained this week');
  await act(async () => { vi.setSystemTime(start + 7 * DAY); document.dispatchEvent(new Event('visibilitychange')); });
  expect(host.textContent).toBe('0 days Trained this week');
  await act(async () => root.render(null));
  expect(vi.getTimerCount()).toBe(0);
});

it('counts days against the plan only until the plan is met', async () => {
  const now = new Date(2026, 11, 4, 18).getTime(), day = (ago: number): Workout => ({ ...past('Leg Day', ago, 'Back squat', 100), startedAt: now - ago * DAY - 1000, finishedAt: now - ago * DAY });
  const next = { why: 'longest', name: 'Leg Day', groups: [], reasons: [] } as unknown as Parameters<typeof NextSheet>[0]['next'];
  const facts = async (history: Workout[]) => {
    const data = { ...emptyWorkoutData(), history, training: { daysPerWeek: 2 } } as unknown as WorkoutData;
    await act(async () => root.render(<NextSheet data={data} next={next} title="Next" now={now} size="" disabled={false} onOpen={() => {}} onAsk={() => {}} onClose={() => {}} />));
    return sheet()!.querySelector('.home-facts')!.textContent;
  };
  expect(await facts([day(0)])).toBe('Trained this week1 of 2 days');
  expect(await facts([day(0), day(1), day(2)])).toBe('Trained this week3 days');
});
