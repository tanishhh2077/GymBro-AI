import { describe, expect, it } from 'vitest';
import type { Workout, WorkoutData } from '@/types/workout';
import { buildWorkoutProgress } from './workoutProgress';
import { createWorkoutBackup, mergeWorkoutBackup, parseWorkoutBackup } from './workoutBackup';
import { createWorkoutCsv } from './workoutCsv';
import { createRoutineShare, parseRoutineShare } from './routineShare';
import { emptyWorkoutData, validateWorkoutData } from './workouts';
import { findPreviousExercise } from './previousWorkout';
import { goalProgress } from './goalProgress';
import { summarizeWorkout } from './workoutSummary';

const plank: Workout = { id: 'w', name: 'Core', unit: 'kg', startedAt: 1000, finishedAt: 61_000, exercises: [
  { id: 'e', name: 'Plank', timed: true, targetSets: 3, targetSeconds: 60, sets: [{ id: 's1', seconds: 45, weight: 0 }, { id: 's2', seconds: 90, weight: 10, rpe: 8 }] },
  { id: 'f', name: 'Bench press', sets: [{ id: 's3', reps: 5, weight: 100 }] },
] };
const library = (extra: Partial<WorkoutData> = {}): WorkoutData => ({ ...emptyWorkoutData(), history: [plank], ...extra });
const withExercise = (exercise: object) => ({ ...emptyWorkoutData(), history: [{ ...plank, exercises: [exercise] }] });

describe('timed sets', () => {
  it('stores seconds with the usual weight, effort and target fields', () => {
    expect(validateWorkoutData(library())).toEqual(library());
  });
  it.each([
    ['a timed exercise with reps', { id: 'e', name: 'Plank', timed: true, sets: [{ id: 's', reps: 8, weight: 0 }] }],
    ['a counted exercise with seconds', { id: 'e', name: 'Plank', sets: [{ id: 's', seconds: 8, weight: 0 }] }],
    ['both counts', { id: 'e', name: 'Plank', timed: true, sets: [{ id: 's', reps: 8, seconds: 8, weight: 0 }] }],
    ['zero seconds', { id: 'e', name: 'Plank', timed: true, sets: [{ id: 's', seconds: 0, weight: 0 }] }],
    ['part of a second', { id: 'e', name: 'Plank', timed: true, sets: [{ id: 's', seconds: 1.5, weight: 0 }] }],
    ['more than ten hours', { id: 'e', name: 'Plank', timed: true, sets: [{ id: 's', seconds: 36_001, weight: 0 }] }],
    ['timed: false', { id: 'e', name: 'Plank', timed: false, sets: [{ id: 's', reps: 8, weight: 0 }] }],
    ['a rep target on a timed exercise', { id: 'e', name: 'Plank', timed: true, targetReps: 8, sets: [{ id: 's', seconds: 8, weight: 0 }] }],
    ['a time target on a counted exercise', { id: 'e', name: 'Plank', targetSeconds: 8, sets: [{ id: 's', reps: 8, weight: 0 }] }],
  ])('rejects %s', (_label, exercise) => {
    expect(() => validateWorkoutData(withExercise(exercise))).toThrow();
  });
  it('is refused in every earlier schema', () => {
    for (const version of [1, 2, 3, 4, 5, 6]) expect(() => validateWorkoutData({ ...library(), version })).toThrow();
  });
  it('adds no reps, volume or records that nobody lifted', () => {
    expect(summarizeWorkout(plank)).toMatchObject({ sets: 3, timedSets: 2, volume: 500 });
    expect(buildWorkoutProgress([plank]).map(group => group.name)).toEqual(['Bench press']);
    expect(goalProgress([plank], { id: 'g', name: 'Plank', unit: 'kg', weight: 0, reps: 1, createdAt: 0 }).status).toBe('none');
  });
  it('compares a timed exercise only with earlier timed ones', () => {
    const current: Workout = { ...plank, id: 'now', startedAt: 100_000, finishedAt: null, exercises: [] };
    expect(findPreviousExercise([plank], current, 'Plank')).toBeNull();
    expect(findPreviousExercise([plank], current, 'Plank', 'regular', false, true)?.sets.map(set => set.seconds)).toEqual([45, 90]);
  });
  it('exports seconds in their own CSV column', () => {
    const lines = createWorkoutCsv(library()).split('\r\n');
    expect(lines[1]).toMatch(/,kg,,0,regular,,no,45$/);
    expect(lines[3]).toMatch(/,kg,5,100,regular,,no,$/);
  });
  it('survives a shared routine file', () => {
    const exercises = [{ id: 'x', name: 'Plank', timed: true as const, targetSets: 3, targetSeconds: 60 }];
    expect(parseRoutineShare(createRoutineShare({ id: 'r', name: 'Core', unit: 'kg', exercises })).exercises)
      .toEqual([{ name: 'Plank', timed: true, targetSets: 3, targetSeconds: 60 }]);
  });
  it('treats a different time as a backup conflict, not a duplicate', () => {
    const backup = parseWorkoutBackup(createWorkoutBackup(library(), 1));
    const other = structuredClone(library()) as unknown as { history: { exercises: { sets: { seconds: number }[] }[] }[] };
    other.history[0].exercises[0].sets[0].seconds = 46;
    expect(() => mergeWorkoutBackup(other as unknown as WorkoutData, backup)).toThrow(/conflict/i);
  });
});

describe('new measurements', () => {
  const entry = { id: 'b', date: 1, measurements: { shoulders: 120, leftCalf: 38, rightCalf: 38.5 }, lengthUnit: 'cm' as const };
  it('accepts shoulders and calves, and refuses them in a schema6 record', () => {
    expect(validateWorkoutData({ ...emptyWorkoutData(), bodyLog: [entry] }).bodyLog).toEqual([entry]);
    expect(() => validateWorkoutData({ ...emptyWorkoutData(), version: 6, bodyLog: [entry] })).toThrow();
  });
});

describe('training answers and personal details', () => {
  const training = { goal: 'strength' as const, daysPerWeek: 3, coachVoice: 'calm' as const,
    plan: { name: 'Push, pull, legs', days: [{ muscles: ['chest' as const, 'arms' as const], exercises: ['Bench press'] }, { muscles: ['back' as const] }] } };
  const about = { name: 'Sam', height: 176, lengthUnit: 'cm' as const, weight: 74.5, unit: 'kg' as const, birthYear: 2002,
    figure: 'man' as const, injuries: ['Left knee'] };
  it('stores complete and partial answers', () => {
    expect(validateWorkoutData(library({ training, about }))).toEqual(library({ training, about }));
    expect(validateWorkoutData(library({ training: { daysPerWeek: 7 }, about: { name: 'Sam' } })).training).toEqual({ daysPerWeek: 7 });
  });
  it.each([
    ['an unknown goal', { training: { goal: 'win' } }], ['eight days', { training: { daysPerWeek: 8 } }],
    ['an empty plan', { training: { plan: { name: 'A', days: [] } } }], ['a day without muscles', { training: { plan: { name: 'A', days: [{ muscles: [] }] } } }],
    ['an unknown muscle', { training: { plan: { name: 'A', days: [{ muscles: ['neck'] }] } } }],
    ['a height without a unit', { about: { height: 180 } }], ['a unit without a weight', { about: { unit: 'kg' } }],
    ['an age as a birth year', { about: { birthYear: 24 } }], ['a photo', { about: { photo: 'x' } }],
  ])('rejects %s', (_label, extra) => {
    expect(() => validateWorkoutData({ ...library(), ...extra })).toThrow();
  });
  it('restores only the answers this device lacks and never splits a value from its unit', () => {
    const backup = parseWorkoutBackup(createWorkoutBackup(library({ training, about }), 1));
    const merge = mergeWorkoutBackup({ ...emptyWorkoutData(), training: { goal: 'muscle' }, about: { weight: 180, unit: 'lb' } }, backup);
    expect(merge.addedDetails).toBe(true);
    expect(merge.data.training).toEqual({ ...training, goal: 'muscle' });
    expect(merge.data.about).toEqual({ ...about, weight: 180, unit: 'lb' });
    expect(mergeWorkoutBackup(merge.data, backup).addedDetails).toBe(false);
  });
});
