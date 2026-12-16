/**
 * Simulates the phone's time zone for code that reads local time through `Date` and `Intl`.
 *
 * Setting `process.env.TZ` only moves the zone of a whole Node process. Vitest's default forks
 * pool gives each test file a process of its own, but `--pool=threads` runs every file in one
 * process, whose zone ignores later changes, so tests that set TZ failed there. This helper
 * instead makes every date's local fields and strings come from `Intl.DateTimeFormat` with an
 * explicit `timeZone`, swaps the global `Date` for one whose local-time constructor uses that
 * zone, and gives `Intl.DateTimeFormat` the zone when a caller names none. testTimeZone.test.ts
 * checks it against real Node processes started in each zone it uses.
 *
 * Call `setTimeZone` after `vi.useFakeTimers()`, whose clock it keeps, and `restoreTimeZone`
 * when the test ends. Local setters and parsing local date strings throw instead of guessing.
 * The zone name in `toString()` is Intl's name for that instant; for historical rules, such as
 * London's year-round 1970 offset, Node prints the zone's present-day name instead.
 */
const NativeDate = Date;
const NativeDateTimeFormat = Intl.DateTimeFormat;
const nativeMethods = NativeDate.prototype;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

let zone: string | null = null;
let saved: { date: DateConstructor; format: typeof Intl.DateTimeFormat; methods: Map<string, PropertyDescriptor> } | null = null;
const fieldFormats = new Map<string, Intl.DateTimeFormat>();

function currentZone(): string {
  if (zone === null) throw new Error('No simulated time zone is set; call setTimeZone first.');
  return zone;
}

function notSimulated(what: string): never {
  throw new Error(`${what} is not simulated by src/testTimeZone.ts; extend it before relying on it.`);
}

/** The local calendar fields of `time` in the simulated zone. */
function fieldsAt(time: number) {
  const name = currentZone();
  let format = fieldFormats.get(name);
  if (!format) {
    format = new NativeDateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric',
      day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    fieldFormats.set(name, format);
  }
  const part = Object.fromEntries(format.formatToParts(time).map(({ type, value }) => [type, Number(value)]));
  const millisecond = ((time % 1000) + 1000) % 1000;
  const asUtc = NativeDate.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second, millisecond);
  return { year: part.year, month: part.month - 1, day: part.day, hour: part.hour, minute: part.minute,
    second: part.second, weekday: new NativeDate(asUtc).getUTCDay(), offset: asUtc - time };
}

/**
 * The instant of a local time written as if it were UTC. Like ECMAScript, an autumn time that
 * happens twice takes the earlier instant and a spring time that never happens uses the offset
 * from before the change, so 2:30 in a skipped hour becomes 3:30.
 */
function localToUtc(asUtc: number): number {
  const before = fieldsAt(asUtc - DAY_MS).offset;
  const after = fieldsAt(asUtc + DAY_MS).offset;
  const valid = [before, after].map(offset => asUtc - offset).filter(time => fieldsAt(time).offset === asUtc - time);
  return valid.length > 0 ? Math.min(...valid) : asUtc - before;
}

/** Strings whose instant does not depend on the zone: ISO dates, which are UTC, or an explicit offset. */
function parse(text: string): number {
  if (/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(text) || /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) || /\b(?:GMT|UTC)\b/.test(text)) {
    return NativeDate.parse(text);
  }
  return notSimulated(`Parsing the local date string "${text}"`);
}

function timeFrom(args: unknown[]): number {
  if (args.length === 0) return ZonedDate.now();
  if (args.length === 1) {
    const [value] = args;
    if (typeof value === 'string') return parse(value);
    return value instanceof NativeDate ? nativeMethods.getTime.call(value) : Number(value);
  }
  const [year, month, day = 1, hour = 0, minute = 0, second = 0, millisecond = 0] = args.map(Number);
  const asUtc = NativeDate.UTC(year, month, day, hour, minute, second, millisecond);
  return Number.isNaN(asUtc) ? NaN : localToUtc(asUtc);
}

function withZone(options: Intl.DateTimeFormatOptions | undefined): Intl.DateTimeFormatOptions {
  return options?.timeZone === undefined ? { ...options, timeZone: currentZone() } : options;
}

const pad = (value: number, width = 2) => String(value).padStart(width, '0');

/** The local fields of a date, or null for an invalid date, whose getters return NaN. */
function local(date: Date) {
  const time = nativeMethods.getTime.call(date);
  return Number.isNaN(time) ? null : fieldsAt(time);
}

function dateString(date: Date) {
  const fields = local(date);
  if (!fields) return 'Invalid Date';
  return `${WEEKDAYS[fields.weekday]} ${MONTHS[fields.month]} ${pad(fields.day)} ${pad(fields.year, 4)}`;
}

function timeString(date: Date) {
  const fields = local(date);
  if (!fields) return 'Invalid Date';
  const minutesAhead = Math.round(fields.offset / 60000);
  const sign = minutesAhead < 0 ? '-' : '+';
  const name = new NativeDateTimeFormat(undefined, { timeZone: currentZone(), timeZoneName: 'long' })
    .formatToParts(nativeMethods.getTime.call(date)).find(part => part.type === 'timeZoneName')!.value;
  return `${pad(fields.hour)}:${pad(fields.minute)}:${pad(fields.second)} GMT${sign}`
    + `${pad(Math.floor(Math.abs(minutesAhead) / 60))}${pad(Math.abs(minutesAhead) % 60)} (${name})`;
}

type LocaleMethod = (this: Date, locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) => string;
const inZone = (method: LocaleMethod): LocaleMethod => function (locales, options) {
  return method.call(this, locales, withZone(options));
};

/**
 * Local-time methods installed on Date.prototype, so dates made before the zone was set, or by
 * fake timers' Date, read the simulated zone too, as they would after a real zone change.
 */
const zonedMethods: Record<string, (this: Date, ...args: never[]) => unknown> = {
  getFullYear() { return local(this)?.year ?? NaN; },
  getMonth() { return local(this)?.month ?? NaN; },
  getDate() { return local(this)?.day ?? NaN; },
  getDay() { return local(this)?.weekday ?? NaN; },
  getHours() { return local(this)?.hour ?? NaN; },
  getMinutes() { return local(this)?.minute ?? NaN; },
  getSeconds() { return local(this)?.second ?? NaN; },
  // Date counts the offset the other way round, in minutes behind UTC; `|| 0` avoids -0.
  getTimezoneOffset() { const fields = local(this); return fields ? -fields.offset / 60000 || 0 : NaN; },
  toDateString() { return dateString(this); },
  toTimeString() { return timeString(this); },
  toString(this: Date) { const date = dateString(this); return date === 'Invalid Date' ? date : `${date} ${timeString(this)}`; },
  toLocaleString: inZone(nativeMethods.toLocaleString),
  toLocaleDateString: inZone(nativeMethods.toLocaleDateString),
  toLocaleTimeString: inZone(nativeMethods.toLocaleTimeString),
  ...Object.fromEntries(['setFullYear', 'setMonth', 'setDate', 'setHours', 'setMinutes', 'setSeconds', 'setMilliseconds']
    .map(name => [name, () => notSimulated(`Date.prototype.${name}`)])),
};

class ZonedDate extends NativeDate {
  constructor(...args: unknown[]) {
    super(timeFrom(args));
  }
  static override now(): number {
    if (!saved) throw new Error('No simulated time zone is set; call setTimeZone first.');
    return saved.date.now();
  }
  static override parse(text: string): number { return parse(String(text)); }
}

/** Intl.DateTimeFormat, callable with or without `new`, defaulting to the simulated zone. */
const ZonedDateTimeFormat = Object.assign(
  function DateTimeFormat(locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
    return new NativeDateTimeFormat(locales, withZone(options));
  },
  { supportedLocalesOf: NativeDateTimeFormat.supportedLocalesOf },
) as unknown as typeof Intl.DateTimeFormat;
// Shares the real prototype, so `instanceof Intl.DateTimeFormat` still holds for its results.
Object.defineProperty(ZonedDateTimeFormat, 'prototype', { value: NativeDateTimeFormat.prototype });

/** Makes `name`, an IANA zone such as 'America/Chicago', the zone local time is read in. */
export function setTimeZone(name: string): void {
  new NativeDateTimeFormat('en-US', { timeZone: name }); // Throws a RangeError for an unknown zone.
  zone = name;
  if (saved) return;
  const methods = new Map(Object.keys(zonedMethods).map(key => [key, Object.getOwnPropertyDescriptor(nativeMethods, key)!]));
  saved = { date: globalThis.Date, format: Intl.DateTimeFormat, methods };
  for (const [key, method] of Object.entries(zonedMethods)) {
    Object.defineProperty(nativeMethods, key, { ...methods.get(key), value: method });
  }
  globalThis.Date = ZonedDate as unknown as DateConstructor;
  Intl.DateTimeFormat = ZonedDateTimeFormat;
}

/**
 * Puts back the Date methods, and the `Date` and `Intl.DateTimeFormat` globals unless something
 * else, such as `vi.useRealTimers()`, has replaced them since. Safe to call when nothing is set.
 */
export function restoreTimeZone(): void {
  if (!saved) return;
  for (const [key, descriptor] of saved.methods) Object.defineProperty(nativeMethods, key, descriptor);
  if (globalThis.Date === (ZonedDate as unknown)) globalThis.Date = saved.date;
  if (Intl.DateTimeFormat === ZonedDateTimeFormat) Intl.DateTimeFormat = saved.format;
  saved = null;
  zone = null;
}
