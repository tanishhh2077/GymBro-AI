import { describe, expect, it } from 'vitest';
import type { Workout } from '@/types/workout';
import { forecastLift, forecastLifts, forecastWeight, futureDates, goalSteps, pastForecasts, recentDays, roundRange } from './forecast';

const DAY = 86_400_000, WEEK = 7 * DAY, NOW = new Date(2027, 0, 1, 18).getTime();
const workout = (at: number, weight: number, reps = 5, extra: object = {}): Workout => ({ id: `w${at}`, name: 'Leg Day', unit: 'kg', startedAt: at - 1000, finishedAt: at,
  exercises: [{ id: `e${at}`, name: 'Back squat', sets: [{ id: `s${at}`, reps, weight }], ...extra }] });
/** Once a week for some weeks, ending yesterday. */
const weekly = (weeks: number, weight: (week: number) => number) => Array.from({ length: weeks }, (_, i) => workout(NOW - DAY - (weeks - 1 - i) * WEEK, weight(i)));
const squat = (history: readonly Workout[], now = NOW) => forecastLifts(history, now)[0];
/** The same noise every run. */
function dice(seed: number) { let s = seed; const next = () => { s = (s * 1664525 + 1013904223) % 4294967296; return (s + .5) / 4294967296; }; return () => Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next()); }

describe('which lifts can be forecast', () => {
  it('needs three workouts over two weeks, and a recent one', () => {
    expect(squat(weekly(2, () => 100))).toBeUndefined();
    expect(squat([0, 1, 2].map(i => workout(NOW - i * DAY, 100)))).toBeUndefined();
    expect(squat(weekly(3, () => 100))).toMatchObject({ name: 'Back squat', unit: 'kg', reps: 5 });
    expect(squat(weekly(3, () => 100), NOW + 130 * DAY)).toBeUndefined();
  });
  it('leaves out warm-ups, bodyweight exercises and sets of too many reps, and keeps units apart', () => {
    expect(squat(weekly(4, () => 20).map(w => ({ ...w, exercises: [{ ...w.exercises[0], bodyweight: true as const }] })))).toBeUndefined();
    expect(squat(weekly(4, () => 20).map(w => ({ ...w, exercises: [{ ...w.exercises[0], sets: [{ id: 'x', reps: 30, weight: 20 }] }] })))).toBeUndefined();
    const warm = weekly(4, () => 100).map(w => ({ ...w, exercises: [{ ...w.exercises[0], sets: [...w.exercises[0].sets, { id: 'x', reps: 5, weight: 300, kind: 'warmup' as const }] }] }));
    expect(squat(warm).sessions.map(s => s.weight)).toEqual([100, 100, 100, 100]);
    expect(forecastLifts([...weekly(3, () => 100), ...weekly(3, () => 220).map(w => ({ ...w, id: `${w.id}lb`, unit: 'lb' as const }))], NOW).map(l => l.unit).sort()).toEqual(['kg', 'lb']);
  });
});

describe('the forecast', () => {
  const rising = weekly(12, i => 100 + i), lift = squat(rising), [soon, , end] = futureDates(NOW);
  it('follows the trend, slows down, and widens with time', () => {
    const near = forecastLift(lift, { days: 1 }, NOW, soon), far = forecastLift(lift, { days: 1 }, NOW, end);
    expect(near.middle).toBeGreaterThan(111); expect(far.middle).toBeGreaterThan(near.middle);
    // A straight line would add a kilo a week for a year.
    expect(far.middle).toBeLessThan(111 + 45);
    expect(far.high - far.low).toBeGreaterThan(near.high - near.low);
    expect(near.low).toBeLessThan(near.middle); expect(near.high).toBeGreaterThan(near.middle);
  });
  it('puts more days ahead of today’s habit, and a short break a little behind', () => {
    const at = (habit: { days: number; breakWeeks?: number }) => forecastLift(lift, habit, NOW, end).middle;
    expect(at({ days: 3 })).toBeGreaterThan(at({ days: 1 }));
    expect(at({ days: 1, breakWeeks: 3 })).toBeLessThan(at({ days: 1 }));
    expect(at({ days: 1, breakWeeks: 3 })).toBeGreaterThan(at({ days: 1 }) * .95);
  });
  it('holds strength for four weeks without training, then loses it, but never everything', () => {
    const still = squat(weekly(12, () => 100)), at = (weeks: number) => forecastLift(still, { days: 0 }, NOW, NOW + weeks * WEEK).middle;
    expect(at(3)).toBeCloseTo(at(0), 5); expect(at(12)).toBeLessThan(at(3)); expect(at(500)).toBeGreaterThan(75);
  });
  it('does not reward a break: after a lapse the same plan gives no more than before it', () => {
    const often = Array.from({ length: 48 }, (_, i) => workout(NOW - (48 - i) * 2 * DAY, 100 + i / 4)), later = NOW + 5 * WEEK, date = NOW + 50 * WEEK;
    const before = forecastLift(squat(often), { days: 4 }, NOW, date).middle, lapsed = squat(often, later);
    expect(lapsed.trendDays).toBeCloseTo(3.5); expect(forecastLift(lapsed, { days: 4 }, later, date).middle).toBeLessThan(before);
    expect(forecastLift(lapsed, { days: recentDays(often, later) }, later, date).middle).toBeLessThan(forecastLift(lapsed, { days: 4 }, later, date).middle);
  });
  it('ignores a workout dated in the future by a wrong clock', () => {
    const wrong = [...rising, workout(NOW + 300 * DAY, 100)];
    expect(squat(wrong)).toEqual(lift); expect(recentDays(wrong, NOW)).toBe(recentDays(rising, NOW));
  });
  it('does not turn three good workouts into a promise', () => {
    const quick = squat(weekly(3, i => 100 + i * 10));
    expect(forecastLift(quick, { days: 1 }, NOW, end).middle).toBeLessThan(165);
  });
  it('gives the same answer in pounds as in kilos', () => {
    const pounds = squat(weekly(12, i => (100 + i) * 2.2046).map(w => ({ ...w, unit: 'lb' as const })));
    expect(forecastLift(pounds, { days: 1 }, NOW, end).middle / 2.2046).toBeCloseTo(forecastLift(lift, { days: 1 }, NOW, end).middle, 6);
  });
  it('holds most made-up lifters within its range four weeks on', () => {
    let within = 0, all = 0;
    for (let person = 0; person < 60; person++) {
      const roll = dice(person + 1), gain = .003 + .004 * roll();
      const history = weekly(30, i => 100 * Math.exp(40 * gain * Math.log(1 + i / 40) + .035 * roll()));
      for (const check of pastForecasts(history, squat(history))) { all++; if (check.within) within++; }
    }
    expect(all).toBe(360);
    expect(within / all).toBeGreaterThan(.72); expect(within / all).toBeLessThan(.95);
  });
});

describe('looking back', () => {
  it('uses only what was logged four weeks before, so a later workout never changes what it would have said', () => {
    const history = weekly(12, i => 100 + i), last = history.length - 1;
    const changed = history.map((w, i) => i === last ? workout(w.finishedAt!, 160) : w);
    const [before] = pastForecasts(history, squat(history)), [after] = pastForecasts(changed, squat(changed));
    expect(after.range).toEqual(before.range); expect(before.within).toBe(true); expect(after.within).toBe(false);
    expect(before.madeAt).toBe(history[last].finishedAt! - 4 * WEEK);
  });
  it('has nothing to show for a short log', () => { expect(pastForecasts(weekly(4, () => 100), squat(weekly(4, () => 100)))).toEqual([]); });
});

it('counts training days over the time there is', () => {
  expect(recentDays([], NOW)).toBe(0);
  expect(recentDays(weekly(12, () => 100), NOW)).toBeCloseTo(1);
  expect(recentDays(weekly(12, () => 100), NOW + 10 * WEEK)).toBe(0);
});
it('looks at the end of this month, of a season and of the year, always later than the one before', () => {
  expect(futureDates(NOW).map(d => new Date(d).toDateString())).toEqual(['Sun Jan 31 2027', 'Fri Apr 30 2027', 'Fri Dec 31 2027']);
  for (let day = 0; day < 366; day++) { const now = NOW + day * DAY, dates = [now + 13 * DAY, ...futureDates(now)]; for (let i = 1; i < dates.length; i++) expect(dates[i]).toBeGreaterThan(dates[i - 1]); }
});
it('makes goals that only go up, with the top of the range last', () => {
  const lift = squat(weekly(12, i => 100 + i)), steps = goalSteps(lift, { days: 3 }, NOW);
  expect(steps.length).toBe(3); expect(steps.map(s => s.kind)).toEqual(['likely', 'likely', 'stretch']);
  steps.forEach((s, i) => { expect(s.weight % 2.5).toBe(0); if (i) expect(s.weight).toBeGreaterThan(steps[i - 1].weight); });
});
it('never sets a goal the person has already lifted lately', () => {
  for (const weight of [(i: number) => i % 3 === 2 ? 105 : 100, (i: number) => 120 - i]) {
    const lift = squat(weekly(12, weight)), best = Math.max(...lift.sessions.slice(-6).map(s => s.weight));
    for (const step of goalSteps(lift, { days: 1 }, NOW)) expect(step.weight).toBeGreaterThan(best);
  }
});
it('rounds outward to weights a person can load', () => {
  expect(roundRange({ low: 101, middle: 104, high: 111 }, 'kg')).toEqual({ low: 100, middle: 105, high: 112.5 });
});

describe('body weight', () => {
  const entries = (change: number) => Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, date: NOW - (5 - i) * WEEK, weight: 80 + change * i, unit: 'kg' as const })), grown = { birthYear: 1995, height: 175, lengthUnit: 'cm' as const };
  it('says twelve weeks at most', () => {
    const far = forecastWeight(entries(-.3), grown, NOW, NOW + 52 * WEEK)!;
    expect(far.date).toBe(NOW + 12 * WEEK); expect(far.range.low).toBeLessThan(78); expect(far.range.high).toBeGreaterThan(far.range.low);
  });
  it('stays silent for a minor, near underweight, and without enough entries', () => {
    expect(forecastWeight(entries(0), { ...grown, birthYear: 2010 }, NOW, NOW + WEEK)).toBeNull();
    expect(forecastWeight(entries(-1), { ...grown, height: 200 }, NOW, NOW + WEEK)).toBeNull();
    expect(forecastWeight(entries(0), { ...grown, height: 215 }, NOW, NOW + WEEK)).toBeNull();
    for (const about of [undefined, { birthYear: 1995 }, { height: 175, lengthUnit: 'cm' as const }]) expect(forecastWeight(entries(0), about, NOW, NOW + WEEK)).toBeNull();
    expect(forecastWeight(entries(0).slice(0, 2), grown, NOW, NOW + WEEK)).toBeNull();
  });
});
