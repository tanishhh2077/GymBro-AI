/**
 * Turns wearable vital-sign samples, already read from a health store, into evidence that
 * buildModelInput accepts: one PreparedRecord per sample, each holding exactly one measurement, or
 * an AvailabilityGap when the source listed a reading without a value. It knows no connector: a
 * later adapter maps HealthKit or Health Connect fields onto VitalSample.
 *
 * Kinds: heart rate, resting heart rate, estimated VO2 max and oxygen saturation stay separate
 * records even when they share a time, so an answer can cite each one on its own. The label and
 * measurement name are fixed per kind and no caller text enters them. "Estimated VO2 max" keeps
 * the word because watches estimate it from heart rate and pace rather than measuring oxygen use.
 *
 * Domain: every kind is filed under `heart`. Health Connect files heart rate, resting heart rate
 * and oxygen saturation under Vitals, which DOMAIN_ORDER does not have; `heart` is the nearest
 * domain, since oxygen saturation comes from the same optical wrist sensor as heart rate, `body`
 * holds body measurements such as weight, and `wellbeing` holds self-reports. VO2 max is a
 * cardiorespiratory estimate derived from heart-rate response; Apple Health lists it under Heart
 * and Health Connect under Activity, and `activity` here would set it beside movement volume.
 *
 * Time precision follows the source: heart rate at an instant or over an interval; resting heart
 * rate for a local calendar day (a daily summary) or at an instant (Health Connect stores it as
 * one); VO2 max at an instant or for a day; oxygen saturation at an instant or over an interval.
 * A day covers the first to the last instant of its local date, so a clock-change day lasts 23 or
 * 25 hours.
 *
 * Units are checked, never converted. Each kind accepts one unit string (bpm, mL/kg/min, %), so a
 * mapping error such as heart rate in Hz is reported instead of being silently rescaled. Values
 * are copied as reported. The bounds reject values that cannot be readings, not values that are
 * unusual: 0, which devices use for "no contact", and values beyond what Health Connect itself
 * accepts (1 to 300 bpm for both heart rates, at most 100 mL/kg/min and 100 %). An oxygen
 * saturation of 1 % or less is rejected as a likely 0 to 1 fraction, the form HealthKit's percent
 * unit uses (0.97 for 97 %). The bounds are not normal ranges and say nothing about health; no
 * score, zone, trend or interpretation is derived here.
 *
 * Missing values: `value: null` means the source listed a reading without a value, and becomes a
 * `not-recorded` gap over the reading's time (one millisecond for an instant, since a gap needs a
 * span). It is never reported as zero. A sample without a `value` field is rejected, because the
 * mapper may have dropped the field. -0, which parsed JSON or arithmetic can produce, is treated
 * as 0 and stored as 0 in times and read times.
 *
 * Text is checked against buildModelInput's own rules, and each source record may appear once, so
 * the result is never rejected there for its text or for a repeated source record.
 */
import {
  MAX_INPUT_RECORDS, MODEL_INPUT_LIMITS,
  type AvailabilityGap, type EvidenceDomain, type PreparedRecord, type RecordSource,
} from './modelInput';

export const VITAL_KINDS = ['heart-rate', 'resting-heart-rate', 'vo2-max-estimate', 'oxygen-saturation'] as const;
export type VitalKind = typeof VITAL_KINDS[number];

export const MAX_VITAL_SAMPLES = MAX_INPUT_RECORDS;
const HOUR = 60 * 60 * 1000;
const MAX_SPAN_MS = 31 * 24 * HOUR;
const MAX_TIME = 8.64e15;

/** `at`, `start` and `end` are integer epoch milliseconds; `end` is exclusive. A day needs its zone to place it. */
export type VitalTime =
  | { precision: 'instant'; at: number; timeZone: string | null }
  | { precision: 'interval'; start: number; end: number; timeZone: string | null }
  | { precision: 'day'; date: string; timeZone: string };

export interface VitalDefinition {
  /** The record label and measurement name. */
  readonly label: string;
  /** The lower-case name used in gap details and error messages. */
  readonly name: string;
  readonly unit: string;
  readonly domain: EvidenceDomain;
  readonly precisions: readonly VitalTime['precision'][];
  /** Inclusive bounds on a reported value; 0 is rejected for every kind. */
  readonly min: number;
  readonly max: number;
}

export const VITAL_DEFINITIONS: { readonly [K in VitalKind]: VitalDefinition } = Object.freeze({
  'heart-rate': Object.freeze({
    label: 'Heart rate', name: 'heart rate', unit: 'bpm', domain: 'heart',
    precisions: Object.freeze(['instant', 'interval'] as const), min: 1, max: 300,
  }),
  'resting-heart-rate': Object.freeze({
    label: 'Resting heart rate', name: 'resting heart rate', unit: 'bpm', domain: 'heart',
    precisions: Object.freeze(['day', 'instant'] as const), min: 1, max: 300,
  }),
  'vo2-max-estimate': Object.freeze({
    label: 'Estimated VO2 max', name: 'estimated VO2 max', unit: 'mL/kg/min', domain: 'heart',
    precisions: Object.freeze(['instant', 'day'] as const), min: 0, max: 100,
  }),
  'oxygen-saturation': Object.freeze({
    label: 'Oxygen saturation', name: 'oxygen saturation', unit: '%', domain: 'heart',
    precisions: Object.freeze(['instant', 'interval'] as const), min: 0, max: 100,
  }),
} satisfies Record<VitalKind, VitalDefinition>);

export type WearableVitalsErrorReason =
  | 'invalid-request' | 'too-many-samples' | 'invalid-sample' | 'duplicate-id' | 'duplicate-source-record'
  | 'invalid-time' | 'missing-value' | 'invalid-value' | 'negative-value' | 'out-of-range' | 'missing-unit' | 'invalid-unit';

export class WearableVitalsError extends Error {
  readonly reason: WearableVitalsErrorReason;
  constructor(reason: WearableVitalsErrorReason, message: string) {
    super(message);
    this.name = 'WearableVitalsError';
    this.reason = reason;
  }
}

export interface VitalSample {
  id: string;
  kind: VitalKind;
  /** The reported value, or null when the source lists the reading without one. Never send 0 for a missing reading. */
  value: number | null;
  /** VITAL_DEFINITIONS[kind].unit; may be null only when `value` is null. */
  unit: string | null;
  source: RecordSource;
  time: VitalTime;
  readAt?: number | null;
}

export interface WearableVitalsEvidence { records: PreparedRecord[]; gaps: AvailabilityGap[] }

interface Checked { definition: VitalDefinition; value: number | null; time: PreparedRecord['time']; start: number; end: number; readAt: number | null }
type Fail = (reason: WearableVitalsErrorReason, detail: string) => WearableVitalsError;

export function prepareWearableVitals(samples: readonly VitalSample[]): WearableVitalsEvidence {
  if (!Array.isArray(samples)) throw new WearableVitalsError('invalid-request', 'Vital samples must be a list.');
  if (samples.length > MAX_VITAL_SAMPLES) {
    throw new WearableVitalsError('too-many-samples', `At most ${MAX_VITAL_SAMPLES} vital samples are accepted at once.`);
  }

  const ids = new Set<string>();
  const sourceKeys = new Set<string>();
  const days = new Map<string, [number, number]>();
  const records: PreparedRecord[] = [];
  const gaps: AvailabilityGap[] = [];
  samples.forEach((sample, index) => {
    const { definition, value, time, start, end, readAt } = validateSample(sample, index, days);
    if (ids.has(sample.id)) throw new WearableVitalsError('duplicate-id', `Sample ${index + 1} reuses another sample's ID.`);
    ids.add(sample.id);
    const { origin, relay, sourceRecordId } = sample.source;
    if (sourceRecordId !== null) {
      const key = JSON.stringify([origin, relay, sourceRecordId]);
      if (sourceKeys.has(key)) {
        throw new WearableVitalsError('duplicate-source-record',
          `Sample ${index + 1} repeats a source record from the same origin and relay; resolve repeated reads first.`);
      }
      sourceKeys.add(key);
    }

    if (value === null) {
      gaps.push({
        id: sample.id, domain: definition.domain, reason: 'not-recorded',
        detail: `No value was reported for this ${definition.name} reading.`,
        source: { origin, relay }, start, end: end > start ? end : start + 1,
      });
      return;
    }
    records.push({
      id: sample.id, domain: definition.domain, label: definition.label, status: 'recorded',
      source: { origin, relay, sourceRecordId }, time, readAt,
      measurements: [{ name: definition.label, value, unit: definition.unit }],
      note: null,
    });
  });
  return { records, gaps };
}

function validateSample(sample: VitalSample, index: number, days: Map<string, [number, number]>): Checked {
  const where = `Sample ${index + 1}`;
  if (!isObject(sample)) throw new WearableVitalsError('invalid-sample', `${where} is not an object.`);
  if (!isText(sample.id, MODEL_INPUT_LIMITS.id)) {
    throw new WearableVitalsError('invalid-sample', `${where} needs an ID of 1 to ${MODEL_INPUT_LIMITS.id} characters.`);
  }
  if (!(VITAL_KINDS as readonly unknown[]).includes(sample.kind)) {
    throw new WearableVitalsError('invalid-sample', `${where} has an unsupported kind; use one of ${VITAL_KINDS.join(', ')}.`);
  }
  const definition = VITAL_DEFINITIONS[sample.kind];
  const fail: Fail = (reason, detail) => new WearableVitalsError(reason, `${where} (${definition.name}) ${detail}`);

  const source = sample.source;
  if (!isObject(source) || !isNullableText(source.origin, MODEL_INPUT_LIMITS.source)
      || !isNullableText(source.relay, MODEL_INPUT_LIMITS.source) || (source.origin === null && source.relay === null)
      || !isNullableText(source.sourceRecordId, MODEL_INPUT_LIMITS.id)) {
    throw fail('invalid-sample', 'needs a known origin or relay and a valid source record ID or null.');
  }
  if (sample.readAt != null && !isTime(sample.readAt)) throw fail('invalid-time', 'has an invalid read time; use whole epoch milliseconds.');
  const readAt = sample.readAt == null ? null : positiveZero(sample.readAt);
  const [time, start, end] = checkTime(sample.time, definition, fail, days);
  return { definition, value: checkValue(sample, definition, fail), time, start, end, readAt };
}

function checkValue(sample: VitalSample, definition: VitalDefinition, fail: Fail): number | null {
  if (sample.value === undefined) {
    throw fail('missing-value', 'has no value field; send value: null when the source lists the reading without a value.');
  }
  const { unit } = sample;
  const noUnit = unit === null || unit === undefined || unit === '';
  const wrongUnit = () => fail('invalid-unit',
    `must be given in ${definition.unit}; convert it in the source mapping before preparing evidence.`);
  if (sample.value === null) {
    if (!noUnit && unit !== definition.unit) throw wrongUnit();
    return null;
  }
  if (typeof sample.value !== 'number' || !Number.isFinite(sample.value)) throw fail('invalid-value', 'needs a finite number or null.');
  if (noUnit) throw fail('missing-unit', `needs its unit, ${definition.unit}.`);
  if (unit !== definition.unit) throw wrongUnit();
  const value = positiveZero(sample.value);
  if (value < 0) throw fail('negative-value', 'cannot be negative.');
  if (value === 0) throw fail('out-of-range', 'is 0, which is not a reading; send value: null when the source has no reading.');
  if (definition.unit === '%' && value <= 1) {
    throw fail('invalid-unit', 'is at most 1 %, which looks like a 0 to 1 fraction; multiply a fraction by 100 to give percent.');
  }
  if (value < definition.min) throw fail('out-of-range', `must be at least ${definition.min} ${definition.unit}, the least Health Connect accepts.`);
  if (value > definition.max) throw fail('out-of-range', `must be at most ${definition.max} ${definition.unit}, the most Health Connect accepts.`);
  return value;
}

function checkTime(
  time: VitalTime, definition: VitalDefinition, fail: Fail, days: Map<string, [number, number]>,
): [PreparedRecord['time'], number, number] {
  const invalid = (detail: string) => fail('invalid-time', detail);
  if (!isObject(time)) throw invalid('has no time.');
  if (!definition.precisions.includes(time.precision)) {
    throw invalid(`must be recorded ${definition.precisions.map(precision => PRECISION_NAMES[precision]).join(' or ')}.`);
  }
  if (time.precision === 'instant') {
    if (!isTime(time.at)) throw invalid('has an invalid instant; use whole epoch milliseconds.');
    if (time.timeZone !== null && !isZone(time.timeZone)) throw invalid('needs a known time zone or null.');
    const at = positiveZero(time.at);
    return [{ precision: 'instant', at, timeZone: time.timeZone }, at, at];
  }
  if (time.precision === 'interval') {
    if (!isTime(time.start) || !isTime(time.end) || time.end <= time.start || time.end - time.start > MAX_SPAN_MS) {
      throw invalid('must start and end at whole epoch milliseconds, ending after it starts and spanning at most 31 days.');
    }
    if (time.timeZone !== null && !isZone(time.timeZone)) throw invalid('needs a known time zone or null.');
    const start = positiveZero(time.start);
    return [{ precision: 'interval', start, end: time.end, timeZone: time.timeZone }, start, time.end];
  }
  if (!isZone(time.timeZone)) throw invalid('needs a known time zone to place its date.');
  if (!isCalendarDate(time.date)) throw invalid('has a date that is not a real calendar date in YYYY-MM-DD form.');
  const key = `${time.timeZone} ${time.date}`;
  let span = days.get(key);
  if (!span) {
    const start = dayStart(time.date, time.timeZone);
    const end = dayStart(nextDate(time.date), time.timeZone);
    if (!isTime(start) || !isTime(end) || end <= start || localDate(start, time.timeZone) !== time.date) {
      throw invalid('names a date that cannot be placed in its time zone after 1970.');
    }
    span = [start, end];
    days.set(key, span);
  }
  const [start, end] = span;
  return [{ precision: 'day', date: time.date, start, end, timeZone: time.timeZone }, start, end];
}

const PRECISION_NAMES: Record<VitalTime['precision'], string> = { instant: 'at an instant', interval: 'over an interval', day: 'for a day' };

// -0 passes `value < 0` and equals 0, yet arithmetic keeps its sign and Intl formats it as "-0".
function positiveZero(value: number): number {
  return value === 0 ? 0 : value;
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

// Matches modelInput's text rule, so a record built here is never rejected there for its text.
function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max && !hasUnsafeText(value);
}

function isNullableText(value: unknown, max: number) { return value === null || isText(value, max); }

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
