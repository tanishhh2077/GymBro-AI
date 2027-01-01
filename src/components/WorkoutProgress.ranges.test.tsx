import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Workout, WorkoutData } from '@/types/workout';
import { localDateTime } from './trainingDetailText';
import { WorkoutProgress } from './WorkoutProgress';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
const now = new Date(2026, 10, 6, 12).getTime();

function workout(id: string, month: number, weight: number, reps = 5, name = 'Bench press', unit: 'kg' | 'lb' = 'kg'): Workout {
  return { id, name: id, startedAt: 0, finishedAt: new Date(2026, month, 6, 10).getTime(), unit,
    exercises: [{ id: `${id}-exercise`, name, sets: [
      { id: `${id}-set`, weight, reps },
      { id: `${id}-warmup`, weight: 999, reps: 999, kind: 'warmup' },
    ] }] };
}
const data: WorkoutData = { version: 3, revision: 1, active: null, history: [
  workout('old', 2, 150, 20), workout('six', 5, 120, 15),
  workout('three', 8, 100, 10), workout('recent', 10, 80, 8),
  workout('row', 2, 70, 5, 'Row', 'lb'),
] };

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

async function render(onHistory = vi.fn(), source = data) {
  await act(async () => root.render(<WorkoutProgress data={source} available onHome={() => {}}
    onWorkout={() => {}} onHistory={onHistory} />));
}
async function select(id: string, value: string) {
  const control = container.querySelector<HTMLSelectElement>(`#${id}`);
  expect(control, `Missing ${id} selector`).not.toBeNull();
  await act(async () => {
    control!.value = value;
    control!.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
function rows(label: string) { return container.querySelectorAll(`table[aria-label="${label}"] tbody tr`); }

it('defaults to all time and filters cards, chart, both tables, counts and record source links together', async () => {
  const onHistory = vi.fn();
  const before = JSON.stringify(data);
  await render(onHistory);
  expect(container.querySelector<HTMLSelectElement>('#progress-period')?.value).toBe('all');
  expect(container.querySelector('[aria-label="Heaviest logged set"]')?.textContent).toContain('150\u00a0kg');
  for (const [period, count, weight, reps, source] of [
    ['month', 1, 80, 8, 'recent'], ['three-months', 2, 100, 10, 'three'],
    ['six-months', 3, 120, 15, 'six'], ['all', 4, 150, 20, 'old'],
  ] as const) {
    await select('progress-period', period);
    expect(container.querySelector('[aria-label="Heaviest logged set"]')?.textContent).toContain(`${weight}\u00a0kg`);
    expect(container.querySelector('[aria-label="Most reps in a set"]')?.textContent).toContain(`${reps}\u00a0reps`);
    expect(container.textContent).toContain(count === 1 ? '1 completed workout with 1 regular set in kg.' : `${count} completed workouts with ${count} regular sets in kg.`);
    expect(rows('Workout progress history')).toHaveLength(count);
    expect(rows('Rep records by weight')).toHaveLength(count);
    expect(container.querySelector('svg desc')?.textContent).toContain(count === 1 ? '1 completed workout in' : `${count} completed workouts`);
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="View workout for heaviest set"]')!.click());
    expect(onHistory).toHaveBeenLastCalledWith(source);
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="View workout for most reps"]')!.click());
    expect(onHistory).toHaveBeenLastCalledWith(source);
  }
  await select('progress-period', 'month');
  expect(container.textContent).toContain('Records for Last month');
  expect(JSON.stringify(data)).toBe(before);
});

it('keeps the exact exercise/unit selected when a period has no sets and restores its all-time records', async () => {
  await render();
  const key = JSON.stringify(['Row', 'lb']);
  await select('progress-exercise', key);
  await select('progress-period', 'month');
  expect(container.querySelector<HTMLSelectElement>('#progress-exercise')?.value).toBe(key);
  expect(container.querySelector('[data-progress-status]')?.textContent)
    .toBe('No regular sets in this periodEarlier records for Row (lb) are still saved.Show all time');
  expect(container.querySelector('svg[role="img"]')).toBeNull();
  expect(container.querySelector('table[aria-label="Workout progress history"]')).toBeNull();
  expect(container.querySelector('table[aria-label="Rep records by weight"]')).toBeNull();
  expect(container.querySelector('[aria-label="Heaviest logged set"]')).toBeNull();
  await select('progress-period', 'all');
  expect(container.querySelector<HTMLSelectElement>('#progress-exercise')?.value).toBe(key);
  expect(container.querySelector('[aria-label="Heaviest logged set"]')?.textContent).toContain('70\u00a0lb');
});

it('resets both table pages when the period changes', async () => {
  await render(vi.fn(), { ...data, history: Array.from({ length: 25 }, (_, index) => workout(`w${index}`, 10, index)) });
  for (const label of ['Show more workouts', 'Show more weight records']) {
    const button = [...container.querySelectorAll('button')].find(item => item.textContent === label)!;
    await act(async () => button.click());
  }
  expect(rows('Workout progress history')).toHaveLength(25);
  expect(rows('Rep records by weight')).toHaveLength(25);
  await select('progress-period', 'month');
  expect(rows('Workout progress history')).toHaveLength(20);
  expect(rows('Rep records by weight')).toHaveLength(20);
});

it('keeps the period cutoff time with its AM or PM', async () => {
  await render();
  await select('progress-period', 'month');
  // A narrow phone could end a line with "12:00:00" and start the next with "PM.".
  expect(container.querySelector('#progress-period + details p')?.textContent).toContain(` through ${localDateTime(now)}. Rolling`);
});

it('moves focus to the first revealed row when the last Show more takes its button away', async () => {
  await render(vi.fn(), { ...data, history: Array.from({ length: 25 }, (_, index) => workout(`w${index}`, 10, index)) });
  for (const [label, table] of [['Show more workouts', 'Workout progress history'], ['Show more weight records', 'Rep records by weight']]) {
    const button = [...container.querySelectorAll('button')].find(item => item.textContent === label)!;
    button.focus();
    await act(async () => button.click());
    expect(button.isConnected).toBe(false);
    // Row 21 is the first one the press revealed; its View button is the row's only control.
    expect(document.activeElement).toBe(rows(table)[20].querySelector('button'));
  }
});

it('moves focus to the period control when Show all time replaces the empty period', async () => {
  await render();
  await select('progress-exercise', JSON.stringify(['Row', 'lb']));
  await select('progress-period', 'month');
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === 'Show all time')!;
  button.focus();
  await act(async () => button.click());
  expect(container.querySelector<HTMLSelectElement>('#progress-period')?.value).toBe('all');
  expect(document.activeElement).toBe(container.querySelector('#progress-period'));
  // The exercise detail view has its own empty period.
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Open details for Row (lb)"]')!.click());
  expect(container.querySelector('h1')?.textContent).toBe('Row (lb)');
  await select('progress-period', 'month');
  const inDetail = [...container.querySelectorAll('button')].find(item => item.textContent === 'Show all time')!;
  inDetail.focus();
  await act(async () => inDetail.click());
  expect(document.activeElement).toBe(container.querySelector('#progress-period'));
});
