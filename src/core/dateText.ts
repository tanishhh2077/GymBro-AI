const LONG_AGO = 300 * 86_400_000;
type Parts = Intl.DateTimeFormatOptions;
// The year is said only where the day and month alone could mean another year.
const dayParts = (at: number, now: number): Parts => ({ month: 'short', day: 'numeric', ...(Math.abs(now - at) < LONG_AGO ? {} : { year: 'numeric' }) });

/** A day in a list, table or chart: "Jan 1", or "Jan 1, 2025" once that is long ago. */
export const dayText = (at: number, now = Date.now()) => new Date(at).toLocaleDateString(undefined, dayParts(at, now));
/** A day on its own, where the weekday helps place it: "Fri, Jan 1". */
export const fullDayText = (at: number, now = Date.now()) => new Date(at).toLocaleDateString(undefined, { weekday: 'short', ...dayParts(at, now) });
/** "6:10 PM", without seconds. No-break spaces: Larger text on a 320 px phone stranded "PM" on the next line. */
export const clockText = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\u00a0');
/** "Fri, Jan 1, 6:10 PM". */
export const dayTimeText = (at: number, now = Date.now()) => `${fullDayText(at, now)}, ${clockText(at)}`;
