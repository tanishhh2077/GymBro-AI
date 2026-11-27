import { expect, it, vi } from 'vitest';
import type { Workout, WorkoutData } from '@/types/workout';
import { emptyWorkoutData, validateWorkoutData } from './workouts';
import { summarizeTrainingWeek } from './weeklyTrainingSummary';

// The real validator runs; the spy only counts which objects it was given.
vi.mock('./workouts', async original => {
  const actual = await original<typeof import('./workouts')>();
  return { ...actual, validateWorkoutData: vi.fn(actual.validateWorkoutData) };
});

const end = Date.UTC(2026, 10, 6, 18);
const week = 7 * 24 * 60 * 60 * 1000;
function workout(id: string, finishedAt: number, unit: 'kg' | 'lb' = 'kg'): Workout {
  return { id, name: 'Synthetic workout', unit, startedAt: finishedAt - 60000, finishedAt,
    exercises: [{ id: 'e', name: 'Bench', sets: [
      { id: 'warm', reps: 10, weight: 0, kind: 'warmup' },
      { id: 'set', reps: 3, weight: 22.125 },
    ] }] };
}
it('includes both rolling-window endpoints and warm-ups, separates units and excludes older/future/active records', () => {
  const source: WorkoutData = { ...emptyWorkoutData(), history: [
    workout('start', end - week), workout('end', end, 'lb'),
    workout('old', end - week - 1), workout('future', end + 1),
  ], active: { ...workout('active', end), finishedAt: null } };
  const before = JSON.stringify(source);
  expect(summarizeTrainingWeek(source, end)).toEqual({ from: end - week, to: end,
    workouts: 2, sets: 4, durationMs: 120000, volume: { lb: 66.375, kg: 66.375 } });
  expect(JSON.stringify(source)).toBe(before);
});
it('reports empty and real zero-load totals without invented values', () => {
  expect(summarizeTrainingWeek(emptyWorkoutData(), end)).toMatchObject({ workouts: 0, sets: 0, durationMs: 0, volume: { lb: 0, kg: 0 } });
  const record = workout('zero', end);
  expect(summarizeTrainingWeek({ ...emptyWorkoutData(), history: [{ ...record, startedAt: end,
    exercises: [{ id: 'e', name: 'Row', sets: [{ id: 's', reps: 5, weight: 0 }] }] }] }, end))
    .toMatchObject({ workouts: 1, sets: 1, durationMs: 0, volume: { lb: 0, kg: 0 } });
});
it('rejects malformed data and invalid window clocks', () => {
  expect(() => summarizeTrainingWeek({ ...emptyWorkoutData(), media: 'private' } as never, end)).toThrow();
  for (const value of [NaN, Infinity, -1, 1.5, 8.64e15 + 1]) {
    expect(() => summarizeTrainingWeek(emptyWorkoutData(), value)).toThrow();
  }
});
it('validates one library object once, so reopening Home does not recheck every saved workout', () => {
  const library: WorkoutData = { ...emptyWorkoutData(), history: [workout('old', end - 2 * week)] };
  const checks = () => vi.mocked(validateWorkoutData).mock.calls.filter(([value]) => value === library).length;
  summarizeTrainingWeek(library, end);
  summarizeTrainingWeek(library, end + 1000);
  expect(checks()).toBe(1);
  // A changed library is a new object and is checked again; a rejected object is never remembered.
  const changed = { ...library, revision: 1 };
  summarizeTrainingWeek(changed, end);
  expect(vi.mocked(validateWorkoutData).mock.calls.filter(([value]) => value === changed)).toHaveLength(1);
  const malformed = { ...emptyWorkoutData(), media: 'private' } as never;
  expect(() => summarizeTrainingWeek(malformed, end)).toThrow();
  expect(() => summarizeTrainingWeek(malformed, end)).toThrow();
});
