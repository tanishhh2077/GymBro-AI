import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '@/App';
import { emptyWorkoutData } from '@/core/workouts';
import type { SyncStatus, SyncView } from '@/store/autoSync';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { saveAnswers } from './setupAnswers';
import type { WorkoutData } from '@/types/workout';

vi.unmock('@/welcome/welcomeMemory');
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom draws no 3D body, so the opening moves on at once; tests/browser/welcome.spec.ts watches the real one.
let root: Root, host: HTMLDivElement, store: WorkoutStore, repository: ReturnType<typeof createWorkoutRepository>;
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  localStorage.clear(); sessionStorage.clear();
  repository = createWorkoutRepository(new IDBFactory()); store = createWorkoutStore(repository);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); });

const title = () => host.querySelector('h1')?.textContent;
const find = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find(item => (item.getAttribute('aria-label') ?? item.querySelector('b')?.textContent ?? item.textContent) === name);
async function until(check: () => unknown, what: string) {
  for (let i = 0; i < 300 && !check(); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  expect(check(), what).toBeTruthy();
}
const shows = (text: string) => until(() => title() === text, text);
async function press(name: string) { await until(() => find(name), `button ${name}`); await act(async () => find(name)!.click()); }
async function type(label: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
}
async function open(props: Partial<Parameters<typeof App>[0]> = {}) { await act(async () => root.render(<App workouts={store} {...props} />)); }
async function reopen() { await act(async () => root.unmount()); sessionStorage.clear(); store = createWorkoutStore(repository); root = createRoot(host); await open(); }
const seed = (data: Partial<WorkoutData>) => repository.save(0, { ...emptyWorkoutData(), ...data });

it('asks each question once, saves the answers and leads Home', async () => {
  await open();
  await shows('What’s your goal?');
  expect(document.activeElement).toBe(host.querySelector('h1'));
  await press('Build muscle');
  await shows('How many days a week do you lift?'); await press('3 days');
  await shows('How do you split them?'); await press('Push, pull, legs');
  await shows('Anything we should work around?'); await press('Knees'); await press('Continue');
  await shows('How should Mitra talk?'); expect(document.body.textContent).toContain('185 lb'); await press('Few words');
  await shows('About you');
  await press('kg, cm'); await type('Name', 'Asha'); await type('Height, cm', '17'); await press('Woman'); await press('Done');
  expect(host.querySelector('.lift-problem')!.textContent).toContain('centimeters');
  expect(document.activeElement).toBe(host.querySelector('input[name="height"]'));
  await type('Height, cm', '172'); await press('Done');
  await shows('Home');
  expect(store.getState().data).toMatchObject({ training: { goal: 'muscle', daysPerWeek: 3, coachVoice: 'brief', plan: { name: 'Push, pull, legs' } },
    about: { name: 'Asha', height: 172, lengthUnit: 'cm', figure: 'woman', injuries: ['Knees'] } });
  await reopen(); await shows('Home');
});

it('lets every question be skipped and does not ask again', async () => {
  await open();
  await shows('What’s your goal?'); await press('Skip');
  await shows('How many days a week do you lift?'); await press('Skip');
  await shows('Anything we should work around?'); await press('Back');
  await shows('How many days a week do you lift?'); await press('Skip');
  await shows('Anything we should work around?'); await press('Nothing right now');
  await shows('How should Mitra talk?'); await press('Skip');
  await shows('About you'); await press('Skip');
  await shows('Home');
  await reopen(); await shows('Home');
});

it('builds a plan from tapped muscles and from typed exercises, a day at a time', async () => {
  await seed({ about: { figure: 'man' } });
  await open();
  await press('Skip'); await press('2 days'); await press('Build my own');
  await shows('Tap your muscles');
  expect(find('Next day')!.disabled).toBe(true);
  await press('Chest'); await press('Next day');
  await press('Choose or type'); await shows('What do you train?');
  await type('Type a muscle or exercise', 'sled push');
  const add = [...host.querySelectorAll<HTMLButtonElement>('.welcome-list button')].find(item => item.textContent!.includes('Add “Sled push”'))!;
  await act(async () => add.click());
  await shows('Which muscle is it for?'); await press('Legs');
  await shows('Leg Day'); await press('Save my plan');
  await shows('How should Mitra talk?'); await press('Calm expert');
  await shows('Home');
  expect(store.getState().data.training!.plan).toEqual({ name: 'My own', days: [{ muscles: ['chest'] }, { muscles: ['legs'], exercises: ['Sled push'] }] });
});

it('goes straight to a workout in progress', async () => {
  await seed({ active: { id: 'w', name: 'Leg Day', unit: 'kg', startedAt: 1, finishedAt: null, exercises: [{ id: 'e', name: 'Back squat', sets: [] }] } });
  await open();
  await until(() => host.querySelector('[data-screen="log"], [data-screen="list"]'), 'the workout');
  expect(host.querySelector('.welcome-open')).toBeNull();
});

it('waits for the account’s earlier answers instead of asking again', async () => {
  let status = { phase: 'syncing', message: '' } as unknown as SyncStatus; const listeners = new Set<() => void>();
  const sync = { subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); }, getStatus: () => status } as unknown as SyncView;
  await open({ sync, restScope: 'someone' });
  await until(() => host.textContent!.includes('Looking for your workouts…'), 'the wait');
  expect(title()).toBe('Sorma');
  await act(async () => { await store.getState().saveTraining({ goal: 'strength' }); });
  await act(async () => { status = { phase: 'synced', message: '' } as unknown as SyncStatus; listeners.forEach(listener => listener()); });
  await shows('Anything we should work around?');
});

it('offers a way on when the answers cannot be saved', async () => {
  await seed({ training: { goal: 'muscle' } });
  await open(); await shows('Anything we should work around?'); await press('Nothing right now');
  vi.spyOn(repository, 'save').mockRejectedValue(new Error('full'));
  await press('Done'); await press('Continue without saving');
  await shows('Home');
});

it('changes one answer later from Settings and keeps the rest', async () => {
  localStorage.setItem('gymbro-setup-v1:guest', 'done'); sessionStorage.setItem('gymbro-opened', 'yes');
  await seed({ training: { goal: 'muscle', daysPerWeek: 3 }, about: { name: 'Asha', injuries: ['Knees', 'Left ankle'] } });
  await open(); await shows('Home');
  await press('Settings'); await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.settings-row')].find(row => row.textContent === 'You and your plan')!.click());
  await shows('You and your plan'); await press('Goal'); await shows('What’s your goal?'); await press('Get stronger');
  await shows('You and your plan');
  await until(() => document.activeElement === find('Goal'), 'focus on the row');
  await press('Work around'); await press('Knees'); await press('Save');
  await shows('You and your plan');
  expect(store.getState().data).toMatchObject({ training: { goal: 'strength', daysPerWeek: 3 }, about: { name: 'Asha', injuries: ['Left ankle'] } });
  await press('Back to Home'); await shows('Home');
});

it('takes the mark off an exercise chosen by name for a new plan', async () => {
  await seed({ training: { avoid: ['Skull crusher', 'Dip'] } }); await store.getState().load();
  const plan = { name: 'My own', days: [{ muscles: ['arms' as const], exercises: ['Skull crusher'] }] };
  expect(await saveAnswers(store, { training: { plan }, about: {} })).toBe(true);
  expect(store.getState().data.training).toEqual({ plan, avoid: ['Dip'] });
});

it('lists the exercises not to suggest in Settings and allows one again', async () => {
  localStorage.setItem('gymbro-setup-v1:guest', 'done'); sessionStorage.setItem('gymbro-opened', 'yes');
  await seed({ training: { goal: 'muscle', avoid: ['Skull crusher', 'Dip'] } });
  await open(); await shows('Home');
  await press('Settings'); await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.settings-row')].find(row => row.textContent === 'You and your plan')!.click());
  await shows('You and your plan'); await press('Not suggested'); await press('Suggest Dip again');
  await until(() => store.getState().data.training?.avoid?.length === 1, 'the saved list');
  expect(store.getState().data.training).toEqual({ goal: 'muscle', avoid: ['Skull crusher'] });
  await press('Suggest Skull crusher again'); await until(() => !store.getState().data.training?.avoid, 'the empty list');
  expect(document.querySelector('[role="dialog"]')!.textContent).toContain('choose “Don’t suggest this”');
});
