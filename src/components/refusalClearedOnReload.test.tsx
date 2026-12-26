import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useStore } from 'zustand';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRoutineShare } from '@/core/routineShare';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout, WorkoutData } from '@/types/workout';
import { BodyLog } from './BodyLog';
import { RoutineShare } from './RoutineShare';
import { WorkoutEditor } from './WorkoutEditor';
import { WorkoutGoals } from './WorkoutGoals';
import { WorkoutHistory } from './WorkoutHistory';

/*
 * A save refused because another tab changed saved workouts leaves "Saved workouts changed in another tab. Reload
 * saved workouts before editing." in the form. After Reload saved workouts succeeds in place, that message is no
 * longer true and must go, while the typed values stay.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const STALE = 'Saved workouts changed in another tab';
let root: Root; let container: HTMLDivElement; let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
beforeEach(() => {
  repository = createWorkoutRepository(new IDBFactory()); store = createWorkoutStore(repository);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

const past: Workout = { id: 'old', name: 'Legs', unit: 'kg', startedAt: 10, finishedAt: 20,
  exercises: [{ id: 'o1', name: 'Squat', sets: [{ id: 'os', reps: 5, weight: 100 }] }] };
async function start(data: Partial<WorkoutData> = {}) {
  await repository.save(0, { ...emptyWorkoutData(), ...data });
  await store.getState().load();
}
/** Another tab saves first, so this store's next save is refused and needs a reload. */
async function anotherTabSaves() {
  const other = createWorkoutStore(repository); await other.getState().load();
  expect((await other.getState().addBodyEntry({ date: 86_400_000, weight: 80, unit: 'kg' })).ok).toBe(true);
}
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(s => { if (!s.busy) { off(); resolve(); } }); });
}
async function reload() {
  await act(async () => { expect(await store.getState().load()).toEqual({ ok: true }); });
  expect(store.getState().needsReload).toBe(false);
}
const btn = (name: string) => [...container.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
const press = (name: string) => act(async () => { btn(name).click(); await idle(); });
const control = (text: string) => document.getElementById([...container.querySelectorAll('label')].find(l => l.textContent === text)!.htmlFor) as HTMLInputElement;
async function type(text: string, value: string) {
  const el = control(text);
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); });
}
const submit = (form: string) => act(async () => { container.querySelector<HTMLFormElement>(`form[aria-label="${form}"]`)!.requestSubmit(); await idle(); });
const shown = () => container.textContent ?? '';

function Goals() {
  const data = useStore(store, s => s.data);
  return <WorkoutGoals data={data} store={store} onHistory={() => {}} />;
}

it('goal form: clears the refusal after the reload and keeps the typed goal', async () => {
  await start();
  await act(async () => root.render(<Goals />));
  await press('Add goal');
  await type('Exercise name', 'Squat'); await type('Goal weight (lb)', '225'); await type('Goal reps', '5');
  await anotherTabSaves();
  await submit('Save goal');
  expect(shown()).toContain(STALE);
  await reload();
  expect(shown()).not.toContain(STALE);
  expect(control('Exercise name').value).toBe('Squat');
  await submit('Save goal');
  expect(store.getState().data.goals?.map(goal => goal.name)).toEqual(['Squat']);
});

it('goal form: keeps a refusal that the reload does not settle', async () => {
  await start({ goals: [{ id: 'g1', name: 'Squat', unit: 'lb', weight: 225, reps: 5, createdAt: 1 }] });
  await act(async () => root.render(<Goals />));
  await press('Add goal');
  await type('Exercise name', 'Squat'); await type('Goal weight (lb)', '235'); await type('Goal reps', '5');
  await submit('Save goal');
  expect(shown()).toContain('You already have a goal');
  // A later refusal elsewhere and its reload leave this form's own message alone.
  await anotherTabSaves();
  expect((await store.getState().deleteGoal('g1')).ok).toBe(false);
  await reload();
  expect(shown()).toContain('You already have a goal');
});

it('goal and body log delete: clear the refusal notice after the reload', async () => {
  await start({ goals: [{ id: 'g1', name: 'Squat', unit: 'lb', weight: 225, reps: 5, createdAt: 1 }] });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await act(async () => root.render(<Goals />));
  await anotherTabSaves();
  await press('Delete goal for Squat (lb)');
  expect(shown()).toContain(STALE);
  await reload();
  expect(shown()).not.toContain(STALE);

  await act(async () => root.render(<BodyLog store={store} onHome={() => {}} />));
  await anotherTabSaves();
  await press([...container.querySelectorAll('button')].find(b => b.getAttribute('aria-label')?.startsWith('Delete'))!.getAttribute('aria-label')!);
  expect(shown()).toContain(STALE);
  await reload();
  expect(shown()).not.toContain(STALE);
});

it('body log form: clears the refusal after the reload and keeps the typed weight', async () => {
  await start();
  await act(async () => root.render(<BodyLog store={store} onHome={() => {}} />));
  await act(async () => { btn('Add entry').click(); });
  await type('Body weight (lb)', '190');
  await anotherTabSaves();
  await submit('Save body log entry');
  expect(container.querySelector('form [role="alert"]')?.textContent).toContain(STALE);
  await reload();
  expect(container.querySelector('form [role="alert"]')).toBeNull();
  expect(control('Body weight (lb)').value).toBe('190');
});

it('workout session: clears Log set, bodyweight, note and warm-up refusals after the reload', async () => {
  await start({ history: [past], active: { id: 'w', name: 'Push', unit: 'kg', startedAt: 1000, finishedAt: null,
    exercises: [{ id: 'e1', name: 'Squat', sets: [] }] } });
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
  const section = () => container.querySelector('section[aria-label="Squat"]')!.textContent ?? '';
  await type('Reps', '8'); await type('Weight (kg)', '60');
  await anotherTabSaves();
  await submit('Log a set for Squat');
  expect(section()).toContain(STALE);
  await reload();
  expect(section()).not.toContain(STALE);
  expect(control('Reps').value).toBe('8');

  await anotherTabSaves();
  await act(async () => { control('Bodyweight exercise').click(); await idle(); });
  expect(section()).toContain(STALE);
  await reload();
  expect(section()).not.toContain(STALE);

  // The note's own copy of the message is hidden beside the page banner, and must not appear once the banner goes.
  const note = container.querySelector<HTMLTextAreaElement>('form[aria-label="Active workout note"] textarea')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(note, 'Felt strong'); note.dispatchEvent(new Event('input', { bubbles: true })); });
  await anotherTabSaves();
  await submit('Active workout note');
  await reload();
  expect(container.querySelector('form[aria-label="Active workout note"]')!.textContent).not.toContain(STALE);
  expect(note.value).toBe('Felt strong');

  await act(async () => { btn('Suggest warm-up sets for Squat').click(); });
  const rows = container.querySelectorAll('form[aria-label="Warm-up suggestion for Squat"] li').length;
  await anotherTabSaves();
  await press('Add these warm-up sets');
  const panel = () => container.querySelector('form[aria-label="Warm-up suggestion for Squat"]')!.textContent ?? '';
  expect(panel()).toContain(STALE);
  await reload();
  expect(panel()).not.toContain(STALE);
  expect(container.querySelectorAll('form[aria-label="Warm-up suggestion for Squat"] li')).toHaveLength(rows);
});

it('Finish workout: clears a refusal after a reload that left the revision unchanged', async () => {
  await start({ active: { id: 'w', name: 'Push', unit: 'kg', startedAt: 1000, finishedAt: null,
    exercises: [{ id: 'e1', name: 'Squat', sets: [{ id: 's1', reps: 5, weight: 100 }] }] } });
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
  // The write never landed, so the reloaded library has the same revision as the refused finish.
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
  await press('Finish workout');
  expect(store.getState().needsReload).toBe(true);
  await reload();
  expect(container.querySelector('.finish-panel')!.textContent).not.toContain('could not be confirmed');
});

it('Repeat workout: does not show the refusal once the reload clears the page banner', async () => {
  await start({ history: [past] });
  await act(async () => root.render(<WorkoutHistory store={store} onWorkout={() => {}} />));
  await act(async () => { container.querySelector<HTMLButtonElement>('[data-workout-id="old"], li button')!.click(); });
  await anotherTabSaves();
  await press('Repeat workout');
  await reload();
  expect(shown()).not.toContain(STALE);
});

it('routine import: clears the refusal after the reload', async () => {
  await start();
  await act(async () => root.render(<RoutineShare store={store} />));
  const file = new File([createRoutineShare({ id: 'r', name: 'Pull', unit: 'kg', exercises: [{ id: 'x', name: 'Row' }] })], 'pull.json');
  const picker = container.querySelector<HTMLInputElement>('#routine-share-file-input')!;
  await act(async () => {
    Object.defineProperty(picker, 'files', { value: [file], configurable: true });
    picker.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
  await anotherTabSaves();
  await press('Import this routine');
  expect(shown()).toContain(STALE);
  await reload();
  expect(shown()).not.toContain(STALE);
});

it('routine import: keeps a problem with the chosen file after the reload, since it is still true', async () => {
  await start();
  await act(async () => root.render(<RoutineShare store={store} />));
  // A read finishing while a reload is needed: another tab's save refused one of ours just before.
  await anotherTabSaves();
  expect((await store.getState().addBodyEntry({ date: 2 * 86_400_000, weight: 81, unit: 'kg' })).ok).toBe(false);
  expect(store.getState().needsReload).toBe(true);
  const picker = container.querySelector<HTMLInputElement>('#routine-share-file-input')!;
  await act(async () => {
    Object.defineProperty(picker, 'files', { value: [new File(['not a routine'], 'notes.json')], configurable: true });
    picker.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
  const problem = container.querySelector('[role="alert"]')?.textContent ?? '';
  expect(problem).not.toBe('');
  expect(problem).not.toContain('Reload');
  await reload();
  expect(container.querySelector('[role="alert"]')?.textContent).toBe(problem);
});
