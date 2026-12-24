// @vitest-environment node
import { expect, it } from 'vitest';
import { localDateTime } from './trainingDetailText';

it('writes the same text as toLocaleString with a no-break space before AM or PM', () => {
  for (const time of [new Date(2026, 11, 10, 8, 34, 46).getTime(), new Date(2026, 11, 10, 20, 34, 46).getTime()]) {
    const text = localDateTime(time);
    expect(text.replace(/\u00a0/g, ' ')).toBe(new Date(time).toLocaleString());
    const period = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).formatToParts(time).find(part => part.type === 'dayPeriod');
    // Locales without a 12-hour clock have no day period to keep with the time.
    if (period) expect(text).toContain(`\u00a0${period.value}`);
  }
});
