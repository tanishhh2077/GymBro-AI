import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { restoreTimeZone, setTimeZone } from '@/testTimeZone';
import type { Workout, WorkoutExercise } from '@/types/workout';
import { weeklyMuscleTraining } from './weeklyMuscleTraining';
import { weeklyWorkoutCounts } from './weeklyWorkoutCounts';
import { WorkoutError } from './workouts';

beforeAll(() => setTimeZone('America/Chicago'));
afterAll(restoreTimeZone);

const HOUR = 60 * 60 * 1000;
const local = (day: number, hour = 0, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();
const noSets = { chest: 0, back: 0, shoulders: 0, arms: 0, core: 0, legs: 0 };
const bench: WorkoutExercise = {
  id: 'bench', name: 'Bench press', sets: [{ id: 'set', weight: 50, reps: 5 }],
};

function workout(id: string, finishedAt: number | null, exercises: readonly WorkoutExercise[] = [bench]): Workout {
  return { id, name: id, unit: 'kg', startedAt: local(1) - 1, finishedAt, exercises };
}

describe('weeklyMuscleTraining', () => {
  it('returns 52 zero weeks oldest first by default, with the existing calendar boundaries', () => {
    const now = local(18, 12);
    const result = weeklyMuscleTraining([], now);

    expect(result).toHaveLength(52);
    expect(result).toEqual(weeklyWorkoutCounts([], now, 52).map(({ start, end, current }) => ({
      start, end, current, daysTrained: 0, sets: noSets, unmatchedSets: 0,
    })));
  });

  it('includes empty weeks between workouts', () => {
    const history = [workout('later', local(18)), workout('earlier', local(4))];
    const result = weeklyMuscleTraining(history, local(18, 12), 3);

    expect(result.map(week => week.daysTrained)).toEqual([1, 0, 1]);
    expect(result.map(week => week.sets)).toEqual([
      { ...noSets, chest: 1 }, noSets, { ...noSets, chest: 1 },
    ]);
  });

  it('assigns workouts by finish time with inclusive starts and exclusive ends', () => {
    const history = [
      workout('before-range', local(1) - 1),
      workout('at-first-start', local(1)),
      workout('before-boundary', local(8) - 1),
      workout('at-first-end', local(8)),
      workout('before-last-end', local(15) - 1),
      workout('at-last-end', local(15)),
    ];
    const result = weeklyMuscleTraining(history, local(14, 23, 59), 2);

    expect(result.map(week => [week.start, week.end])).toEqual([[local(1), local(8)], [local(8), local(15)]]);
    expect(result.map(week => week.daysTrained)).toEqual([2, 2]);
    expect(result.map(week => week.sets.chest)).toEqual([2, 2]);
  });

  it('includes the last hour of the autumn clock-change week', () => {
    const history = [
      workout('before-change', local(1, 0, 30)),
      workout('after-change', local(1, 3, 30)),
      workout('late-saturday', local(7, 23, 30)),
    ];
    const [week] = weeklyMuscleTraining(history, local(7, 23, 59), 1);

    expect(week.end - week.start).toBe(169 * HOUR);
    expect(week.daysTrained).toBe(2);
    expect(week.sets.chest).toBe(3);
  });

  it('counts distinct local dates, including a finished workout with no sets', () => {
    const history = [
      workout('morning', local(10, 9)),
      workout('late-night', local(10, 23, 30)),
      workout('next-day', local(11, 1), []),
    ];
    const [week] = weeklyMuscleTraining(history, local(11, 12), 1);

    expect(week.daysTrained).toBe(2);
    expect(week.sets.chest).toBe(2);
  });

  it('counts an afternoon and a late night as one day, though UTC puts them on two', () => {
    const history = [workout('afternoon', local(10, 15)), workout('late-night', local(10, 23, 30))];
    const [week] = weeklyMuscleTraining(history, local(11, 12), 1);

    expect(new Date(local(10, 15)).getUTCDate()).not.toBe(new Date(local(10, 23, 30)).getUTCDate());
    expect(week.daysTrained).toBe(1);
  });

  it('skips warm-ups and counts all other sets for just the main group', () => {
    const exercises: WorkoutExercise[] = [
      { ...bench, sets: [
        { id: 'warmup', weight: 20, reps: 10, kind: 'warmup' },
        { id: 'regular', weight: 50, reps: 5, kind: 'regular' },
      ] },
      { id: 'push', name: 'Push-up', bodyweight: true, sets: [{ id: 'push-set', weight: 0, reps: 8 }] },
      { id: 'plank', name: 'Plank', bodyweight: true, timed: true, sets: [{ id: 'hold', weight: 0, seconds: 30 }] },
    ];
    const [week] = weeklyMuscleTraining([workout('mixed', local(10, 9), exercises)], local(11), 1);

    expect(week.sets).toEqual({ ...noSets, chest: 2, core: 1 });
    expect(week.unmatchedSets).toBe(0);
  });

  it('groups glutes and calves under legs and counts unknown exercises separately', () => {
    const exercises: WorkoutExercise[] = [
      { ...bench, id: 'hip', name: 'Hip thrust' },
      { ...bench, id: 'calf', name: 'Standing calf raise' },
      { id: 'custom', name: 'Custom movement', sets: [
        { id: 'warmup', weight: 10, reps: 10, kind: 'warmup' },
        { id: 'regular', weight: 20, reps: 8 },
      ] },
    ];
    const [week] = weeklyMuscleTraining([workout('mixed', local(10, 9), exercises)], local(11), 1);

    expect(week.sets).toEqual({ ...noSets, legs: 2 });
    expect(week.unmatchedSets).toBe(1);
  });

  it('ignores unfinished workouts with logged sets', () => {
    const [week] = weeklyMuscleTraining([workout('active', null)], local(4), 1);

    expect(week).toMatchObject({ daysTrained: 0, sets: noSets, unmatchedSets: 0 });
  });

  it.each([Number.NaN, -1, 1.5, 9e15])('rejects an invalid current time %s', now => {
    expect(() => weeklyMuscleTraining([], now)).toThrow(WorkoutError);
  });

  it.each([0, -1, 2.5, 521])('rejects an invalid week count %s', weeks => {
    expect(() => weeklyMuscleTraining([], local(11), weeks)).toThrow(WorkoutError);
  });

  it('leaves the history order and nested workout data unchanged', () => {
    const history = [workout('later', local(11, 9)), workout('earlier', local(10, 9))];
    const before = structuredClone(history);

    weeklyMuscleTraining(history, local(11, 12), 1);

    expect(history).toEqual(before);
  });
});
