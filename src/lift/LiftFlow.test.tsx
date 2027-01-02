import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '@/App';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository, type WorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout } from '@/types/workout';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, store: WorkoutStore, repository: WorkoutRepository;
const DAY = 86_400_000;
const past = (name: string, ago: number, exercise: string, weight: number): Workout => ({ id: name.replace(' ', '-'), name, unit: 'kg', startedAt: Date.now() - ago * DAY - 1000, finishedAt: Date.now() - ago * DAY,
  exercises: [{ id: `${name.replace(' ', '-')}-e`, name: exercise, targetSets: 2, targetReps: 5, sets: [{ id: `${name.replace(' ', '-')}-1`, reps: 5, weight }, { id: `${name.replace(' ', '-')}-2`, reps: 5, weight }] }, { id: `${name.replace(' ', '-')}-f`, name: 'Plank', timed: true, bodyweight: true, targetSets: 1, targetSeconds: 45, sets: [{ id: `${name.replace(' ', '-')}-3`, seconds: 45, weight: 0 }] }] });
beforeEach(async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false); vi.spyOn(window, 'confirm').mockReturnValue(true);
  localStorage.clear();
  repository = createWorkoutRepository(new IDBFactory());
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.useRealTimers(); vi.restoreAllMocks(); });

async function open(history: Workout[] = []) {
  if (history.length) await repository.save(0, { ...emptyWorkoutData(), history });
  store = createWorkoutStore(repository);
  await act(async () => root.render(<App workouts={store} />)); await idle();
}
async function idle() { for (let i = 0; i < 200 && (store.getState().busy || !store.getState().loaded); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 1)); }); }
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('button')];
const find = (name: string | RegExp) => buttons().find(item => { const text = item.getAttribute('aria-label') ?? item.textContent!.trim(); return typeof name === 'string' ? text === name : name.test(text); });
async function press(...names: (string | RegExp)[]) {
  for (const name of names) {
    const target = find(name);
    if (!target) throw new Error(`Missing ${name} among ${buttons().map(item => item.getAttribute('aria-label') ?? item.textContent).join(' | ')}`);
    await act(async () => target.click()); await idle();
  }
}
async function type(label: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
}
const title = () => host.querySelector('main h1')!.textContent;
const active = () => store.getState().data.active!;

it('goes from Lift to a finished workout, one set at a time', async () => {
  await open([past('Pull Day', 1, 'Barbell row', 70), past('Leg Day', 5, 'Squat', 100)]);
  await press('Lift');
  expect(find(/^Leg Day/)!.textContent).toContain('last done');
  expect(find(/^Repeat Pull Day/)!.textContent).toContain('Done yesterday');
  await press(/^Leg Day/);
  expect(title()).toBe('Leg Day'); expect(store.getState().data.active).toBeNull();
  await press('Start workout');
  expect(title()).toBe('Squat'); expect(host.textContent).toContain('Set 1 of 2'); expect(host.textContent).toContain('Last time 100 kg × 5');
  await press('Done');
  expect(active().exercises[0].sets).toMatchObject([{ reps: 5, weight: 100 }]);
  expect(host.querySelector('[role="timer"]')!.textContent).toBe('2:00');
  await press('15 seconds less'); expect(host.querySelector('[role="timer"]')!.textContent).toBe('1:45');
  await press('Skip rest'); expect(host.textContent).toContain('Set 2 of 2');
  await press('Done');
  // The exercise is full, so the list shows what is left, with the rest still running.
  expect(title()).toBe('Leg Day'); expect(host.querySelector('.lift-mini')!.textContent).toContain('Rest');
  await press('Next exercise'); expect(title()).toBe('Plank'); await press('Done');
  await press('Finish workout'); expect(title()).toBe('Leg Day done');
  expect(host.textContent).toContain('Try 102.5 kg on Squat'); expect(store.getState().data.active).not.toBeNull();
  await press('Finish');
  expect(store.getState().data.active).toBeNull(); expect(store.getState().data.history).toHaveLength(3);
  expect(title()).toBe('Home'); expect(host.textContent).toContain('Workout saved.');
});

it('keeps the numbers on screen when a save fails, and saves the set once', async () => {
  await open([past('Leg Day', 5, 'Squat', 100)]); await press('Lift', /^Leg Day/, 'Start workout', /^Weight, 100 kg/, 'More weight');
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('full'));
  await press('Done');
  expect(active().exercises[0].sets).toHaveLength(0);
  expect(document.querySelector('[role="alert"], [data-store-error]')!.textContent).toBeTruthy();
  expect(find(/^Weight, 102\.5 kg/)).toBeDefined();
  if (store.getState().needsReload) await press('Reload saved workouts');
  await press('Done');
  expect(active().exercises[0].sets).toMatchObject([{ weight: 102.5 }]);
});

it('refuses a weight that is not a number, and says why', async () => {
  await open([past('Leg Day', 5, 'Squat', 100)]); await press('Lift', /^Leg Day/, 'Start workout', /^Weight, /);
  await type('Weight in kg', '1o0'); await press('Done');
  expect(host.textContent).toContain('Type the weight as a number'); expect(active().exercises[0].sets).toHaveLength(0);
  await type('Weight in kg', '62,5'); await press('Done');
  expect(active().exercises[0].sets[0].weight).toBe(62.5);
});

it('corrects a logged set from the rest screen without adding one', async () => {
  await open([past('Leg Day', 5, 'Squat', 100)]); await press('Lift', /^Leg Day/, 'Start workout', 'Done', /Edit$/);
  expect(host.textContent).toContain('Check form');
  await press(/^Reps, 5/); await press('Fewer reps');
  await press('Save change');
  expect(active().exercises[0].sets).toMatchObject([{ reps: 4, weight: 100 }]);
});

it('reopens in the middle of a workout on the set that is next, and steps back to the list and Home', async () => {
  await open([past('Leg Day', 5, 'Squat', 100)]); await press('Lift', /^Leg Day/, 'Start workout', 'Done');
  await act(async () => root.unmount()); root = createRoot(host); store = createWorkoutStore(repository);
  await act(async () => root.render(<App workouts={store} />)); await idle();
  expect(title()).toBe('Squat'); expect(host.textContent).toContain('Set 2 of 2');
  await press('Back to all exercises'); expect(title()).toBe('Leg Day');
  await press('Back to Home'); expect(title()).toBe('Home');
  await press('Resume workout'); expect(title()).toBe('Leg Day');
});

it('builds a workout from muscles, changes it, and moves an exercise with the keyboard', async () => {
  await open(); await press('Lift');
  expect(find(/^Full Body/)!.textContent).toContain('A good first workout');
  await press(/^Start new/); expect(find('Build workout')!.disabled).toBe(true);
  await press('Chest', 'kg', 'Build workout'); expect(title()).toBe('Chest Day');
  const rows = () => [...host.querySelectorAll('.lift-exercise-name')].map(item => item.textContent);
  const [first, second, ...rest] = rows();
  const grip = host.querySelector<HTMLElement>('[data-grip]')!;
  await act(async () => { grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
  expect(rows()).toEqual([second, first, ...rest]);
  await press(new RegExp(`^${second}`), 'Remove exercise'); expect(rows()).toEqual([first, ...rest]);
  await press('Start workout'); expect(active().exercises.map(item => item.name)).toEqual([first, ...rest]); expect(active().unit).toBe('kg');
});

it('stops suggesting an exercise, swaps it at once, and takes that back', async () => {
  await open(); await press('Lift', /^Start new/, 'Arms', 'Build workout');
  const rows = () => [...host.querySelectorAll('.lift-exercise-name')].map(item => item.textContent), before = rows();
  expect(before).toContain('Overhead triceps extension');
  await press(/^Overhead triceps extension/, 'Don’t suggest this');
  expect(rows()).toEqual(before.map(name => name === 'Overhead triceps extension' ? 'Skull crusher' : name));
  expect(store.getState().data.training).toEqual({ avoid: ['Overhead triceps extension'] });
  expect(host.textContent).toContain('Lift won’t suggest overhead triceps extension again.');
  await press('Undo'); expect(rows()).toEqual(before); expect(store.getState().data.training).toBeUndefined(); expect(find('Undo')).toBeUndefined();
  await press(/^Overhead triceps extension/, 'Don’t suggest this', 'Back', 'Build workout');
  expect(rows()).not.toContain('Overhead triceps extension');
  // Chosen on purpose it still comes in, and can be suggested again from there.
  await press('Add exercise'); await type('Search or type a new exercise', 'overhead tri');
  expect(find(/^Overhead triceps extension/)!.textContent).toContain('Not suggested');
  await press(/^Overhead triceps extension/); expect(rows()).toContain('Overhead triceps extension');
  await press(/^Overhead triceps extension/, 'Suggest this again'); expect(store.getState().data.training).toBeUndefined();
});

it('keeps the list and says why when the choice cannot be saved', async () => {
  await open(); await press('Lift', /^Start new/, 'Arms', 'Build workout');
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('full'));
  await press(/^Overhead triceps extension/, 'Don’t suggest this');
  expect(document.querySelector('[role="dialog"] [role="alert"]')!.textContent).toBeTruthy();
  expect(host.textContent).not.toContain('Lift won’t suggest');
});

it('marks an exercise during a workout without changing that workout', async () => {
  await open([past('Leg Day', 5, 'Squat', 100)]); await press('Lift', /^Leg Day/, 'Start workout', /^More$/);
  const toggle = [...document.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find(item => item.textContent === 'Don’t suggest this')!;
  await act(async () => toggle.click()); await idle();
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  expect(store.getState().data.training).toEqual({ avoid: ['Squat'] }); expect(active().exercises[0].name).toBe('Squat');
});

it('discards only after a yes, and keeps the full form one tap away', async () => {
  await open([past('Leg Day', 5, 'Squat', 100)]); await press('Lift', /^Leg Day/, 'Start workout', 'Done', 'Back to all exercises');
  vi.mocked(window.confirm).mockReturnValueOnce(false); await press('Discard workout'); expect(store.getState().data.active).not.toBeNull();
  await press('Full form'); expect(host.textContent).toContain('Log set');
  await press('Home', 'Resume workout', 'Discard workout'); expect(store.getState().data.active).toBeNull();
  expect(find(/^Start new/)).toBeDefined();
});

it('keeps a note that was being typed when the app goes to the background', async () => {
  await open([past('Leg Day', 5, 'Squat', 100)]); await press('Lift', /^Leg Day/, 'Start workout', /^More$/);
  const note = document.querySelector<HTMLTextAreaElement>('.lift-note textarea')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(note, 'Left knee felt fine'); note.dispatchEvent(new Event('input', { bubbles: true })); });
  expect(active().note).toBeUndefined();
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await idle();
  expect((await repository.load()).active!.note).toBe('Left knee felt fine');
  // Back in the app the sheet is still there, and typing goes on.
  visibility.mockReturnValue('visible');
  expect(document.querySelector<HTMLTextAreaElement>('.lift-note textarea')!.value).toBe('Left knee felt fine');
});
