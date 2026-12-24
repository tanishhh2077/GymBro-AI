import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorkoutData } from '@/types/workout';
import { emptyWorkoutData } from '@/core/workouts';
import { localDateTime } from './trainingDetailText';
import { WeeklyTrainingSummary } from './WeeklyTrainingSummary';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement;
const now = Date.UTC(2026, 10, 6, 18);
beforeEach(() => { vi.spyOn(Date, 'now').mockReturnValue(now); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });
it('shows an explicit empty window, both unit totals and zero elapsed time', async () => {
  await act(async () => root.render(<WeeklyTrainingSummary data={emptyWorkoutData()} />));
  expect(container.textContent).toContain('No completed workouts in this seven-day window.');
  expect(container.textContent).toContain('Entered-load volume (lb)0\u00a0lb');
  expect(container.textContent).toContain('Entered-load volume (kg)0\u00a0kg');
  expect(container.textContent).toContain('Elapsed workout time0s');
});
it('keeps its entry-time window across data rerenders and refreshes on a fresh entry', async () => {
  const data: WorkoutData = { ...emptyWorkoutData(), history: [{ id: 'w', name: 'Synthetic', unit: 'kg',
    startedAt: now, finishedAt: now + 1000, exercises: [{ id: 'e', name: 'Row', sets: [{ id: 's', reps: 5, weight: 0 }] }] }] };
  await act(async () => root.render(<WeeklyTrainingSummary data={data} />));
  vi.mocked(Date.now).mockReturnValue(now + 2000);
  await act(async () => root.render(<WeeklyTrainingSummary data={{ ...data, revision: 1 }} />));
  expect(container.textContent).toContain('Completed workouts0');
  await act(async () => root.render(<WeeklyTrainingSummary key="new-entry" data={data} />));
  expect(container.textContent).toContain('Completed workouts1');
  expect(container.textContent).toContain('Actual sets1');
  expect(container.textContent).toContain('Elapsed workout time1s');
});
it('keeps the elapsed time and each volume with its unit on one line', async () => {
  const data: WorkoutData = { ...emptyWorkoutData(), history: [{ id: 'w', name: 'Synthetic', unit: 'kg',
    startedAt: now - 13_346_000, finishedAt: now, exercises: [{ id: 'e', name: 'Row', sets: [{ id: 's', reps: 5, weight: 1000 }] }] }] };
  await act(async () => root.render(<WeeklyTrainingSummary data={data} />));
  // jsdom cannot measure line breaks; "_" marks the no-break spaces that prevent them.
  const values = Object.fromEntries([...container.querySelectorAll('dl > div')].map(stat =>
    [stat.querySelector('dt')!.textContent, stat.querySelector('dd')!.textContent!.replace(/\u00a0/g, '_')]));
  expect(values['Elapsed workout time']).toBe('3h_42m_26s');
  expect(values['Entered-load volume (kg)']).toBe(`${(5000).toLocaleString()}_kg`);
  expect(values['Entered-load volume (lb)']).toBe('0_lb');
});
it('keeps each window time with its AM or PM', async () => {
  await act(async () => root.render(<WeeklyTrainingSummary data={emptyWorkoutData()} />));
  // At 320 px "8:34:46" ended one line and "PM." started the next.
  expect(container.querySelector('h2 + p')!.textContent)
    .toBe(`Finished from ${localDateTime(now - 7 * 86_400_000)} through ${localDateTime(now)}.`);
});
