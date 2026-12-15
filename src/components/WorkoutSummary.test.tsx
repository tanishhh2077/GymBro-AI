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
  const sets = [...container.querySelectorAll('section[aria-labelledby="summary-sets"] li')].map(li => li.textContent);
  expect(sets).toEqual(['1. 8 reps × bodyweight', '2. 6 reps × −20 kg assist (≈ −44 lb assist)']);
  // A label that starts with the word keeps its capital.
  expect(container.textContent).toContain('Bodyweight exercise');
  expect(container.textContent).toContain('Bodyweight sets');
});
