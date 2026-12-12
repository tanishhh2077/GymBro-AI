import type { VegaActivity } from '@/types/vega';
import { ModelInputError, type Measurement, type PreparedRecord } from './modelInput';

/** An activity summary for one already-selected Vega athlete. Metrics are optional on the current client projection. */
export type VegaActivityEvidenceFields = Pick<VegaActivity, 'id' | 'sport' | 'started_at' | 'distance_m'> & {
  elapsed_s?: number | null;
  moving_s?: number | null;
  elevation_gain_m?: number | null;
  avg_hr?: number | null;
  max_hr?: number | null;
  avg_power_w?: number | null;
};

const SPORT_LABELS = new Map([
  ['run', 'Run'], ['ride', 'Ride'], ['swim', 'Swim'], ['strength', 'Strength workout'],
]);
const METRICS = [
  ['distance_m', 'Distance', 'm'],
  ['elapsed_s', 'Elapsed time', 's'],
  ['moving_s', 'Moving time', 's'],
  ['elevation_gain_m', 'Elevation gain', 'm'],
  ['avg_hr', 'Average heart rate', 'bpm'],
  ['max_hr', 'Maximum heart rate', 'bpm'],
  ['avg_power_w', 'Average power', 'W'],
] as const;
const OFFSET_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const MAX_ELAPSED_S = 31 * 24 * 60 * 60;
const MAX_DATE_MS = 8.64e15;

function parseStart(timestamp: string): number {
  if (typeof timestamp === 'string' && OFFSET_TIMESTAMP.test(timestamp)) {
    const start = Date.parse(timestamp);
    const calendarTime = timestamp.slice(0, 19);
    const calendarAsUtc = Date.parse(calendarTime + 'Z');
    // Date.parse can silently carry impossible dates into the next month.
    if (Number.isFinite(start) && start >= 0 && Number.isFinite(calendarAsUtc)
      && new Date(calendarAsUtc).toISOString().slice(0, 19) === calendarTime) {
      return start;
    }
  }
  throw new ModelInputError('invalid-time', 'Vega activity evidence needs a valid start time with an explicit offset.');
}

// -0 passes `value < 0` and equals 0, yet arithmetic keeps its sign and Intl formats it as "-0".
// It can arrive from parsed JSON ("-0" or "-0.0") or from arithmetic, and still means a recorded zero.
function positiveZero(value: number): number {
  return value === 0 ? 0 : value;
}

/** Prepare one recorded summary; filenames, routes and Vega coach text never enter the evidence. */
export function prepareVegaActivityEvidence(
  activity: VegaActivityEvidenceFields, readAt: number | null = null,
): PreparedRecord {
  if (!Number.isSafeInteger(activity.id) || activity.id < 1) {
    throw new ModelInputError('invalid-id', 'Vega activity evidence needs a positive activity ID.');
  }
  if (typeof activity.sport !== 'string' || activity.sport.trim() === '') {
    throw new ModelInputError('invalid-record', 'Vega activity evidence needs a sport.');
  }
  if (readAt !== null && (!Number.isSafeInteger(readAt) || readAt < 0 || readAt > MAX_DATE_MS)) {
    throw new ModelInputError('invalid-time', 'Vega activity evidence has an invalid source read time.');
  }

  const start = parseStart(activity.started_at);
  const measurements: Measurement[] = [];
  for (const [field, name, unit] of METRICS) {
    const value = activity[field];
    if (value == null) continue;
    if (!Number.isFinite(value) || value < 0 || (unit === 's' && !Number.isSafeInteger(value))) {
      throw new ModelInputError('invalid-record', 'Vega activity evidence has an invalid measurement: ' + name + '.');
    }
    // Vega treats zero heart rate as lost sensor contact.
    if (unit === 'bpm' && value === 0) continue;
    measurements.push({ name, value: positiveZero(value), unit });
  }

  const elapsedSeconds = activity.elapsed_s ?? 0;
  if (elapsedSeconds > MAX_ELAPSED_S) {
    throw new ModelInputError('invalid-time', 'Vega activity evidence spans more than 31 days.');
  }

  return {
    id: 'vega-activity:' + activity.id,
    domain: 'exercise',
    status: 'recorded',
    label: SPORT_LABELS.get(activity.sport) ?? 'Vega activity',
    source: { origin: null, relay: 'Vega', sourceRecordId: String(activity.id) },
    // Vega rounds elapsed time to seconds and includes pauses. Moving time cannot locate the end.
    time: elapsedSeconds > 0
      ? { precision: 'interval', start, end: start + elapsedSeconds * 1000, timeZone: null }
      : { precision: 'instant', at: start, timeZone: null },
    readAt: readAt === null ? null : positiveZero(readAt),
    measurements,
    note: null,
  };
}
