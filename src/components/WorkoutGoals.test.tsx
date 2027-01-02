import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useStore } from 'zustand';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout, WorkoutGoal } from '@/types/workout';
import { WorkoutProgress } from './WorkoutProgress';
import { DISCARD_MESSAGE } from './unsavedChanges';
import { labelInNameMismatches } from '@/testNames';
import { fullDayText } from '@/core/dateText';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
const finished = new Date(2026, 10, 2, 10).getTime();

function workout(id: string, sets: { reps: number; weight: number; warmup?: boolean }[], options: { bodyweight?: boolean; name?: string } = {}): Workout {
  return { id, name: `Workout ${id}`, unit: 'lb', startedAt: 0, finishedAt: finished,
    exercises: [{ id: `${id}-e`, name: options.name ?? 'Bench press', ...(options.bodyweight ? { bodyweight: true as const } : {}),
      sets: sets.map((set, index) => ({ id: `${id}-s${index}`, reps: set.reps, weight: set.weight, ...(set.warmup ? { kind: 'warmup' as const } : {}) })) }] };
}
const goal = (overrides: Partial<WorkoutGoal> = {}): WorkoutGoal =>
  ({ id: 'g1', name: 'Bench press', unit: 'lb', weight: 225, reps: 5, createdAt: 1, ...overrides });

function Harness({ onHistory }: { onHistory: (id: string) => void }) {
  const state = useStore(store);
  return <WorkoutProgress data={state.data} available={state.loaded && !state.needsReload} store={store}
    onHome={() => {}} onWorkout={() => {}} onHistory={onHistory} />;
}
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => {
    const unsubscribe = store.subscribe(state => { if (!state.busy) { unsubscribe(); resolve(); } });
  });
}
async function render(history: Workout[], goals: WorkoutGoal[] = [], onHistory = vi.fn()) {
  await repository.save(0, { ...emptyWorkoutData(), history, ...(goals.length ? { goals } : {}) });
  await store.getState().load();
  await act(async () => root.render(<Harness onHistory={onHistory} />));
}
beforeEach(() => {
  repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

function button(label: string) {
  const found = [...container.querySelectorAll('button')].find(item => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
}
async function click(label: string) { await act(async () => { button(label).click(); await idle(); }); }
function field(label: string) {
  const found = [...container.querySelectorAll('label')].find(item => item.textContent?.trim() === label);
  const control = found && (found.control ?? found.querySelector('input, select'));
  if (!control) throw new Error(`Missing field ${label}`);
  return control as HTMLInputElement | HTMLSelectElement;
}
async function type(label: string, value: string) {
  const control = field(label);
  await act(async () => {
    const prototype = control instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(control, value);
    control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}
async function submit() {
  await act(async () => { container.querySelector<HTMLFormElement>('form[aria-label="Save goal"]')!.requestSubmit(); await idle(); });
}
const goalCard = (label: string) => container.querySelector(`[aria-label="Goal for ${label}"]`);

it('adds a goal and shows the closest logged set with the remaining shortfall', async () => {
  await render([workout('a', [{ reps: 5, weight: 205 }, { reps: 3, weight: 230 }, { reps: 8, weight: 300, warmup: true }])]);
  expect(container.textContent).toContain('Goal progress comes only from regular sets you logged in completed workouts.');
  expect(container.textContent).toContain('No goals yet.');
  await click('Add goal');
  await type('Exercise name', 'Bench press');
  await type('Weight unit', 'lb');
  await type('Goal weight (lb)', '225');
  await type('Goal reps', '5');
  await submit();
  expect(store.getState().data.goals).toMatchObject([{ name: 'Bench press', unit: 'lb', weight: 225, reps: 5 }]);
  expect(container.querySelector('form[aria-label="Save goal"]')).toBeNull();
  expect(container.textContent).toContain('Goal saved.');
  const card = goalCard('Bench press (lb)')!;
  expect(card.textContent).toContain('Goal: 5\u00a0reps × 225\u00a0lb');
  expect(card.textContent).toContain('102\u00a0kg');
  expect(card.textContent).toContain('Best so far: 5\u00a0reps × 205\u00a0lb');
  expect(card.textContent).toContain('20\u00a0lb to go');
  // Voice control users say the words they see, so the name starts with "View workout".
  expect(button('View workout for best set of Bench press (lb)').textContent).toBe('View workout');
  expect(labelInNameMismatches(card)).toEqual([]);
});

it('shows the achieving set with its workout link and date', async () => {
  const onHistory = vi.fn();
  await render([workout('win', [{ reps: 6, weight: 230 }])], [goal()], onHistory);
  const card = goalCard('Bench press (lb)')!;
  // The converted weight follows the logged one, as on the goal and "Best so far" lines.
  expect(card.textContent).toContain('Achieved: 6\u00a0reps × 230\u00a0lb≈\u00a0104.5\u00a0kg in Workout win');
  expect(card.textContent).toContain(`Workout win on ${fullDayText(finished)}`);
  expect(labelInNameMismatches(card)).toEqual([]);
  await click('View workout for achieving set of Bench press (lb)');
  expect(onHistory).toHaveBeenCalledWith('win');
});

it('writes plain bodyweight in lower case where it continues a goal sentence', async () => {
  await render([workout('bw', [{ reps: 8, weight: 0 }], { bodyweight: true, name: 'Pull-up' })],
    [goal({ name: 'Pull-up', bodyweight: true, weight: 0, reps: 10 })]);
  const text = goalCard('Pull-up (lb, bodyweight)')!.textContent;
  expect(text).toContain('Goal: 10\u00a0reps × bodyweight');
  expect(text).toContain('Best so far: 8\u00a0reps × bodyweight');
  expect(text).not.toContain('Bodyweight');
});

it('says when no regular sets exist yet and never counts warm-ups or other units', async () => {
  await render([workout('warm', [{ reps: 10, weight: 300, warmup: true }])], [goal()]);
  expect(goalCard('Bench press (lb)')!.textContent).toContain('No regular sets logged yet for this exact name and unit.');
});

it('explains an empty goal whose name and unit have sets under the other bodyweight setting', async () => {
  await render([workout('bw', [{ reps: 8, weight: 0 }], { bodyweight: true, name: 'Pull-up' }),
    workout('loaded', [{ reps: 5, weight: 100 }])],
  [goal({ id: 'loaded-goal', name: 'Pull-up', weight: 25, reps: 5 }), goal({ id: 'bw-goal', bodyweight: true, weight: 0, reps: 10 })]);
  // "No regular sets ... for this exact name and unit" alone was false here: both have sets in lb.
  expect(goalCard('Pull-up (lb)')!.textContent).toContain(
    'No regular sets logged yet for this goal. Pull-up sets in lb were logged as a bodyweight exercise, which a loaded goal does not count.');
  expect(goalCard('Bench press (lb, bodyweight)')!.textContent).toContain(
    'No regular sets logged yet for this goal. Bench press sets in lb were logged with a loaded weight, which a bodyweight goal does not count.');
});

it('explains an empty goal whose name has sets only in the other unit, without converting them', async () => {
  await render([workout('row', [{ reps: 10, weight: 135 }], { name: 'Row' }),
    workout('bw', [{ reps: 8, weight: 0 }], { bodyweight: true, name: 'Pull-up' }),
    { ...workout('kg', [{ reps: 5, weight: 20 }], { name: 'Pull-up' }), unit: 'kg' }],
  [goal({ id: 'row-goal', name: 'Row', unit: 'kg', weight: 60, reps: 10 }), goal({ id: 'pull-goal', name: 'Pull-up', weight: 25, reps: 5 })]);
  // 135 lb is about 61 kg, past the goal, but a kg goal never counts lb sets.
  expect(goalCard('Row (kg)')!.textContent).toContain(
    'No regular sets logged yet for this goal. Row sets were logged in lb, which a goal in kg does not count.');
  expect(goalCard('Pull-up (lb)')!.textContent).toContain('No regular sets logged yet for this goal. Pull-up sets in lb were logged '
    + 'as a bodyweight exercise, which a loaded goal does not count. Pull-up sets were logged in kg, which a goal in lb does not count.');
});

it('describes rep and weight shortfalls together', async () => {
  await render([workout('a', [{ reps: 2, weight: 200 }])], [goal()]);
  expect(goalCard('Bench press (lb)')!.textContent).toContain('25\u00a0lb and 3\u00a0more\u00a0reps to go');
});

it('says an assisted shortfall is assistance to remove, not weight to add', async () => {
  await render([
    workout('chin', [{ reps: 6, weight: -20 }], { bodyweight: true, name: 'Chin-up' }),
    workout('dip', [{ reps: 5, weight: -20 }], { bodyweight: true, name: 'Dip' }),
    workout('pull', [{ reps: 5, weight: -15 }], { bodyweight: true, name: 'Pull-up' }),
  ], [
    goal({ id: 'chin-goal', name: 'Chin-up', bodyweight: true, weight: -10, reps: 6 }),
    goal({ id: 'dip-goal', name: 'Dip', bodyweight: true, weight: 10, reps: 8 }),
    goal({ id: 'pull-goal', name: 'Pull-up', bodyweight: true, weight: 0, reps: 5 }),
  ]);
  // "10 lb to go" read as 10 lb more load, the opposite of what an assisted lifter must change.
  expect(goalCard('Chin-up (lb, bodyweight)')!.textContent).toContain('— 10\u00a0lb less assist to go.');
  expect(goalCard('Pull-up (lb, bodyweight)')!.textContent).toContain('— 15\u00a0lb less assist to go.');
  expect(goalCard('Dip (lb, bodyweight)')!.textContent).toContain('— 20\u00a0lb less assist, 10\u00a0lb added and 3\u00a0more\u00a0reps to go.');
});

it('states a small remaining gap exactly instead of rounding it to 0 or showing subtraction noise', async () => {
  await render([
    workout('bench', [{ reps: 5, weight: 100 }]),
    workout('row', [{ reps: 5, weight: 100 }], { name: 'Row' }),
    workout('chin', [{ reps: 5, weight: -20 }], { bodyweight: true, name: 'Chin-up' }),
    workout('dip', [{ reps: 5, weight: -20.1 }], { bodyweight: true, name: 'Dip' }),
  ], [
    goal({ id: 'bench-goal', weight: 100.1 }),
    goal({ id: 'row-goal', name: 'Row', weight: 100.001 }),
    goal({ id: 'chin-goal', name: 'Chin-up', bodyweight: true, weight: -10.001, reps: 5 }),
    goal({ id: 'dip-goal', name: 'Dip', bodyweight: true, weight: 0.001, reps: 5 }),
  ]);
  // 100.1 - 100 is 0.09999999999999432 in binary; rounding to 2 decimals hid that but also turned 0.001 into "0 lb".
  expect(goalCard('Bench press (lb)')!.textContent).toContain('— 0.1\u00a0lb to go.');
  expect(goalCard('Row (lb)')!.textContent).toContain('— 0.001\u00a0lb to go.');
  expect(goalCard('Chin-up (lb, bodyweight)')!.textContent).toContain('— 9.999\u00a0lb less assist to go.');
  expect(goalCard('Dip (lb, bodyweight)')!.textContent).toContain('— 20.1\u00a0lb less assist and 0.001\u00a0lb added to go.');
});

it('edits a goal with its opening revision and keeps the draft when saved goals changed', async () => {
  await render([], [goal()]);
  await click('Edit goal for Bench press (lb)');
  await type('Goal reps', '3');
  // Another tab changes the library after the editor opened.
  await act(async () => { await store.getState().createGoal({ name: 'Row', unit: 'lb', weight: 100, reps: 8 }); });
  await submit();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Saved goals changed');
  expect((field('Goal reps') as HTMLInputElement).value).toBe('3');
  await click('Reopen goal');
  expect((field('Goal reps') as HTMLInputElement).value).toBe('5');
  await type('Goal reps', '4');
  await submit();
  expect(store.getState().data.goals?.find(item => item.id === 'g1')).toMatchObject({ reps: 4, createdAt: 1 });
});

it('fills a tiny saved goal weight in ordinary decimals and saves it back unchanged', async () => {
  await render([], [goal({ weight: 1e-7 })]);
  await click('Edit goal for Bench press (lb)');
  // String(1e-7) is "1e-7", which reads as a code and invites a "correction".
  expect((field('Goal weight (lb)') as HTMLInputElement).value).toBe('0.0000001');
  await submit();
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect((await repository.load()).goals![0]).toMatchObject({ id: 'g1', weight: 1e-7, reps: 5 });
});

it('rejects blank values instead of saving zero', async () => {
  await render([]);
  await click('Add goal');
  await type('Exercise name', 'Squat');
  await type('Goal reps', '5');
  await submit();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Enter a weight');
  expect(store.getState().data.goals).toBeUndefined();
});

it('deletes a goal only after confirmation', async () => {
  await render([], [goal()]);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  await click('Delete goal for Bench press (lb)');
  expect(store.getState().data.goals).toHaveLength(1);
  await click('Delete goal for Bench press (lb)');
  expect(confirm).toHaveBeenLastCalledWith('Delete the goal for Bench press (lb)? Logged workouts stay saved.');
  expect(store.getState().data.goals).toEqual([]);
  expect(container.textContent).toContain('Goal deleted.');
});

it('adds a bodyweight goal from the exercise detail view and keeps it separate from loaded entries', async () => {
  await render([
    workout('bw', [{ reps: 8, weight: -20 }, { reps: 5, weight: 10 }], { bodyweight: true, name: 'Pull-up' }),
    workout('loaded', [{ reps: 6, weight: 40 }], { name: 'Pull-up' }),
  ]);
  await click('Open details for Pull-up (lb, bodyweight)');
  await click('Add goal');
  expect((field('Exercise name') as HTMLInputElement).value).toBe('Pull-up');
  expect((field('Bodyweight exercise') as HTMLInputElement).checked).toBe(true);
  await type('Added weight (lb)', '25');
  await type('Goal reps', '5');
  await submit();
  expect(store.getState().data.goals).toMatchObject([{ name: 'Pull-up', unit: 'lb', bodyweight: true, weight: 25, reps: 5 }]);
  const card = goalCard('Pull-up (lb, bodyweight)')!;
  expect(card.textContent).toContain('Goal: 5\u00a0reps × +25\u00a0lb');
  expect(card.textContent).toContain('Best so far: 5\u00a0reps × +10\u00a0lb');
  expect(card.textContent).toContain('15\u00a0lb to go');
});

it('lists goals read-only when no store is connected', async () => {
  await repository.save(0, { ...emptyWorkoutData(), goals: [goal()] });
  await store.getState().load();
  await act(async () => root.render(<WorkoutProgress data={store.getState().data} available onHome={() => {}} onWorkout={() => {}} onHistory={() => {}} />));
  expect(goalCard('Bench press (lb)')).not.toBeNull();
  expect(container.querySelector('button[aria-label="Edit goal for Bench press (lb)"]')).toBeNull();
});

it('suggests catalog and previously logged exercise names via a datalist while allowing custom names', async () => {
  await render([
    workout('w1', [{ reps: 8, weight: 100 }], { name: 'Custom Cable Crossover' }),
  ]);
  await click('Add goal');
  const input = field('Exercise name') as HTMLInputElement;
  const listId = input.getAttribute('list');
  expect(listId).toBeTruthy();

  const datalist = container.querySelector<HTMLDataListElement>('datalist');
  expect(datalist).toBeTruthy();
  expect(datalist!.id).toBe(listId);

  const options = [...datalist!.querySelectorAll('option')].map(opt => opt.value);
  // Catalog exercises are suggested
  expect(options).toContain('Bench press');
  expect(options).toContain('Back squat');
  expect(options).toContain('Deadlift');
  // Previously logged exercise names are suggested
  expect(options).toContain('Custom Cable Crossover');

  // Custom name not in catalog or previous exercises is still allowed
  await type('Exercise name', 'My Special Lift');
  await type('Goal weight (lb)', '150');
  await type('Goal reps', '10');
  await submit();

  expect(store.getState().data.goals).toMatchObject([{ name: 'My Special Lift', unit: 'lb', weight: 150, reps: 10 }]);
  expect(goalCard('My Special Lift (lb)')).not.toBeNull();
});

it('restores focus to the Add goal button after canceling the goal form', async () => {
  await render([]);
  const addBtn = button('Add goal');
  addBtn.focus();
  expect(document.activeElement).toBe(addBtn);
  await click('Add goal');
  expect(document.activeElement).not.toBe(addBtn);
  await click('Cancel');
  expect(document.activeElement).toBe(button('Add goal'));
});

it('associates bodyweight assistance hint with the added weight input via aria-describedby', async () => {
  await render([]);
  await click('Add goal');
  const bwCheckbox = field('Bodyweight exercise') as HTMLInputElement;
  await act(async () => { bwCheckbox.click(); });
  const weightInput = field('Added weight (lb)') as HTMLInputElement;
  const descId = weightInput.getAttribute('aria-describedby');
  expect(descId).toBeTruthy();
  const desc = document.getElementById(descId!);
  expect(desc?.textContent).toContain('Enter added weight');
});

it.each(['new', 'existing'] as const)('keeps a changed %s goal when discard is declined and closes only after confirmation', async kind => {
  const existing = kind === 'existing';
  await render([], existing ? [goal()] : []);
  const saved = store.getState().data;
  await click(existing ? 'Edit goal for Bench press (lb)' : 'Add goal');
  await type('Exercise name', 'Unsaved press goal');
  await type('Weight unit', 'kg');
  await type('Goal weight (kg)', '125');
  await type('Goal reps', '7');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);

  await click('Cancel');

  expect(confirm).toHaveBeenCalledWith(DISCARD_MESSAGE);
  expect(container.querySelector('form[aria-label="Save goal"]')).not.toBeNull();
  expect(field('Exercise name').value).toBe('Unsaved press goal');
  expect(field('Weight unit').value).toBe('kg');
  expect(field('Goal weight (kg)').value).toBe('125');
  expect(field('Goal reps').value).toBe('7');
  expect(store.getState().data).toBe(saved);

  await click('Cancel');

  expect(confirm).toHaveBeenCalledTimes(2);
  expect(container.querySelector('form[aria-label="Save goal"]')).toBeNull();
  expect(store.getState().data).toBe(saved);
  expect(document.activeElement).toBe(button(existing ? 'Edit goal for Bench press (lb)' : 'Add goal'));
});

it.each(['new', 'existing'] as const)('closes an untouched %s goal without a discard prompt', async kind => {
  const existing = kind === 'existing';
  await render([], existing ? [goal()] : []);
  const saved = store.getState().data;
  await click(existing ? 'Edit goal for Bench press (lb)' : 'Add goal');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

  await click('Cancel');

  expect(confirm).not.toHaveBeenCalled();
  expect(container.querySelector('form[aria-label="Save goal"]')).toBeNull();
  expect(store.getState().data).toBe(saved);
});

it.each(['new', 'existing'] as const)('closes a reverted %s goal without a discard prompt', async kind => {
  const existing = kind === 'existing';
  await render([], existing ? [goal()] : []);
  await click(existing ? 'Edit goal for Bench press (lb)' : 'Add goal');
  const original = field('Exercise name').value;
  await type('Exercise name', 'Temporary change');
  await type('Exercise name', original);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

  await click('Cancel');

  expect(confirm).not.toHaveBeenCalled();
  expect(container.querySelector('form[aria-label="Save goal"]')).toBeNull();
});

it('keeps a rejected goal draft and its error when discard is declined', async () => {
  await render([]);
  await click('Add goal');
  await type('Exercise name', 'Bench press');
  await type('Goal reps', '5');
  await submit();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Enter a weight');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);

  await click('Cancel');

  expect(confirm).toHaveBeenCalledWith(DISCARD_MESSAGE);
  expect(field('Exercise name').value).toBe('Bench press');
  expect(field('Goal reps').value).toBe('5');
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Enter a weight');
  expect(store.getState().data.goals).toBeUndefined();

  await click('Cancel');
  expect(container.querySelector('form[aria-label="Save goal"]')).toBeNull();
  expect(store.getState().data.goals).toBeUndefined();
});

// A checkbox beside its label left a 13 px square to tap; index.css gives a label wrapping its checkbox a 44 px row.
it('makes the whole Bodyweight exercise row the checkbox target, as every other checkbox in the app is', async () => {
  await render([]);
  await click('Add goal');
  const checkbox = field('Bodyweight exercise') as HTMLInputElement;
  expect(checkbox.type).toBe('checkbox');
  expect(checkbox.parentElement?.tagName).toBe('LABEL');
  expect(checkbox.parentElement?.textContent?.trim()).toBe('Bodyweight exercise');
  await act(async () => { (checkbox.parentElement as HTMLLabelElement).click(); });
  expect(checkbox.checked).toBe(true);
});
