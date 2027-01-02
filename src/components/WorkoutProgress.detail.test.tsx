import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useStore } from 'zustand';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { WeightUnit, Workout, WorkoutData } from '@/types/workout';
import { WorkoutProgress } from './WorkoutProgress';
import { createUnsavedChanges, DISCARD_MESSAGE, UnsavedChangesContext, type UnsavedChanges } from './unsavedChanges';
import { dayTimeText } from '@/core/dateText';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
const now = new Date(2026, 10, 6, 12).getTime();

function workout(id: string, month: number, weight: number, options: { name?: string; unit?: WeightUnit; warmupOnly?: boolean } = {}): Workout {
  const sets = options.warmupOnly ? [{ id: `${id}-warmup`, weight: 20, reps: 10, kind: 'warmup' as const }] :
    [{ id: `${id}-warmup`, weight: 20, reps: 10, kind: 'warmup' as const }, { id: `${id}-set`, weight, reps: 5 }];
  return { id, name: `Workout ${id}`, startedAt: 0, finishedAt: new Date(2026, month, 6, 10).getTime(), unit: options.unit ?? 'kg',
    exercises: [{ id: `${id}-exercise`, name: options.name ?? 'Bench press', sets }] };
}
const history = [
  workout('old', 2, 150), workout('recent', 10, 80),
  workout('pounds', 10, 200, { unit: 'lb' }),
  workout('lower', 10, 60, { name: 'bench press' }),
];
const data = (items: Workout[] = history, revision = 1): WorkoutData => ({ version: 3, revision, active: null, history: items });

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(now);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

async function render(source: WorkoutData, onHistory = vi.fn()) {
  await act(async () => root.render(<WorkoutProgress data={source} available onHome={() => {}} onWorkout={() => {}} onHistory={onHistory} />));
}
function button(label: string) {
  const found = [...container.querySelectorAll('button')].find(item => (item.getAttribute('aria-label') ?? item.textContent) === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
}
async function click(label: string) { await act(async () => button(label).click()); }
async function selectPeriod(value: string) {
  const control = container.querySelector<HTMLSelectElement>('#progress-period')!;
  await act(async () => { control.value = value; control.dispatchEvent(new Event('change', { bubbles: true })); });
}
const entries = () => [...container.querySelectorAll('[aria-label="Completed workouts for this exercise"] article')];
const emptyState = () => [...container.querySelector('[data-progress-status]')?.querySelectorAll('h2, p') ?? []].map(item => item.textContent);
/** How many times a phrase appears on the rendered screen; each empty state should say its message once. */
const occurrences = (text: string) => container.textContent!.split(text).length - 1;

it('lists each exact name and unit group and opens its detail view and back', async () => {
  await render(data());
  const list = container.querySelector('[aria-label="Exercises"]')!;
  expect([...list.querySelectorAll('button')].map(item => item.getAttribute('aria-label'))).toEqual([
    'Open details for Bench press (kg)', 'Open details for Bench press (lb)', 'Open details for bench press (kg)',
  ]);
  await click('Open details for Bench press (kg)');
  expect(container.querySelector('h1')?.textContent).toBe('Bench press (kg)');
  expect(document.activeElement).toBe(container.querySelector('h1'));
  expect(container.querySelector('[aria-label="Exercises"]')).toBeNull();
  expect(container.querySelector('[aria-label="Heaviest logged set"]')?.textContent).toContain('150\u00a0kg × 5\u00a0reps');
  expect(container.querySelector('svg[role="img"] desc')?.textContent).toContain('2 completed workouts');
  expect(entries().map(entry => entry.querySelector('h3')?.textContent)).toEqual(['Workout recent', 'Workout old']);
  expect(entries()[0].textContent).toContain('Warm-up · 10 reps × 20 kg');
  expect(entries()[0].textContent).toContain('Regular · 5 reps × 80 kg');
  expect(container.textContent).not.toContain('200 lb');
  expect(container.textContent).not.toContain('60 kg');
  await click('Back to Progress');
  expect(container.querySelector('h1')?.textContent).toBe('Progress');
  expect(document.activeElement).toBe(button('Open details for Bench press (kg)'));
});

// The row's aria-label replaces its content as the spoken name, so the workout count shown
// beside the exercise was never announced. It is now the row's description.
it('describes each exercise row with its visible workout count', async () => {
  await render(data());
  const rows = [...container.querySelector('[aria-label="Exercises"]')!.querySelectorAll('button')];
  expect(rows.map(row => (row.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
    .map(id => document.getElementById(id)?.textContent).join(' '))).toEqual(['2 workouts', '1 workout', '1 workout']);
});

it('links each history entry to its workout and filters history with the selected period', async () => {
  const onHistory = vi.fn();
  await render(data(), onHistory);
  await click('Open details for Bench press (kg)');
  const recent = entries()[0].querySelector('button')!;
  expect(recent.getAttribute('aria-label')).toBe(`View workout Workout recent from ${dayTimeText(new Date(2026, 10, 6, 10).getTime())}`);
  await act(async () => recent.click());
  expect(onHistory).toHaveBeenLastCalledWith('recent');
  await selectPeriod('month');
  expect(container.querySelector('h1')?.textContent).toBe('Bench press (kg)');
  expect(entries()).toHaveLength(1);
  expect(container.querySelector('[aria-label="Heaviest logged set"]')?.textContent).toContain('80\u00a0kg');
  await selectPeriod('all');
  expect(entries()).toHaveLength(2);
});

it('includes warm-up-only workouts in history but explains missing regular sets in a period', async () => {
  const items = [workout('old', 2, 150), workout('warm', 10, 0, { warmupOnly: true })];
  await render(data(items));
  await click('Open details for Bench press (kg)');
  await selectPeriod('month');
  expect(emptyState()).toEqual(['No regular sets in this period', 'Earlier records for this exercise are still saved.']);
  expect(occurrences('No regular sets')).toBe(1);
  expect(entries()).toHaveLength(1);
  expect(entries()[0].textContent).toContain('Warm-up');
});

it('pages long history and resets paging when the period changes', async () => {
  const items = Array.from({ length: 13 }, (_, index) => ({ ...workout(`w${index}`, 10, index + 1), finishedAt: now - (index + 1) * 60_000 }));
  await render(data(items));
  await click('Open details for Bench press (kg)');
  expect(entries()).toHaveLength(3);
  expect(container.textContent).toContain('Showing 3 of 13 completed workouts.');
  await click('Show more completed workouts');
  expect(entries()).toHaveLength(13);
  await selectPeriod('month');
  expect(entries()).toHaveLength(3);
});

it('explains deleted workouts when the open exercise no longer has history', async () => {
  await render(data());
  await click('Open details for Bench press (lb)');
  await render(data(history.filter(item => item.id !== 'pounds'), 2));
  expect(container.querySelector('h1')?.textContent).toBe('Bench press (lb)');
  expect(emptyState()).toEqual(['No completed workouts left for this exercise',
    'Workouts with this exact name and unit may have been deleted or renamed.']);
  expect(container.querySelector('[aria-label="Heaviest logged set"]')).toBeNull();
  await click('Back to Progress');
  expect(container.querySelector('h1')?.textContent).toBe('Progress');
});

it('focuses the Progress heading after Back when the open exercise has no row left to return to', async () => {
  // The top link and the empty state's button both go back.
  for (const index of [0, 1]) {
    await render(data());
    await click('Open details for Bench press (lb)');
    await render(data(history.filter(item => item.id !== 'pounds'), 2));
    const backs = [...container.querySelectorAll('button')].filter(item => item.textContent === 'Back to Progress');
    expect(backs).toHaveLength(2);
    await act(async () => backs[index].click());
    expect(container.querySelector('h1')?.textContent).toBe('Progress');
    expect(document.activeElement).toBe(container.querySelector('h1'));
  }
});

it('shows weekly consistency on the Progress screen even without regular sets', async () => {
  await render(data([workout('warm', 10, 0, { warmupOnly: true })]));
  expect(container.querySelector('table[aria-label="Completed workouts per week"]')).not.toBeNull();
  expect(container.textContent).toContain('Log a regular set, not a warm-up, in your next workout to start your records.');
});

it('says a period has no sets once, without an empty completed-workouts list repeating it', async () => {
  await render(data([workout('old', 2, 150)]));
  await click('Open details for Bench press (kg)');
  await selectPeriod('month');
  expect(emptyState()).toEqual(['No regular sets in this period', 'Earlier records for this exercise are still saved.']);
  expect(container.textContent).not.toContain('No completed workouts');
  expect([...container.querySelectorAll('h2')].map(item => item.textContent)).not.toContain('Completed workouts');
  await click('Show all time');
  expect(entries()).toHaveLength(1);
});

it('asks for a regular set, not a longer period, when the open exercise has only warm-ups left', async () => {
  await render(data([workout('old', 2, 150), workout('warm', 10, 0, { warmupOnly: true })]));
  await click('Open details for Bench press (kg)');
  await render(data([workout('warm', 10, 0, { warmupOnly: true })], 2));
  expect(emptyState()).toEqual(['No regular sets logged yet', 'Log a regular set of this exercise, not a warm-up, to start its records.']);
  expect(entries()).toHaveLength(1);
  await selectPeriod('month');
  expect(emptyState()).toEqual(['No regular sets logged yet', 'Log a regular set of this exercise, not a warm-up, to start its records.']);
  expect(container.querySelector('[data-progress-status]')?.textContent).not.toContain('Show all time');
});

function EditableProgress({ store, registry }: { store: WorkoutStore; registry: UnsavedChanges }) {
  const state = useStore(store);
  return <UnsavedChangesContext.Provider value={registry}>
    <WorkoutProgress data={state.data} available store={store} onHistory={() => {}} />
  </UnsavedChangesContext.Provider>;
}

async function renderEditable(existing = false) {
  const repository = createWorkoutRepository(new IDBFactory());
  const store = createWorkoutStore(repository);
  await repository.save(0, { ...data(history, 0), version: 8, ...(existing ? { goals: [
    { id: 'goal', name: 'Bench press', unit: 'kg', weight: 100, reps: 5, createdAt: 1 },
  ] } : {}) });
  await store.getState().load();
  const registry = createUnsavedChanges();
  await act(async () => root.render(<EditableProgress store={store} registry={registry} />));
  return { store, registry };
}

function goalInput(label: string) {
  const field = [...container.querySelectorAll('label')].find(item => item.textContent?.trim() === label)?.control;
  if (!(field instanceof HTMLInputElement)) throw new Error(`Missing goal input ${label}`);
  return field;
}

async function changeGoalInput(label: string, value: string) {
  const input = goalInput(label);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const openDetail = 'Open details for Bench press (kg)';

it.each([
  ['overview', false], ['overview', true], ['detail', false], ['detail', true],
] as const)('guards leaving %s with an edited goal (existing: %s)', async (place, existing) => {
  const { store, registry } = await renderEditable(existing);
  const saved = store.getState().data;
  if (place === 'detail') await click(openDetail);
  await click(existing ? 'Edit goal for Bench press (kg)' : 'Add goal');
  await changeGoalInput('Goal reps', '8');
  expect(registry.forms.size).toBe(1);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  const destination = place === 'detail' ? 'Back to Progress' : openDetail;

  await click(destination);

  expect(confirm).toHaveBeenCalledWith(DISCARD_MESSAGE);
  expect(container.querySelector('h1')?.textContent).toBe(place === 'detail' ? 'Bench press (kg)' : 'Progress');
  expect(goalInput('Goal reps').value).toBe('8');
  expect(registry.forms.size).toBe(1);
  expect(store.getState().data).toBe(saved);

  await click(destination);

  expect(confirm).toHaveBeenCalledTimes(2);
  expect(container.querySelector('h1')?.textContent).toBe(place === 'detail' ? 'Progress' : 'Bench press (kg)');
  expect(container.querySelector('form[aria-label="Save goal"]')).toBeNull();
  expect(registry.forms.size).toBe(0);
  expect(store.getState().data).toBe(saved);
  expect(document.activeElement).toBe(place === 'detail' ? button(openDetail) : container.querySelector('h1'));
});

it.each(['overview', 'detail'] as const)('allows %s navigation after a goal draft is reverted', async place => {
  const { registry } = await renderEditable();
  if (place === 'detail') await click(openDetail);
  await click('Add goal');
  await changeGoalInput('Goal reps', '8');
  await changeGoalInput('Goal reps', '');
  expect(registry.forms.size).toBe(0);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

  await click(place === 'detail' ? 'Back to Progress' : openDetail);

  expect(confirm).not.toHaveBeenCalled();
  expect(container.querySelector('h1')?.textContent).toBe(place === 'detail' ? 'Progress' : 'Bench press (kg)');
});

it.each(['overview', 'detail'] as const)('allows %s navigation after saving a goal', async place => {
  const { store, registry } = await renderEditable(true);
  if (place === 'detail') await click(openDetail);
  await click('Edit goal for Bench press (kg)');
  await changeGoalInput('Goal reps', '8');
  await act(async () => {
    container.querySelector<HTMLFormElement>('form[aria-label="Save goal"]')!.requestSubmit();
    if (store.getState().busy) await new Promise<void>(resolve => {
      const stop = store.subscribe(state => { if (!state.busy) { stop(); resolve(); } });
    });
  });
  expect(store.getState().data.goals?.[0].reps).toBe(8);
  expect(registry.forms.size).toBe(0);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

  await click(place === 'detail' ? 'Back to Progress' : openDetail);

  expect(confirm).not.toHaveBeenCalled();
  expect(container.querySelector('h1')?.textContent).toBe(place === 'detail' ? 'Progress' : 'Bench press (kg)');
});
