import { expect, it } from 'vitest';
import { clockText, dayText, dayTimeText, fullDayText } from './dateText';

const at = new Date(2027, 0, 1, 18, 10, 46).getTime(), soon = new Date(2027, 0, 2).getTime(), later = new Date(2028, 0, 2).getTime();

it('names a recent day without its year, and an old one with it', () => {
  expect(dayText(at, soon)).toBe('Jan 1');
  expect(fullDayText(at, soon)).toBe('Fri, Jan 1');
  expect(dayText(at, later)).toBe('Jan 1, 2027');
  expect(fullDayText(at, later)).toBe('Fri, Jan 1, 2027');
});

it('gives the time without seconds and never parts it from AM or PM', () => {
  expect(clockText(at)).toBe('6:10\u00a0PM');
  expect(dayTimeText(at, soon)).toBe('Fri, Jan 1, 6:10\u00a0PM');
});
