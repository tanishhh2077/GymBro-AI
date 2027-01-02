import { describe, expect, it } from 'vitest';
import type { BodyEntry } from '@/types/body';
import { ageGate, bodyDays, bodyNumbers, bodySave, measuresFrom } from './bodyNumbers';

const DAY = 86_400_000, NOON = new Date(2027, 0, 20, 12).getTime(), NOW = NOON + 3_600_000;
const entry = (id: string, date: number, rest: Partial<BodyEntry>): BodyEntry => ({ id, date, createdAt: date, updatedAt: date, ...rest }) as BodyEntry;
const about = { height: 70, lengthUnit: 'in' as const, weight: 180, unit: 'lb' as const };

describe('the numbers the figure is built from', () => {
  it('takes the newest of each, in centimetres and kilograms', () => {
    const numbers = bodyNumbers({ about, bodyLog: [
      entry('a', NOON - 9 * DAY, { weight: 82, unit: 'kg', measurements: { waist: 34, neck: 15 }, lengthUnit: 'in' }),
      entry('b', NOON - 2 * DAY, { measurements: { waist: 85 }, lengthUnit: 'cm' }),
    ] }, NOW);
    expect(numbers).toEqual({ height: expect.closeTo(177.8), weight: 82, neck: expect.closeTo(38.1), waist: 85 });
  });
  it('uses the weight from setup until one is logged, and needs height and weight', () => {
    expect(bodyNumbers({ about }, NOW).weight).toBeCloseTo(81.65, 1);
    expect(measuresFrom({ height: 175, waist: 80 })).toBeNull();
  });
  it('drops a tape from over 180 days ago and a number the figure cannot show', () => {
    expect(bodyNumbers({ about, bodyLog: [entry('a', NOON - 200 * DAY, { measurements: { waist: 90 }, lengthUnit: 'cm' }), entry('b', NOON - DAY, { measurements: { neck: 12 }, lengthUnit: 'cm' })] }, NOW)).toEqual({ height: expect.any(Number), weight: expect.any(Number) });
  });
  it('follows the arm that was measured last', () => {
    expect(bodyNumbers({ about, bodyLog: [entry('a', NOON - 3 * DAY, { measurements: { rightArm: 36 }, lengthUnit: 'cm' }), entry('b', NOON - DAY, { measurements: { leftArm: 35 }, lengthUnit: 'cm' })] }, NOW).arm).toBe(35);
  });
  it('has one body for each day something was logged, oldest first', () => {
    const days = bodyDays({ about, bodyLog: [entry('b', NOON - DAY, { weight: 80, unit: 'kg' }), entry('a', NOON - 8 * DAY, { weight: 84, unit: 'kg' }), entry('c', NOON - DAY + 1000, { weight: 79, unit: 'kg' }), entry('n', NOON, { note: 'Tired' })] });
    expect(days.map(day => day.numbers.weight)).toEqual([84, 79]);
  });
});

describe('saving', () => {
  it('records only what changed, in the units it was typed in', () => {
    const plan = bodySave({ about, bodyLog: [entry('a', NOON - DAY, { weight: 80, unit: 'kg', measurements: { neck: 38 }, lengthUnit: 'cm' })] }, { waist: 86.36 }, 'lb', NOW);
    expect(plan).toEqual({ entry: { input: { date: NOW, measurements: { waist: 34 }, lengthUnit: 'in' } } });
  });
  it('joins an entry from today and keeps what it holds', () => {
    const plan = bodySave({ about, bodyLog: [entry('a', NOON, { weight: 80, unit: 'kg', measurements: { neck: 38 }, lengthUnit: 'cm', note: 'Morning' })] }, { waist: 86 }, 'kg', NOW);
    expect(plan.entry).toEqual({ id: 'a', input: { date: NOON, weight: 80, unit: 'kg', measurements: { neck: 38, waist: 86 }, lengthUnit: 'cm', note: 'Morning' } });
  });
  it('starts a second entry rather than mix centimetres and inches', () => {
    const plan = bodySave({ about, bodyLog: [entry('a', NOON, { measurements: { neck: 38 }, lengthUnit: 'cm' })] }, { waist: 86.36 }, 'lb', NOW);
    expect(plan.entry).toEqual({ input: { date: NOW, measurements: { waist: 34 }, lengthUnit: 'in' } });
  });
  it('keeps the other personal details when the height changes, and writes no log entry for it', () => {
    expect(bodySave({ about: { ...about, birthYear: 1990 } }, { height: 180 }, 'kg', NOW)).toEqual({ about: { ...about, birthYear: 1990, height: 180, lengthUnit: 'cm' } });
  });
});

it('is closed to anyone who cannot be 18 yet', () => {
  expect(ageGate(2010, NOW)).toBe('under'); expect(ageGate(2009, NOW)).toBe('ask'); expect(ageGate(undefined, NOW)).toBe('ask');
});
