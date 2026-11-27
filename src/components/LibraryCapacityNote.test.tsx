import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { WorkoutData } from '@/types/workout';
import { emptyWorkoutData } from '@/core/workouts';
import { MAX_LIBRARY_BYTES } from '@/core/librarySize';
import { fillToLibraryLimit, worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';
import { LibraryCapacityNote } from './LibraryCapacityNote';
import { WorkoutHome } from './WorkoutHome';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const render = (data: WorkoutData) => act(async () => root.render(<LibraryCapacityNote data={data} />));
const finished = (count: number): WorkoutData => ({ ...emptyWorkoutData(), history: Array.from({ length: count }, (_, i) => ({
  id: `w${i}`, name: 'Upper', unit: 'kg', startedAt: 1, finishedAt: 2, exercises: [{ id: 'e', name: 'Bench', sets: [{ id: 's', reps: 5, weight: 60 }] }] })) });

it('stays hidden below 90% of both limits', async () => {
  await render(emptyWorkoutData());
  expect(host.textContent).toBe('');
  await render(finished(899));
  expect(host.textContent).toBe('');
});
it('names the fuller limit from 90% and says when the log is full', async () => {
  await render(finished(923));
  expect(host.textContent).toBe('Your workout log is 92% full: it holds up to 1000 finished workouts. ' +
    'Export a backup, then delete old workouts to make room. The app never removes history itself.');
  await render(finished(1000));
  expect(host.textContent).toMatch(/^Your workout log is full: it holds up to 1000 finished workouts\./);
});
it('reports storage use when the size limit is nearer', async () => {
  await render(fillToLibraryLimit(worstCaseLibrary(0), worstCaseWorkout, Math.ceil(MAX_LIBRARY_BYTES * 0.95)) as WorkoutData);
  expect(host.textContent).toBe('Your workout log is 95% full: it is near its storage limit. ' +
    'Export a backup, then delete old workouts or body log entries to make room. The app never removes history itself.');
  await render(fillToLibraryLimit(worstCaseLibrary(0), worstCaseWorkout) as WorkoutData);
  expect(host.textContent).toMatch(/^Your workout log is full: it has reached its storage limit\./);
});
it('does not call a log full while the old character cap still lets it save', async () => {
  const history = Array.from({ length: 120 }, (_, w) => ({ id: `w${w}`, name: 'W', unit: 'kg' as const, startedAt: 1, finishedAt: 2,
    exercises: [{ id: 'e', name: 'E', sets: Array.from({ length: 100 }, (_, s) => ({ id: `s${s}`, reps: 1, weight: 5e-324 })) }] }));
  await render({ ...emptyWorkoutData(), history });
  expect(host.textContent).toBe('');
});
it('shows the note with the training totals on Home', async () => {
  const none = () => undefined;
  await act(async () => root.render(<WorkoutHome data={finished(950)} available busy={false} onWorkout={none} onAnalyze={none}
    onHistory={none} onRoutines={none} onProgress={none} onBackup={none} />));
  expect(host.querySelector('[aria-label="Training totals"]')!.textContent).toContain('Your workout log is 95% full');
});
