import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Workout, WorkoutData } from '@/types/workout';
import { WorkoutProgress } from './WorkoutProgress';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
const finished = new Date(2026, 10, 2, 10).getTime();

function workout(id: string, weights: number[], bodyweight: boolean, offset = 0): Workout {
  return { id, name: `Workout ${id}`, unit: 'lb', startedAt: 0, finishedAt: finished + offset,
    exercises: [{ id: `${id}-e`, name: 'Pull-up', ...(bodyweight ? { bodyweight: true as const } : {}),
      sets: weights.map((weight, index) => ({ id: `${id}-s${index}`, reps: 5 + index, weight })) }] };
}
const data: WorkoutData = { version: 5, revision: 1, active: null, history: [
  workout('assisted', [-30, -20], true), workout('added', [20], true, 1000), workout('loaded', [100], false, 2000),
] };
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

async function render() {
  await act(async () => root.render(<WorkoutProgress data={data} available onHome={() => {}} onWorkout={() => {}} onHistory={() => {}} />));
}
async function open(label: string) {
  await act(async () => container.querySelector<HTMLButtonElement>(`button[aria-label="Open details for ${label}"]`)!.click());
}
const entries = () => [...container.querySelectorAll('[aria-label="Completed workouts for this exercise"] article')];

it('lists bodyweight and loaded entries of one name as separate labelled groups', async () => {
  await render();
  expect([...container.querySelectorAll('[aria-label="Exercises"] button')].map(item => item.getAttribute('aria-label')))
    .toEqual(['Open details for Pull-up (lb)', 'Open details for Pull-up (lb, bodyweight)']);
  // Every exercise is in pounds, so only the row that needs telling apart shows more than its name.
  expect([...container.querySelectorAll('[aria-label="Exercises"] button > span:first-of-type')].map(item => item.textContent))
    .toEqual(['Pull-up', 'Pull-up (lb, bodyweight)']);
});

it('shows added and assisted loads with formatted weights and only bodyweight history in its detail view', async () => {
  await render();
  await open('Pull-up (lb, bodyweight)');
  expect(container.querySelector('h1')?.textContent).toBe('Pull-up (lb, bodyweight)');
  expect(container.querySelector('[aria-label="Heaviest logged set"]')?.textContent).toContain('+20\u00a0lb × 5\u00a0reps');
  expect(container.querySelector('[aria-label="Most reps in a set"]')?.textContent).toContain('6\u00a0reps at −20\u00a0lb\u00a0assist');
  // The table may break before "assist" (see the 320 px test below), never between the weight and its unit.
  expect(container.querySelector('table[aria-label="Rep records by weight"]')?.textContent).toContain('−30\u00a0lb assist');
  expect(entries().map(entry => entry.querySelector('h3')?.textContent)).toEqual(['Workout added', 'Workout assisted']);
  expect(entries()[1].textContent).toContain('5 reps × −30 lb assist');
  expect(container.textContent).not.toContain('100 lb');
  expect(container.textContent).toContain('Added weight (lb); negative values are assistance');
});

it('keeps every assisted chart point inside the plot', async () => {
  await render();
  await open('Pull-up (lb, bodyweight)');
  const points = container.querySelector('svg[role="img"] polyline')!.getAttribute('points')!
    .split(' ').map(point => Number(point.split(',')[1]));
  expect(points.every(y => y >= 4 && y <= 96)).toBe(true);
});

it('shows the other unit in small display-only text next to records', async () => {
  await render();
  await open('Pull-up (lb)');
  expect(container.querySelector('[aria-label="Heaviest logged set"]')?.textContent).toContain('100\u00a0lb × 5\u00a0reps');
  // No-break spaces: Larger text in the narrow history table wrapped "≈ 109" away from "kg".
  expect(container.querySelector('[aria-label="Heaviest logged set"] .text-xs')?.textContent).toBe('≈\u00a045.5\u00a0kg');
  expect(container.querySelector('table[aria-label="Workout progress history"] .text-xs')?.textContent).toBe('≈\u00a045.5\u00a0kg');
  // The table's narrow column wrapped "1" away from "rep" and "240" away from "lb" at Larger text on a 360 px phone.
  expect(container.querySelector('table[aria-label="Workout progress history"] td:nth-child(2)')?.textContent).toBe('100\u00a0lb × 5\u00a0reps≈\u00a045.5\u00a0kg');
});

it('keeps each record card value with its unit so lines break only between values', async () => {
  await render();
  await open('Pull-up (lb, bodyweight)');
  // jsdom cannot measure line breaks; "_" marks a no-break space. At Larger text on a 320 px phone the cards broke
  // "10000 kg × 12" from "reps" and "8 reps at 9999.75" from "kg".
  const card = (label: string) => container.querySelector(`[aria-label="${label}"] p`)!.textContent!.replace(/\u00a0/g, '_');
  expect(card('Heaviest logged set')).toBe('+20_lb × 5_reps≈_+9_kg');
  expect(card('Most reps in a set')).toBe('6_reps at −20_lb_assist≈_−9_kg');
});

it('writes plain bodyweight in lower case only where it continues a sentence', async () => {
  const plain: WorkoutData = { version: 5, revision: 1, active: null, history: [workout('plain', [0], true)] };
  await act(async () => root.render(<WorkoutProgress data={plain} available onHome={() => {}} onWorkout={() => {}} onHistory={() => {}} />));
  await open('Pull-up (lb, bodyweight)');
  // The value starts the heaviest-set card and the table cell, so it stays a capitalised label there.
  expect(container.querySelector('[aria-label="Heaviest logged set"] p')?.textContent).toBe('Bodyweight × 5\u00a0reps');
  // A soft hyphen lets the one long word break as "Body-weight" in the 320 px rep records table at Larger text.
  expect(container.querySelector('table[aria-label="Rep records by weight"] td')?.textContent).toBe('Body\u00adweight');
  expect(container.querySelector('table[aria-label="Workout progress history"] td:nth-child(2)')?.textContent).toBe('Bodyweight × 5\u00a0reps');
  expect(container.querySelector('[aria-label="Most reps in a set"] p')?.textContent).toBe('5\u00a0reps at bodyweight');
  expect(container.querySelector('table[aria-label="Rep records by weight"] button')?.getAttribute('aria-label')).toBe('View record at bodyweight');
});

it('narrows the rep records table to fit a 320 px phone at Larger text without splitting a weight from its unit', async () => {
  await render();
  await open('Pull-up (lb, bodyweight)');
  // jsdom has no layout. In Chromium at 320 px with Larger text the table needed 290 px of a 280 px column and
  // scrolled sideways, and an unbreakable "−22.5 kg assist" alone took 128 px. "_" marks a no-break space: the weight
  // stays with its unit, but "assist" may take a line of its own.
  const table = container.querySelector('table[aria-label="Rep records by weight"]')!;
  const weights = [...table.querySelectorAll('tbody td:first-child')].map(cell => cell.textContent!.replace(/\u00a0/g, '_'));
  expect(weights).toContain('−30_lb assist≈_−13.5_kg');
  // Below the sm breakpoint the columns keep narrower gaps and the date none: the View button's spare touch width,
  // with its label at the right, is the gap after the date. "1002.5 lb", "1000" reps and "12/20/2026" then fit.
  const basePadding = (element: Element) => Number(/(?:^|\s)pr-([\d.]+)(?:\s|$)/.exec(element.className)?.[1] ?? 0);
  for (const row of table.querySelectorAll('tr')) {
    const [weight, reps, date] = [...row.children];
    expect([basePadding(weight), basePadding(reps), basePadding(date)]).toEqual([1.5, 1, 0]);
    for (const cell of [weight, reps, date]) expect(cell.className).toContain('sm:pr-4');
  }
  for (const button of table.querySelectorAll('button')) expect(button.className).toContain('justify-end');
});
