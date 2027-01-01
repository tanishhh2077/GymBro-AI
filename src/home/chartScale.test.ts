import { expect, it } from 'vitest';
import { chartScale } from './chartScale';

it.each([
  ['round lines around the values', [80, 85, 92.5, 100], { low: 80, high: 100, ticks: [80, 90, 100] }],
  ['small gains', [60, 62.5], { low: 60, high: 63, ticks: [60, 61, 62, 63] }],
  ['a lift that has not moved, in the middle', [100, 100], { low: 95, high: 105, ticks: [95, 100, 105] }],
  ['a few reps', [8, 8], { low: 7, high: 9, ticks: [7, 8, 9] }],
])('scales %s', (_what, values, scale) => expect(chartScale(values)).toEqual(scale));

it('keeps every value inside two to four lines', () => {
  for (const least of [0, 1, 7.5, 42.5, 99, 340]) for (const more of [0, .5, 3, 17.5, 60, 450]) {
    const { low, high, ticks } = chartScale([least, least + more]);
    expect(low).toBeLessThanOrEqual(least); expect(high).toBeGreaterThanOrEqual(least + more);
    expect(ticks.length).toBeGreaterThanOrEqual(2); expect(ticks.length).toBeLessThanOrEqual(4);
    expect(ticks.at(-1)).toBe(high);
  }
});
