import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { WorkoutData } from '@/types/workout';
import { emptyWorkoutData } from '@/core/workouts';
import { WorkoutHome } from './WorkoutHome';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const noop = () => {};
const render = (data: WorkoutData) => act(async () => root.render(<WorkoutHome data={data} available busy={false}
  onWorkout={noop} onRoutines={noop} onStartRoutine={noop} onHistory={noop} onBackup={noop} />));
/** The accessible description: the text of every element aria-describedby names, in order. */
const description = (element: Element) => (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
  .map(id => document.getElementById(id)?.textContent ?? '').join(' ');

// The slab's aria-label replaces its content as the spoken name, so the detail line under the
// title (the active workout's name) was never announced. It is now the button's description.
it('describes the start slab with its visible detail line', async () => {
  await render(emptyWorkoutData());
  const start = host.querySelector('.training-start')!;
  expect(start.getAttribute('aria-label')).toBe('Start workout');
  expect(description(start)).toBe('Add exercises as you go.');
});

it('describes the resume slab with the active workout name', async () => {
  await render({ ...emptyWorkoutData(), active: { id: 'a', name: 'Synthetic leg day', unit: 'kg', startedAt: 1, finishedAt: null, exercises: [] } });
  const resume = host.querySelector('.training-start')!;
  expect(resume.getAttribute('aria-label')).toBe('Resume workout');
  expect(description(resume)).toBe('Synthetic leg day');
});
