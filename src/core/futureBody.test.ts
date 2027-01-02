import { expect, it } from 'vitest';
import type { Workout } from '@/types/workout';
import { bodyGrowth, enlarged, tapeFor, timesLarger } from './futureBody';

const WEEK = 7 * 86_400_000, NOW = new Date(2027, 0, 1, 18).getTime(), YEAR = NOW + 52 * WEEK;
const log = (weeks: number, ...names: string[]): Workout[] => Array.from({ length: weeks }, (_, i) => { const at = NOW - (weeks - 1 - i) * WEEK; return { id: `w${i}`, name: 'Day', unit: 'kg', startedAt: at - 1000, finishedAt: at,
  exercises: names.map(name => ({ id: `${i}${name}`, name, sets: [{ id: `${i}${name}s`, reps: 5, weight: 60 }] })) }; });

it('stays within what studies measured over ten weeks, and slows down after that', () => {
  const all = log(4, 'Back squat', 'Bench press'), soon = bodyGrowth(all, { days: 3 }, NOW, NOW + 10 * WEEK), year = bodyGrowth(all, { days: 3 }, NOW, YEAR);
  expect(soon.arm).toBeGreaterThan(1.01); expect(soon.arm).toBeLessThan(1.035);
  expect(year.arm! - 1).toBeLessThan((soon.arm! - 1) * 5.2);
  const veteran = bodyGrowth(log(156, 'Back squat', 'Bench press'), { days: 3 }, NOW, YEAR);
  expect(veteran.chest! - 1).toBeLessThan((year.chest! - 1) / 2);
});
it('changes only what is trained, and never the waist', () => {
  const legs = bodyGrowth(log(8, 'Back squat'), { days: 3 }, NOW, YEAR);
  expect(Object.keys(legs).sort()).toEqual(['hips', 'thigh']);
  expect(bodyGrowth([], { days: 3 }, NOW, YEAR)).toEqual({});
});
it('grows more with more days, hardly differs after three weeks off, and shrinks a little without training', () => {
  const history = log(20, 'Bench press'), chest = (habit: { days: number; breakWeeks?: number }, weeks = 52) => bodyGrowth(history, habit, NOW, NOW + weeks * WEEK).chest!;
  expect(chest({ days: 4 })).toBeGreaterThan(chest({ days: 2 }));
  expect(chest({ days: 3 }) - chest({ days: 3, breakWeeks: 3 })).toBeLessThan(.003);
  expect(chest({ days: 0 }, 3)).toBe(1); expect(chest({ days: 0 })).toBeLessThan(1); expect(chest({ days: 0 })).toBeGreaterThan(.95);
});
it('names the tape that says most about a lift', () => {
  expect(['Back squat', 'Bench press', 'Overhead press', 'Barbell row', 'Made up'].map(tapeFor)).toEqual(['thigh', 'chest', 'shoulders', 'chest', undefined]);
});
it('enlarges only the difference, a whole number of times, and less when it is already large', () => {
  const [times, drawn] = [timesLarger({ thigh: 1.02 }, { thigh: 1.04 }), enlarged({ thigh: 1.02 }, { thigh: 1.04, chest: 1 }, 5)];
  expect(times).toBe(5); expect(drawn.thigh).toBeCloseTo(1.12); expect(drawn.chest).toBe(1);
  expect(timesLarger({ thigh: 1, arm: 1 }, { thigh: 1.04, arm: 1.07 })).toBe(2);
  expect(timesLarger({ arm: .97 }, { arm: 1.1 })).toBe(1); expect(timesLarger({ thigh: 1.02 }, { thigh: 1.021 })).toBe(1);
});
