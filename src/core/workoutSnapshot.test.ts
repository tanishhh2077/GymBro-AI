import { describe, expect, it } from 'vitest';
import { emptyWorkoutData, STORAGE_LIMIT_MESSAGE, validateWorkoutData, workoutSnapshot, WorkoutError } from './workouts';
import { fillToLibraryLimit, worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';
import type { Workout, WorkoutData } from '@/types/workout';

let counter = 0;
function workout(finishedAt: number | null = 2000): Workout {
  counter += 1;
  return { id: `w${counter}`, name: 'Push', unit: 'kg', startedAt: 1000, finishedAt,
    exercises: [{ id: `e${counter}`, name: 'Bench', sets: [{ id: `s${counter}`, reps: 5, weight: 60 }] }] };
}
function library(): WorkoutData {
  return { ...emptyWorkoutData(), active: workout(null), history: [workout(), workout()],
    routines: [{ id: 'r1', name: 'Plan', unit: 'kg', exercises: [{ id: 'x1', name: 'Bench' }] }],
    goals: [{ id: 'g1', name: 'Bench', unit: 'kg', weight: 100, reps: 1, createdAt: 1 }],
    bodyLog: [{ id: 'b1', date: 1, weight: 80, unit: 'kg' }], exerciseNotes: { Bench: 'Pause' } };
}
function deeplyFrozen(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return true;
  return Object.isFrozen(value) && Object.values(value).every(deeplyFrozen);
}

describe('validated workout snapshots', () => {
  it('returns a deeply frozen plain copy and leaves the caller object mutable', () => {
    const input = library();
    const snapshot = workoutSnapshot(input);
    expect(snapshot).toEqual(input);
    expect(snapshot).not.toBe(input);
    expect(deeplyFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(input) || Object.isFrozen(input.history[0])).toBe(false);
  });
  it('cannot be mutated after validation', () => {
    const snapshot = workoutSnapshot(library());
    const set = snapshot.history[0].exercises[0].sets[0] as { reps: number };
    expect(() => { set.reps = 0; }).toThrow(TypeError);
    expect(() => { (snapshot.history as Workout[]).push(workout()); }).toThrow(TypeError);
    expect(() => { (snapshot.exerciseNotes as Record<string, string>).Bench = ''; }).toThrow(TypeError);
    expect(validateWorkoutData(snapshot)).toBe(snapshot);
  });
  it('reuses unchanged validated parts and copies only the edited ones', () => {
    const first = workoutSnapshot(library());
    expect(workoutSnapshot(first)).toBe(first);
    const draft = { ...first, active: { ...first.active!, name: 'Pull' } };
    const second = workoutSnapshot(draft);
    expect(second.history).toBe(first.history);
    expect(second.routines).toBe(first.routines);
    expect(second.active).not.toBe(draft.active);
    expect(second.active?.name).toBe('Pull');
  });
  it('captures values once, so later changes to the caller object are not saved', () => {
    const input = library() as { active: { name: string } } & WorkoutData;
    const snapshot = workoutSnapshot(input);
    input.active.name = 'Changed later';
    expect(snapshot.active?.name).toBe('Push');
  });
  it('stores negative zero as zero like the former JSON snapshot', () => {
    const input = library();
    const draft = { ...input, active: { ...input.active!, exercises: [{ id: 'e0', name: 'Bench', sets: [{ id: 's0', reps: 1, weight: -0 }] }] } };
    expect(Object.is(workoutSnapshot(draft).active!.exercises[0].sets[0].weight, 0)).toBe(true);
  });
  it('still checks document-wide rules when every workout was already validated', () => {
    const first = workoutSnapshot(library());
    expect(() => workoutSnapshot({ ...first, history: [first.history[0], first.history[0]] })).toThrow(WorkoutError);
    expect(() => workoutSnapshot({ ...first, history: [first.active!, ...first.history] })).toThrow(WorkoutError);
    expect(() => workoutSnapshot({ ...first, active: first.history[0] })).toThrow(WorkoutError);
    expect(() => workoutSnapshot({ ...first, history: Array.from({ length: 1001 }, () => first.history[0]) })).toThrow(WorkoutError);
    expect(() => workoutSnapshot({ ...first, routines: [first.routines![0], first.routines![0]] })).toThrow(WorkoutError);
  });
  it('rejects a validated active workout moved into history on its own', () => {
    const first = workoutSnapshot(library());
    // Without the role in the cache key, the unfinished workout would pass as finished history.
    expect(() => workoutSnapshot({ ...first, active: null, history: [first.active!, ...first.history] })).toThrow(WorkoutError);
  });
  it('rechecks validated parts against an older schema version', () => {
    const base = library();
    const first = workoutSnapshot({ version: 6, revision: 0, active: null, history: [{ ...base.history[0], note: 'Felt strong' }],
      routines: [{ id: 'r1', name: 'Plan', unit: 'kg', exercises: [{ id: 'x1', name: 'Bench', targetWeight: 100 }] }] });
    // Schema3 has no workout notes or target weights, so reused version-6 parts must not pass there.
    expect(() => validateWorkoutData({ ...first, version: 3, routines: [] })).toThrow(WorkoutError);
    expect(() => validateWorkoutData({ ...first, version: 3, history: [] })).toThrow(WorkoutError);
    expect(validateWorkoutData({ ...first, version: 3, history: [], routines: [] })).toBeTruthy();
  });
  it('checks the total size even when the large parts were validated before', () => {
    const first = workoutSnapshot(fillToLibraryLimit(worstCaseLibrary(9), worstCaseWorkout));
    expect(workoutSnapshot({ ...first, active: null }).history).toBe(first.history);
    // One more revision digit crosses the limit although every workout was validated before.
    expect(() => workoutSnapshot({ ...first, revision: 10 })).toThrow(STORAGE_LIMIT_MESSAGE);
  });
  it('rejects invalid data with the same typed error and does not accept it later', () => {
    const input = library();
    const broken = { ...input, history: [{ ...input.history[0], unit: 'stone' }] };
    expect(() => workoutSnapshot(broken)).toThrow(new WorkoutError('validation', 'Saved workout data is invalid or exceeds the supported limits.'));
    expect(() => validateWorkoutData(broken)).toThrow(WorkoutError);
  });
  it('fully rechecks caller objects even when the caller froze them', () => {
    const input = library();
    const outer = Object.freeze({ ...input });
    expect(validateWorkoutData(outer)).toBe(outer);
    (input.history[0].exercises[0].sets[0] as { reps: number }).reps = 0;
    expect(() => validateWorkoutData(outer)).toThrow(WorkoutError);
  });
  it('keeps legacy records readable and normalizes their version', () => {
    const legacy = { version: 1, revision: 3, active: null, history: [workout()] };
    const snapshot = workoutSnapshot(legacy);
    expect(snapshot).toEqual({ ...legacy, version: 6 });
    expect(deeplyFrozen(snapshot)).toBe(true);
  });
});
