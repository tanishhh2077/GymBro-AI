import { createMitraStore } from '@/store/mitraStore';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorkoutData } from '@/types/workout';
import { emptyWorkoutData, nextRevisionSnapshot, workoutSnapshot } from '@/core/workouts';
import { MAX_LIBRARY_BYTES } from '@/core/librarySize';
import { fillToLibraryLimit, worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';
import { LibraryCapacityNote } from './LibraryCapacityNote';
import { Home } from '@/home/Home';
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
it('reuses the size a save checked instead of serializing the log again', async () => {
  const near = fillToLibraryLimit(worstCaseLibrary(0), worstCaseWorkout, Math.ceil(MAX_LIBRARY_BYTES * 0.95)) as WorkoutData;
  await render(near);
  const measured = host.textContent;
  expect(measured).toMatch(/^Your workout log is 95% full/);
  // The repository hands the screen the copy nextRevisionSnapshot made, so test that copy and a fresh check.
  const checked = workoutSnapshot(near), saved = nextRevisionSnapshot(workoutSnapshot(finished(899)));
  const stringify = vi.spyOn(JSON, 'stringify');
  try {
    await render(checked);
    expect(host.textContent).toBe(measured);
    await render(saved);
    expect(host.textContent).toBe('');
    expect(stringify).not.toHaveBeenCalled();
  } finally { stringify.mockRestore(); }
});
it('shows the capacity note on Home', async () => {
  const none = () => undefined;
  await act(async () => root.render(<Home mitra={createMitraStore(null, 'guest')} onMitraChange={async () => null} data={finished(950)} available busy={false} newId={() => 'x'} onSore={none} onDesk={none} onLift={none}
    onOpenDraft={none} onCheckForm={none} onProgress={none} onFuture={none} onBackup={none} />));
  expect(host.textContent).toContain('Your workout log is 95% full');
});
