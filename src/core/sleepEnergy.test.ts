import { describe, expect, it } from 'vitest';
import type { Night } from './health';
import { lighter } from './lighterDay';
import { bestStretch, energyDay, leftOut, phaseAt, runningShort, sleepDebt, usualNeed } from './sleepEnergy';

const HOUR = 3_600_000, NEED = 8 * HOUR;
const day = (ago: number, hour = 0) => new Date(2026, 5, 20 - ago, 0, hour * 60).getTime();
/** A night that ended `ago` days ago at `wake`. */
const night = (ago: number, hours: number, wake = 7, other = 0): Night => ({ at: day(ago), start: day(ago, wake - hours), end: day(ago, wake), asleep: (hours + other) * HOUR, other: other * HOUR, source: 'Watch' });
const fortnight = (hours: number, wake = 7) => Array.from({ length: 14 }, (_, i) => night(13 - i, hours, wake));
const swap = (nights: Night[], ago: number, other?: Night) => nights.flatMap(item => item.at === day(ago) ? other ? [other] : [] : [item]);
const NOON = day(0, 12), hourOf = (at: number) => (at - day(0)) / HOUR;

describe('sleep debt', () => {
  it('is nothing for enough sleep, and extra sleep is not saved up', () => {
    expect(sleepDebt(fortnight(8), NEED, NOON)).toEqual({ owed: 0, nights: 14 });
    expect(sleepDebt(swap(fortnight(10), 0, night(0, 6)), NEED, NOON)!.owed).toBe(2 * HOUR);
  });
  it('never makes one short night into more than was missed, and lets it fade', () => {
    const owed = (ago: number) => sleepDebt(swap(fortnight(8), ago, night(ago, 5)), NEED, NOON)!.owed / HOUR;
    expect(owed(0)).toBe(3); expect(owed(1)).toBeCloseTo(2.61); expect(owed(7)).toBeLessThan(1.2);
  });
  it('is paid back by longer nights and naps', () => {
    const short = swap(fortnight(8), 1, night(1, 5));
    expect(sleepDebt(swap(short, 0, night(0, 9)), NEED, NOON)!.owed / HOUR).toBeCloseTo(1.61);
    expect(sleepDebt(swap(short, 0, night(0, 8, 7, 1)), NEED, NOON)!.owed / HOUR).toBeCloseTo(1.61);
  });
  it('treats a night without a record, or one that is only a nap, as unknown and never as no sleep', () => {
    expect(sleepDebt(swap(fortnight(8), 2), NEED, NOON)).toEqual({ owed: 0, nights: 13 });
    expect(sleepDebt(swap(fortnight(8), 2, night(2, 1, 15)), NEED, NOON)).toEqual({ owed: 0, nights: 13 });
    const bed = { ...night(2, 8), asleep: undefined };
    expect(sleepDebt(swap(fortnight(8), 2, bed), NEED, NOON)!.nights).toBe(13);
  });
  it('does not fade before last night is in', () => {
    const before = swap(swap(fortnight(8), 0), 1, night(1, 5));
    expect(sleepDebt(before, NEED, day(0, 5))!.owed).toBe(3 * HOUR);
  });
  it('says nothing from too few nights or old ones', () => {
    expect(sleepDebt(fortnight(8).slice(-6), NEED, NOON)).toBeUndefined();
    expect(sleepDebt(fortnight(8).slice(0, 11), NEED, NOON)).toBeUndefined();
    expect(sleepDebt([], NEED, NOON)).toBeUndefined();
  });
});

describe('the day’s energy', () => {
  it('has a peak in the morning, a dip after lunch and a second peak in the evening for usual hours', () => {
    const today = energyDay(fortnight(8), NEED, NOON)!;
    expect(today.stretches.map(item => item.phase)).toEqual(['waking', 'first', 'dip', 'second', 'down']);
    const middle = (i: number) => (hourOf(today.stretches[i].start) + hourOf(today.stretches[i].end)) / 2;
    expect(middle(1)).toBeGreaterThan(9); expect(middle(1)).toBeLessThan(10.5);
    expect(middle(2)).toBeGreaterThan(14); expect(middle(2)).toBeLessThan(15);
    expect(middle(3)).toBeGreaterThan(18.5); expect(middle(3)).toBeLessThan(20);
    expect(hourOf(today.bed)).toBe(23);
    for (let i = 1; i < 5; i++) expect(today.stretches[i].start).toBeGreaterThanOrEqual(today.stretches[i - 1].end);
    expect(today.points.every(point => Math.abs(point.level - point.rested) < .01)).toBe(true);
  });
  it('moves with the hours someone keeps, past midnight too', () => {
    const early = energyDay(fortnight(8, 7), NEED, NOON)!, late = energyDay(fortnight(8, 10), NEED, day(0, 13))!;
    expect(late.stretches[2].start - early.stretches[2].start).toBe(3 * HOUR);
  });
  it('sits lower after short nights, by more the shorter they were', () => {
    const gap = (hours: number) => { const at = energyDay(fortnight(hours), NEED, NOON)!.points[30]; return at.rested - at.level; };
    expect(gap(7)).toBeGreaterThan(0); expect(gap(5)).toBeGreaterThan(gap(7));
  });
  it('stays in the same day past midnight, and uses the usual waking time when last night is missing', () => {
    expect(energyDay(fortnight(8), NEED, day(-1, .5))!.wake).toBe(day(0, 7));
    const guessed = energyDay(swap(fortnight(8), 0), NEED, NOON)!;
    expect(guessed.guessed).toBe(true); expect(guessed.slept).toBeUndefined(); expect(guessed.wake).toBe(day(0, 7));
  });
  it('stays the same line after midnight', () => {
    const nights = swap(fortnight(8), 0, night(0, 4)), gap = (now: number) => { const point = energyDay(nights, NEED, now)!.points[20]; return point.rested - point.level; };
    expect(gap(day(0, 23.5))).toBeGreaterThan(3); expect(gap(day(-1, .5))).toBeCloseTo(gap(day(0, 23.5)), 1);
  });
  it('starts when someone got up for good after a night in two parts', () => {
    const split: Night = { ...night(0, 4, 3, 2.5), up: day(0, 8) }, today = energyDay(swap(fortnight(8), 0, split), NEED, NOON)!;
    expect(today.wake).toBe(day(0, 8)); expect(today.slept).toBe(6.5 * HOUR);
  });
  it('takes a long afternoon nap for a nap', () => {
    const nights = swap(fortnight(8), 0, night(0, 3.2, 17)), now = day(0, 18);
    expect(energyDay(nights, NEED, now)!.guessed).toBe(true); expect(sleepDebt(nights, NEED, now)!.owed).toBe(0); expect(leftOut(nights, now)).toBe(3.2 * HOUR);
  });
  it('starts a new day for someone up a little early whose night is not in yet', () => {
    const early = energyDay(swap(fortnight(8), 0), NEED, day(0, 6.5))!;
    expect(early.guessed).toBe(true); expect(early.wake).toBe(day(0, 6.5));
    expect(energyDay(swap(fortnight(8), 0), NEED, day(0, 1))!.wake).toBe(day(1, 7));
  });
  it('is left out when bedtimes are too mixed to follow', () => {
    const shifts = fortnight(8).map((item, i) => i % 2 ? item : { ...item, start: item.start + 10 * HOUR, end: item.end + 10 * HOUR });
    expect(energyDay(shifts.slice(0, -1), NEED, NOON)).toBeUndefined();
  });
  it('names one phase at a time', () => {
    const today = energyDay(fortnight(8), NEED, NOON)!;
    expect(phaseAt(today, day(0, 7.2))!.phase).toBe('waking'); expect(phaseAt(today, day(0, 14.5))!.phase).toBe('dip'); expect(phaseAt(today, NOON)).toBeUndefined();
  });
});

describe('what it means for training', () => {
  it('points to the second peak, or the first after a short night, and never to one that is over', () => {
    const rested = energyDay(fortnight(8), NEED, day(0, 8))!, short = energyDay(swap(fortnight(8), 0, night(0, 5)), NEED, day(0, 8))!;
    expect(bestStretch(rested, day(0, 8))!.phase).toBe('second'); expect(bestStretch(short, day(0, 8))!.phase).toBe('first');
    expect(bestStretch(short, NOON)!.phase).toBe('second'); expect(bestStretch(short, day(0, 22))).toBeUndefined();
  });
  it('offers a lighter workout after a short night or with a whole night owed', () => {
    const of = (nights: Night[]) => runningShort(energyDay(nights, NEED, NOON), sleepDebt(nights, NEED, NOON), NEED);
    expect(of(fortnight(8))).toBeUndefined(); expect(of(fortnight(7.5))).toBeUndefined();
    expect(of(swap(fortnight(8), 0, night(0, 6)))).toBe('night'); expect(of(fortnight(6.2))).toBe('debt');
  });
  it('does not call a night short for someone who needs little sleep', () => {
    const need = 5.5 * HOUR, of = (hours: number) => runningShort(energyDay(fortnight(hours), need, NOON), sleepDebt(fortnight(hours), need, NOON), need);
    expect(of(6)).toBeUndefined(); expect(of(4.5)).toBe('night');
  });
  it('takes one set off each exercise and keeps the last one', () => {
    const item = (id: string, targetSets?: number) => ({ id, name: id, ...(targetSets ? { targetSets } : {}) });
    const draft = lighter({ name: 'Leg Day', unit: 'kg', note: 'Goes easy on your knees', exercises: [item('a', 4), item('b', 1), item('c')] }, 'One set fewer');
    expect(draft.exercises.map(exercise => exercise.targetSets)).toEqual([3, 1, undefined]); expect(draft.note).toBe('Goes easy on your knees. One set fewer');
  });
  it('starts from the middle of the recommended range for the age', () => {
    expect(usualNeed(undefined, NOON)).toBe(8 * HOUR); expect(usualNeed(1996, NOON)).toBe(8 * HOUR); expect(usualNeed(2011, NOON)).toBe(9 * HOUR); expect(usualNeed(1955, NOON)).toBe(7.5 * HOUR);
  });
});
