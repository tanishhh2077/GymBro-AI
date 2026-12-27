/**
 * Turns daily step and distance totals, already read and normalized to the athlete's local days,
 * into evidence that buildModelInput accepts: one `activity` PreparedRecord per source and day, plus
 * AvailabilityGaps for requested days that no source reported. It knows no connector: a later
 * adapter maps HealthKit or Health Connect day totals onto WalkingDaySummary.
 *
 * Units: steps are a whole-number count with the unit "steps". Distance keeps the unit the source
 * reported, metres ("m") or kilometres ("km"), unconverted: 0.07 km times 1000 is 70.00000000000001
 * in binary floating point, and the response checker shows a value and unit exactly as the evidence
 * gives them. Every metric must declare its unit, so a total in kilometres cannot be read as metres.
 * Other units, such as miles, are refused; the caller converts them.
 *
 * Zero and absence: a reported 0 stays a measurement of 0, and -0 is stored as 0. A metric left out
 * or set to null is not reported: it gets no measurement, and the record's note says so in fixed
 * wording. A summary with neither metric makes no record. Requested days that no source reported
 * form `not-recorded` gaps, one per run of consecutive days, so an empty read never becomes zero.
 *
 * Time: a record covers its local calendar day, from the first instant whose local date is that
 * date to the first instant of the next date, so a day with a clock change lasts 23 or 25 hours.
 * Every summary must name the request's time zone. A summary read before its day ended covers only
 * part of the day: its note says so and it is listed in `partialDays`, so a zero read just after
 * midnight is not taken for a day without walking.
 *
 * Overlap: a phone and a watch carried together both count the same steps, so their totals for one
 * day overlap by an unknown amount. Adding them would double count; taking the larger or a preferred
 * device would be a choice no source made. Each source's summary therefore stays its own record, the
 * day is listed in `overlaps`, and each of those records carries a fixed note. Sleep evidence instead
 * reports several sources as unavailable because it must build one asleep total from stage samples;
 * here each source already gives its own total, and dropping both would turn a measured day into a
 * gap. Duplicate merging does not apply either: it joins only athlete-confirmed links between timed
 * sessions and refuses day records.
 *
 * Duplicates: a source is its origin and relay. A second summary of one day from one source, even an
 * identical repeated read, is refused rather than kept twice or picked; remove repeated reads and
 * resolve differing ones first. A source record ID may name only one summary.
 */
import {
  MAX_INPUT_RECORDS, MODEL_INPUT_LIMITS,
  type AvailabilityGap, type Measurement, type PreparedRecord, type RecordSource,
} from './modelInput';

export const MAX_WALKING_SUMMARIES = MAX_INPUT_RECORDS;
/** The model input's request range is at most 31 days. */
export const MAX_WALKING_DAYS = 31;

const GAP_PREFIX = 'walking-gap:';
const LABEL = 'Daily steps and distance';
const UNITS = { steps: ['steps'], distance: ['m', 'km'] } as const;
const NOTES = {
  steps: 'Not reported by the source: steps.',
  distance: 'Not reported by the source: distance.',
  partial: 'Read before this day ended, so the totals cover only part of the day.',
  overlap: 'Another source also reported this day. Totals from different sources can include the same walking, '
    + 'so they are kept separate and not added.',
};
const HOUR = 60 * 60 * 1000;
/** buildModelInput rejects a gap longer than 31 days, which 31 local days with a 25-hour day would be. */
const MAX_GAP_MS = 31 * 24 * HOUR;
const MAX_TIME = 8.64e15;

export type WalkingEvidenceErrorReason =
  | 'invalid-request' | 'invalid-summary' | 'invalid-time' | 'invalid-value' | 'missing-unit' | 'unsupported-unit'
  | 'outside-request' | 'duplicate-id' | 'duplicate-day' | 'duplicate-source-record' | 'too-many-summaries';

export class WalkingEvidenceError extends Error {
  readonly reason: WalkingEvidenceErrorReason;
  constructor(reason: WalkingEvidenceErrorReason, message: string) {
    super(message);
    this.name = 'WalkingEvidenceError';
    this.reason = reason;
  }
}

/** A total the source reported. Leave the metric out, or null, when the source did not report it; never send 0 for it. */
export interface WalkingMetric { value: number; unit: string }

export interface WalkingDaySummary {
  /** Becomes the record ID. */
  id: string;
  /** The local calendar day the totals cover, written YYYY-MM-DD. */
  date: string;
  /** The IANA zone that defines the day; it must be the request's zone. */
  timeZone: string;
  source: RecordSource;
  /** When the app read the totals, in integer epoch milliseconds. */
  readAt: number;
  steps?: WalkingMetric | null;
  distance?: WalkingMetric | null;
}

export interface WalkingRequest {
  /** The first and last local days to cover, inclusive, written YYYY-MM-DD; at most 31 days. */
  firstDate: string;
  lastDate: string;
  timeZone: string;
  /** The store the summaries were read from, named on gaps. */
  feed: { origin: string | null; relay: string | null };
}

export interface WalkingOverlap { date: string; recordIds: string[] }

export interface WalkingEvidence {
  /** Ordered by date, then origin, relay and ID. */
  records: PreparedRecord[];
  gaps: AvailabilityGap[];
  /** Days that more than one source reported; their records stay separate and are never added. */
  overlaps: WalkingOverlap[];
  /** IDs of summaries that reported neither steps nor distance, which make no record. */
  notReported: string[];
  /** IDs of records read before their day ended. */
  partialDays: string[];
}

type Span = { start: number; end: number };
interface Checked { summary: WalkingDaySummary; span: Span; measurements: Measurement[]; notes: string[] }

export function prepareWalkingEvidence(request: WalkingRequest, summaries: readonly WalkingDaySummary[]): WalkingEvidence {
  const days = validateRequest(request);
  if (!Array.isArray(summaries)) throw new WalkingEvidenceError('invalid-request', 'Walking summaries must be a list.');
  if (summaries.length > MAX_WALKING_SUMMARIES) {
    throw new WalkingEvidenceError('too-many-summaries', `At most ${MAX_WALKING_SUMMARIES} walking summaries are accepted.`);
  }

  const ids = new Set<string>();
  const sourceDays = new Map<string, number>();
  const sourceRecords = new Set<string>();
  const checked = summaries.map((summary, index) => {
    const result = validateSummary(summary, index, request, days);
    if (ids.has(summary.id)) throw new WalkingEvidenceError('duplicate-id', `Summary ${index + 1} reuses another summary's ID.`);
    ids.add(summary.id);
    const { origin, relay, sourceRecordId } = summary.source;
    const dayKey = JSON.stringify([origin, relay, summary.date]);
    const earlier = sourceDays.get(dayKey);
    if (earlier !== undefined) {
      throw new WalkingEvidenceError('duplicate-day', `Summaries ${earlier + 1} and ${index + 1} both report ${summary.date} `
        + `from ${describeSource(summary.source)}; send one summary per source and day, after removing repeated reads and resolving differing ones.`);
    }
    sourceDays.set(dayKey, index);
    if (sourceRecordId !== null) {
      const recordKey = JSON.stringify([origin, relay, sourceRecordId]);
      if (sourceRecords.has(recordKey)) {
        throw new WalkingEvidenceError('duplicate-source-record',
          `Summary ${index + 1} repeats another summary's source record ID from the same origin and relay.`);
      }
      sourceRecords.add(recordKey);
    }
    return result;
  }).sort((a, b) => compareText(a.summary.date, b.summary.date)
    || compareText(a.summary.source.origin ?? '', b.summary.source.origin ?? '')
    || compareText(a.summary.source.relay ?? '', b.summary.source.relay ?? '')
    || compareText(a.summary.id, b.summary.id));

  const reported = checked.filter(item => item.measurements.length > 0);
  const byDate = new Map<string, Checked[]>();
  for (const item of reported) byDate.set(item.summary.date, [...(byDate.get(item.summary.date) ?? []), item]);
  const overlaps: WalkingOverlap[] = [];
  for (const [date, items] of byDate) {
    if (items.length < 2) continue;
    for (const item of items) item.notes.push(NOTES.overlap);
    overlaps.push({ date, recordIds: items.map(item => item.summary.id).sort(compareText) });
  }

  const records = reported.map(({ summary, span, measurements, notes }): PreparedRecord => ({
    id: summary.id, domain: 'activity', label: LABEL, status: 'recorded',
    source: { origin: summary.source.origin, relay: summary.source.relay, sourceRecordId: summary.source.sourceRecordId },
    time: { precision: 'day', date: summary.date, start: span.start, end: span.end, timeZone: request.timeZone },
    readAt: positiveZero(summary.readAt),
    measurements,
    note: notes.length > 0 ? notes.join(' ') : null,
  }));
  return {
    records,
    gaps: missingDayGaps(days, new Set(byDate.keys()), request.feed),
    overlaps,
    notReported: checked.filter(item => item.measurements.length === 0).map(item => item.summary.id),
    partialDays: reported.filter(item => item.summary.readAt < item.span.end).map(item => item.summary.id),
  };
}

/** One gap per run of consecutive unreported days, split where a gap would pass buildModelInput's limit. */
function missingDayGaps(days: Map<string, Span>, reported: Set<string>, feed: WalkingRequest['feed']): AvailabilityGap[] {
  const gaps: AvailabilityGap[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length === 0) return;
    const first = run[0];
    const last = run[run.length - 1];
    gaps.push({
      id: GAP_PREFIX + first, domain: 'activity', reason: 'not-recorded',
      detail: first === last ? `No source reported steps or distance on ${first}.`
        : `No source reported steps or distance from ${first} to ${last}.`,
      source: { origin: feed.origin, relay: feed.relay }, start: days.get(first)!.start, end: days.get(last)!.end,
    });
    run = [];
  };
  for (const [date, span] of days) {
    if (reported.has(date)) { flush(); continue; }
    if (run.length > 0 && span.end - days.get(run[0])!.start > MAX_GAP_MS) flush();
    run.push(date);
  }
  flush();
  return gaps;
}

/** Returns each requested day that exists in the zone, in order, with its start and end. */
function validateRequest(request: WalkingRequest): Map<string, Span> {
  const invalid = (detail: string) => new WalkingEvidenceError('invalid-request', detail);
  if (!isObject(request)) throw invalid('The walking request must be an object.');
  const { firstDate, lastDate, timeZone, feed } = request;
  if (!isCalendarDate(firstDate) || !isCalendarDate(lastDate) || lastDate < firstDate) {
    throw invalid('The walking request needs a first and a last date written YYYY-MM-DD, the last on or after the first.');
  }
  if (!isZone(timeZone)) throw invalid('The walking request needs a known IANA time zone.');
  if (!isObject(feed) || !validSourceNames(feed)) throw invalid('The walking request needs a known feed origin or relay to name on gaps.');
  const days = new Map<string, Span>();
  let count = 0;
  for (let date = firstDate; date <= lastDate; date = nextDate(date)) {
    if (++count > MAX_WALKING_DAYS) throw invalid(`The walking request may cover at most ${MAX_WALKING_DAYS} days.`);
    const start = dayStart(date, timeZone);
    const end = dayStart(nextDate(date), timeZone);
    if (!isTime(start) || !isTime(end)) throw invalid('The walking request covers a day before 1970 or past the latest supported time.');
    // A date the zone skipped entirely, such as 30 December 2011 in Samoa, has no day to cover.
    if (localDate(start, timeZone) === date) days.set(date, { start, end });
  }
  return days;
}

function validateSummary(summary: WalkingDaySummary, index: number, request: WalkingRequest, days: Map<string, Span>): Checked {
  const where = `Summary ${index + 1}`;
  const invalid = (detail: string) => new WalkingEvidenceError('invalid-summary', `${where} ${detail}`);
  const badTime = (detail: string) => new WalkingEvidenceError('invalid-time', `${where} ${detail}`);
  if (!isObject(summary)) throw invalid('is not an object.');
  if (!isText(summary.id, MODEL_INPUT_LIMITS.id)) throw invalid(`needs an ID of 1 to ${MODEL_INPUT_LIMITS.id} characters.`);
  const source = summary.source;
  if (!isObject(source) || !validSourceNames(source)
      || !(source.sourceRecordId === null || isText(source.sourceRecordId, MODEL_INPUT_LIMITS.id))) {
    throw invalid('needs a known origin or relay and a source record ID or null.');
  }
  if (!isCalendarDate(summary.date)) throw badTime('has a date that is not a real calendar date written YYYY-MM-DD.');
  if (summary.timeZone !== request.timeZone) {
    throw badTime(`names another time zone than the request's ${request.timeZone}; normalize every summary to the request's local days.`);
  }
  if (summary.date < request.firstDate || summary.date > request.lastDate) {
    throw new WalkingEvidenceError('outside-request',
      `${where} reports ${summary.date}, outside the requested days ${request.firstDate} to ${request.lastDate}.`);
  }
  const span = days.get(summary.date);
  if (!span) throw badTime('names a date that does not exist in its time zone.');
  if (!isTime(summary.readAt)) throw badTime('needs a read time in whole epoch milliseconds.');
  if (summary.readAt < span.start) throw badTime('was read before its day began, so it cannot hold that day\'s totals.');

  const steps = readMetric(summary.steps, 'steps', where);
  const distance = readMetric(summary.distance, 'distance', where);
  const measurements = [steps, distance].filter((measurement): measurement is Measurement => measurement !== null);
  // A summary with neither metric makes no record, so only a record names the metric it lacks.
  const notes = measurements.length === 0 ? [] : [...(steps ? [] : [NOTES.steps]), ...(distance ? [] : [NOTES.distance])];
  if (summary.readAt < span.end) notes.push(NOTES.partial);
  return { summary, span, measurements, notes };
}

function readMetric(metric: unknown, name: 'steps' | 'distance', where: string): Measurement | null {
  if (metric === undefined || metric === null) return null;
  const allowed: readonly string[] = UNITS[name];
  const units = allowed.map(unit => `"${unit}"`).join(' or ');
  if (typeof metric === 'number') {
    throw new WalkingEvidenceError('missing-unit', `${where} gives ${name} as a bare number; send { value, unit } with the unit ${units}.`);
  }
  if (!isObject(metric)) throw new WalkingEvidenceError('invalid-summary', `${where} gives ${name} that is not { value, unit }.`);
  const { value, unit } = metric;
  if (unit === undefined || unit === null || unit === '') {
    throw new WalkingEvidenceError('missing-unit', `${where} reports ${name} without a unit; use ${units}.`);
  }
  if (typeof unit !== 'string' || !allowed.includes(unit)) {
    throw new WalkingEvidenceError('unsupported-unit', `${where} reports ${name} in an unsupported unit; use ${units} and convert other units first.`);
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new WalkingEvidenceError('invalid-value',
      `${where} reports ${name} without a finite value of 0 or more; leave out a metric the source did not report.`);
  }
  if (name === 'steps' && !Number.isSafeInteger(value)) {
    throw new WalkingEvidenceError('invalid-value', `${where} reports a step count that is not a whole number.`);
  }
  return { name, value: positiveZero(value), unit };
}

// -0 passes `value < 0` and equals 0, yet arithmetic keeps its sign and Intl formats it as "-0".
function positiveZero(value: number): number {
  return value === 0 ? 0 : value;
}

function describeSource({ origin, relay }: RecordSource) {
  return origin !== null && relay !== null ? `${origin} via ${relay}` : (origin ?? relay)!;
}

/**
 * The first instant whose local date in `timeZone` is `date` or later. UTC offsets lie between
 * -12 and +14 hours, so the boundary is within 15 hours of the date's UTC midnight; a binary
 * search over local dates finds it to the millisecond without assuming the day starts at 00:00.
 */
function dayStart(date: string, timeZone: string) {
  const utcMidnight = Date.parse(`${date}T00:00:00Z`);
  let before = utcMidnight - 15 * HOUR;
  let atOrAfter = utcMidnight + 15 * HOUR;
  while (atOrAfter - before > 1) {
    const middle = Math.floor((before + atOrAfter) / 2);
    if (localDate(middle, timeZone) < date) before = middle;
    else atOrAfter = middle;
  }
  return atOrAfter;
}

function nextDate(date: string) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 24 * HOUR).toISOString().slice(0, 10);
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function localDate(time: number, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(time);
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function isZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > MODEL_INPUT_LIMITS.timeZone) return false;
  if (formatters.has(zone)) return true;
  try { localDate(0, zone); return true; } catch { return false; }
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function validSourceNames(source: Record<string, unknown>) {
  const { origin, relay } = source;
  return (origin === null || isText(origin, MODEL_INPUT_LIMITS.source))
    && (relay === null || isText(relay, MODEL_INPUT_LIMITS.source))
    && (origin !== null || relay !== null);
}

// Matches modelInput's text rule, so a record built here is never rejected there for its text.
function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max && !hasUnsafeText(value);
}

// Control characters other than tab and newline, and unpaired surrogates.
function hasUnsafeText(value: string) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if ((code < 0x20 && code !== 0x09 && code !== 0x0a) || code === 0x7f) return true;
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}

function isTime(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= MAX_TIME;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Code-unit order, not locale order, so the result never depends on the device's language.
function compareText(a: string, b: string) { return a < b ? -1 : a > b ? 1 : 0; }
