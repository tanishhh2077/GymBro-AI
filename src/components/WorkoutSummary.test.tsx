import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import type { Workout } from '@/types/workout';
import { WorkoutSummary } from './WorkoutSummary';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

const pulls: Workout = { id: 'w', name: 'Pull day', unit: 'kg', startedAt: 0, finishedAt: 60_000,
  exercises: [{ id: 'e', name: 'Pull-up', bodyweight: true,
    sets: [{ id: 'a', reps: 8, weight: 0 }, { id: 'b', reps: 6, weight: -20 }] }] };

it('writes plain bodyweight in lower case after the reps in a logged-set line', async () => {
  await act(async () => root.render(<WorkoutSummary data={{ ...emptyWorkoutData(), history: [pulls] }} id="w" available
    onHome={() => {}} onHistory={() => {}} />));
  // The no-break spaces are checked below; this test reads the words.
  const sets = [...container.querySelectorAll('section[aria-labelledby="summary-sets"] li')].map(li => li.textContent!.replace(/\u00a0/g, ' '));
  expect(sets).toEqual(['1. 8 reps × bodyweight', '2. 6 reps × −20 kg assist (≈ −44 lb assist)']);
  // A label that starts with the word keeps its capital.
  expect(container.textContent).toContain('Bodyweight exercise');
  expect(container.textContent).toContain('Bodyweight sets');
});

// jsdom cannot measure line breaks, so these lock the markup that controls them: "_" marks a no-break space.
it('keeps each value with its unit and each converted weight with its ≈ on one line', async () => {
  const heavy: Workout = { id: 'h', name: 'Heavy day', unit: 'kg', startedAt: 0, finishedAt: 5_400_000,
    exercises: [{ id: 'x', name: 'Bench press', sets: [{ id: 'y', reps: 12, weight: 10000, rpe: 9.5 }] }, pulls.exercises[0]] };
  await act(async () => root.render(<WorkoutSummary data={{ ...emptyWorkoutData(), history: [heavy] }} id="h" available
    onHome={() => {}} onHistory={() => {}} />));
  const marked = (element: Element) => element.textContent!.replace(/\u00a0/g, '_');
  const sets = [...container.querySelectorAll('section[aria-labelledby="summary-sets"] li')].map(marked);
  expect(sets).toEqual(['1. 12_reps × 10000_kg (≈_22046_lb) · RPE_9.5', '1. 8_reps × bodyweight', '2. 6_reps × −20_kg_assist (≈_−44_lb_assist)']);
  const values = Object.fromEntries([...container.querySelectorAll('dl > div')].map(stat =>
    [stat.querySelector('dt')!.textContent, marked(stat.querySelector('dd')!)]));
  expect(values['Elapsed time']).toBe('1_h_30_min');
  expect(values['Logged volume']).toBe(`${(120_000).toLocaleString()}_kg`);
});

it('lets a stat too wide for half the row take the whole row instead of breaking inside its value', async () => {
  await act(async () => root.render(<WorkoutSummary data={{ ...emptyWorkoutData(), history: [pulls] }} id="w" available
    onHome={() => {}} onHistory={() => {}} />));
  // A wrapping flex row moves a stat whose unbroken value is wider than its half to a row of its own. The stat keeps
  // its automatic minimum width (no min-w-0) so the value is not squeezed, and max-w-full caps that minimum at the
  // row so a value longer than the whole screen still wraps inside its own line rather than running off it.
  expect(container.querySelector('dl')!.className).toContain('flex-wrap');
  for (const stat of container.querySelectorAll('dl > div')) {
    expect(stat.className).toContain('max-w-full');
    expect(stat.className).not.toContain('min-w-0');
  }
});
