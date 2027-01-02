import { expect, it } from 'vitest';
import type { Workout } from '@/types/workout';
import { movedMost, trainedMost, trainingYear } from './trainingYear';

const NOW = new Date(2026, 11, 30, 12).getTime();
const ago = (weeks: number) => { const day = new Date(NOW); day.setDate(day.getDate() - weeks * 7); return day.getTime(); };
const done = (weeks: number, name: string, weight: number, sets = 1, bodyweight?: true): Workout => ({ id: `${name}-${weeks}-${weight}`, name: 'Day', unit: 'kg', startedAt: ago(weeks) - 1000, finishedAt: ago(weeks),
  exercises: [{ id: `${name}-${weeks}-${weight}-e`, name, ...(bodyweight ? { bodyweight } : {}), sets: Array.from({ length: sets }, (_, i) => ({ id: `${name}-${weeks}-${weight}-${i}`, reps: 5 + i, weight })) }] });

it('covers the time since the first workout, from twelve weeks to a year', () => {
  expect(trainingYear([], NOW).weeks).toHaveLength(12);
  expect(trainingYear([done(3, 'Back squat', 80)], NOW).weeks).toHaveLength(12);
  expect(trainingYear([done(20, 'Back squat', 80)], NOW).weeks).toHaveLength(21);
  expect(trainingYear([done(90, 'Back squat', 60), done(0, 'Back squat', 80)], NOW).weeks).toHaveLength(52);
});

it('starts a lift from before the year at what it last was', () => {
  const [squat] = trainingYear([done(70, 'Back squat', 50), done(60, 'Back squat', 60), done(0, 'Back squat', 80)], NOW).lifts.legs;
  expect(squat).toMatchObject({ first: 0 }); expect([squat.values[0], squat.values[50], squat.values[51]]).toEqual([60, 60, 80]);
});

it('takes the best of each week, repeats it over weeks without the lift and leaves the weeks before it empty', () => {
  const [squat] = trainingYear([done(13, 'Bench press', 40), done(3, 'Back squat', 80), done(3, 'Back squat', 85), done(1, 'Back squat', 82.5)], NOW).lifts.legs;
  expect(squat).toMatchObject({ name: 'Back squat', measure: 'kg', first: 10 });
  expect(squat.values.slice(9)).toEqual([undefined, 85, 85, 82.5, 82.5]);
});

it('counts reps for a lift without weight and leaves out added loads, which no one number compares', () => {
  const { lifts } = trainingYear([done(1, 'Pull-up', 0, 3, true), done(1, 'Chin-up', 0, 1, true), done(0, 'Chin-up', 10, 1, true)], NOW);
  expect(lifts.back.map(lift => [lift.name, lift.measure, lift.values.at(-1)])).toEqual([['Pull-up', 'reps', 7]]);
});

it('follows the lift the phone follows, and after a long break the one from before it', () => {
  const old = [done(30, 'Leg press', 100), done(30, 'Back squat', 80), done(31, 'Back squat', 80)];
  expect(trainingYear(old, NOW).lifts.legs[0].name).toBe('Back squat');
  expect(trainingYear([...old, done(1, 'Leg press', 120)], NOW).lifts.legs[0].name).toBe('Leg press');
});

it('names the muscles trained most in four weeks, and none when there was no training', () => {
  const year = trainingYear([done(2, 'Back squat', 80, 9), done(1, 'Bench press', 60, 6), done(1, 'Barbell curl', 20, 2), done(9, 'Cable crunch', 30, 9)], NOW);
  expect(trainedMost(year, 11)).toEqual(['legs', 'chest']);
  expect(trainedMost(year, 2)).toEqual(['core']);
  expect(trainedMost(year, 7)).toEqual([]);
});

it('finds the lift that grew most, and none when nothing grew', () => {
  const year = trainingYear([done(4, 'Back squat', 80), done(0, 'Back squat', 85), done(4, 'Bench press', 50), done(0, 'Bench press', 60)], NOW);
  expect(movedMost(year, 11)).toMatchObject({ lift: { name: 'Bench press' }, from: 50, to: 60 });
  expect(movedMost(year, 8)).toBeUndefined();
});
