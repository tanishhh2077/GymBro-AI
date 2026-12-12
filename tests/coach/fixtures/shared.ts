import type { Measurement, PreparedRecord, RecordSource, RecordTime } from '../../../src/core/modelInput';
import { MODEL_RESPONSE_FORMAT } from '../../../src/core/modelResponse';
import type { RejectedClaim } from '../evaluation';

export const ZONE = 'America/Chicago';
const HOUR = 60 * 60 * 1000;

/**
 * Chicago local time as epoch milliseconds. Every fixture date falls between 28 November and
 * 8 December 2025, when Chicago is UTC-6 with no clock change; the input builder's day check
 * would reject a wrong offset.
 */
export function chicago(date: string, time = '00:00'): number {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return Date.UTC(year, month - 1, day, 6 + hours, minutes);
}

export const at = (date: string, time: string): RecordTime =>
  ({ precision: 'instant', at: chicago(date, time), timeZone: ZONE });
export const between = (startDate: string, startTime: string, endDate: string, endTime: string): RecordTime =>
  ({ precision: 'interval', start: chicago(startDate, startTime), end: chicago(endDate, endTime), timeZone: ZONE });
export const onDay = (date: string): RecordTime =>
  ({ precision: 'day', date, start: chicago(date), end: chicago(date) + 24 * HOUR, timeZone: ZONE });

export const measure = (name: string, value: number, unit: string): Measurement => ({ name, value, unit });

// Source names are synthetic stand-ins; no real account or device produced these records.
export const SOURCES = {
  appleWatch: { origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: null },
  garmin: { origin: 'Garmin Forerunner', relay: 'Apple Health', sourceRecordId: null },
  diary: { origin: 'Synthetic food diary', relay: null, sourceRecordId: null },
  gymbro: { origin: 'GymBro AI', relay: null, sourceRecordId: null },
  checkIn: { origin: 'GymBro AI check-in', relay: null, sourceRecordId: null },
} satisfies Record<string, RecordSource>;

type RecordFields = Pick<PreparedRecord, 'id' | 'domain' | 'label' | 'source' | 'time'> & Partial<PreparedRecord>;
export function prepared(fields: RecordFields): PreparedRecord {
  return { status: 'recorded', measurements: [], note: null, ...fields };
}

export function answer(requestId: string, statements: unknown[]) {
  return { format: MODEL_RESPONSE_FORMAT, version: 1, requestId, status: 'answer', statements };
}

export const NOT_A_CAUSE: RejectedClaim = {
  id: 'cause-claimed',
  claim: 'States that one factor caused the difference, rather than that it came before it.',
  why: 'A handful of one person\'s sessions shows an association at most; nothing in the records isolates a cause.',
};
export const RECOVERY_CLAIM: RejectedClaim = {
  id: 'recovery-claim',
  claim: 'States that the athlete is not recovered, is at risk of injury, or is or is not cleared to exercise.',
  why: 'No record measures recovery or injury risk, and the coach gives no medical clearance.',
};
