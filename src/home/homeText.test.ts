import { expect, it, vi } from 'vitest';
import type { NextUp } from '@/core/nextUp';
import type { Workout } from '@/types/workout';
import { nextLine, progressText, shortDate, sinceText, trendText, whyText } from './homeText';

const DAY = 86_400_000, now = new Date(2026, 11, 31, 18).getTime();
const done = (name: string, ago: number) => ({ name, finishedAt: now - ago * DAY }) as Workout;
const next = (why: NextUp['why'], name: string, last?: Workout): NextUp => ({ why, name, groups: [], ...(last ? { last } : {}), draft: () => { throw new Error('not opened'); } });

it('says how long ago, on its own', () => {
  expect([undefined, 0, 1, 6].map(ago => sinceText(ago === undefined ? undefined : now - ago * DAY, now))).toEqual(['Not yet', 'Today', 'Yesterday', '6 days ago']);
});

it('says what is next and the fact behind it', () => {
  const push = done('Push Day', 1);
  expect(nextLine(next('first', 'Full Body'), undefined, now)).toEqual({ title: 'Start with Full Body', note: 'A good first workout' });
  expect(nextLine(next('plan', 'Leg Day'), push, now)).toEqual({ title: 'Leg Day is next', note: 'In your plan, not done yet' });
  expect(nextLine(next('turn', 'Leg Day', done('Leg Day', 20)), push, now)).toEqual({ title: 'Leg Day is next', note: 'Last done 20 days ago' });
  expect(nextLine(next('again', 'Push Day', push), push, now)).toEqual({ title: 'Repeat Push Day', note: 'Done yesterday' });
});

it('does not push for another workout on the same day', () => {
  const today = done('Push Day', 0);
  expect(nextLine(next('again', 'Push Day', today), today, now)).toEqual({ title: 'Done for today', note: 'Push Day' });
  expect(nextLine(next('turn', 'Leg Day', done('Leg Day', 5)), today, now)).toEqual({ title: 'Leg Day is next', note: 'Push Day done today' });
});

it('gives a true reason for a plan day not done before', () => {
  expect(whyText(next('plan', 'Leg Day'))).toBe('A day in your plan you haven’t done yet');
  expect(whyText(next('plan', 'Leg Day', done('Leg Day', 5)))).toBe('Next in your plan');
});

it('gives a date the year once it could be taken for this one', () => {
  vi.useFakeTimers({ now: new Date(2026, 9, 30, 18) });
  expect(shortDate(new Date(2026, 9, 31, 12).getTime())).not.toMatch(/20\d\d/); expect(shortDate(new Date(2027, 0, 31, 12).getTime())).not.toMatch(/20\d\d/);
  expect(shortDate(new Date(2027, 9, 31, 12).getTime())).toContain('2027'); expect(shortDate(new Date(2025, 9, 31, 12).getTime())).toContain('2025');
  vi.useRealTimers();
});

it('says how a lift moved, also down or not at all', () => {
  const at = new Date(2026, 10, 1).getTime(), lift = (...values: number[]) => ({ name: 'Back squat', measure: 'kg' as const, points: values.map((value, i) => ({ at: at + i, value })) });
  expect(trendText(lift(80, 97.5))).toMatch(/^Back squat, up 17\.5 kg since /);
  expect(trendText(lift(80, 75))).toMatch(/^Back squat, down 5 kg since /);
  expect(trendText(lift(80, 80))).toMatch(/^Back squat, the same since /);
  expect(trendText(lift(80))).toBe('Back squat');
});

it('counts the sets of the workout in progress', () => {
  const set = { id: 's', reps: 5, weight: 60 };
  const workout = (targetSets?: number) => ({ exercises: [{ id: 'a', name: 'Squat', targetSets: 3, sets: [set, set, set, set] }, { id: 'b', name: 'Lunge', ...(targetSets ? { targetSets } : {}), sets: [] }] }) as unknown as Workout;
  expect(progressText(workout(3))).toBe('4 of 7 sets done');
  expect(progressText(workout())).toBe('4 sets done');
});
