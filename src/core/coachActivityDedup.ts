/**
 * Collapses copies of one exercise or activity session that reached GymBro through more than one
 * source, so that an imported Garmin run and its matching Apple Health workout contribute one
 * session before buildModelInput. This is record bookkeeping; it gives no meaning to any value.
 *
 * Records merge only through a link that the athlete confirmed. Similar start times, durations or
 * distances never merge anything on their own: two separate runs on one morning can look alike,
 * and a wrong automatic merge would silently remove a session. Every linked record must be a
 * recorded (not planned) exercise or activity record of the same domain, with an instant or
 * interval time, and every pair of linked records must overlap in time by more than a touching
 * endpoint (an instant counts on an interval's endpoints). A link that fails these checks is
 * likely a mistake and is rejected rather than merged.
 *
 * The merged record:
 * - The primary member is the linked record whose ID sorts first in code-unit order, so neither
 *   the record order nor the link order changes the result. The merged record keeps the primary's
 *   ID, label, source, read time and note; `merges` maps that ID to every member's ID, source,
 *   time and read time, primary first and then by ID.
 * - Its time spans every member's reported time, from the earliest start to the latest end; it
 *   stays an instant only when all members are the same instant. Members' own times stay in
 *   `merges`. A known time zone is kept when every member that states one agrees; differing
 *   zones leave the merged zone unknown (null) and are reported as a conflict.
 * - A measurement kept from members is one that every member reporting its name gives the same
 *   value and unit, compared exactly. Units are never converted, so 5200 m and 5.2 km conflict.
 *   A conflicting measurement is reported and left out instead of picked or averaged.
 *   `measurementSources` attributes each kept measurement to the members that reported it.
 *
 * Unlinked records are returned as the same objects, in input order; each merged record takes the
 * input position of its earliest-listed member.
 */
import {
  MAX_INPUT_RECORDS, MODEL_INPUT_LIMITS, ModelInputError,
  type Measurement, type PreparedRecord, type RecordSource, type RecordTime,
} from './modelInput';

/** A person's confirmation that these records describe one session. */
export interface ConfirmedDuplicateLink { recordIds: readonly string[]; confirmedBy: 'athlete' }

export interface DuplicateMember { recordId: string; source: RecordSource; time: RecordTime; readAt: number | null }
export interface MergedActivity {
  members: DuplicateMember[];
  measurementSources: { name: string; recordIds: string[] }[];
}
export type MergeConflict =
  | { kind: 'measurement'; mergedRecordId: string; name: string;
    reported: { recordId: string; value: number; unit: string }[] }
  | { kind: 'time-zone'; mergedRecordId: string; reported: { recordId: string; timeZone: string | null }[] };
export interface DeduplicatedActivities {
  records: PreparedRecord[];
  merges: Map<string, MergedActivity>;
  conflicts: MergeConflict[];
}

export type DuplicateLinkErrorReason =
  | 'invalid-link' | 'unconfirmed-link' | 'too-few-records' | 'unknown-record' | 'repeated-record'
  | 'status-mismatch' | 'domain-mismatch' | 'unsupported-domain' | 'unsupported-time' | 'no-time-overlap'
  | 'too-many-measurements';

export class DuplicateLinkError extends Error {
  readonly reason: DuplicateLinkErrorReason;
  /** The zero-based position of the offending link, or null when the link list itself is malformed. */
  readonly linkIndex: number | null;
  readonly recordId: string | null;
  constructor(reason: DuplicateLinkErrorReason, message: string, linkIndex: number | null, recordId: string | null = null) {
    super(message);
    this.name = 'DuplicateLinkError';
    this.reason = reason;
    this.linkIndex = linkIndex;
    this.recordId = recordId;
  }
}

const LINKABLE_DOMAINS: readonly string[] = ['exercise', 'activity'];
const MAX_SPAN_MS = 31 * 24 * 60 * 60 * 1000;
const MAX_TIME = 8.64e15;

interface Span { start: number; end: number }

export function mergeConfirmedDuplicates(
  records: readonly PreparedRecord[], links: readonly ConfirmedDuplicateLink[],
): DeduplicatedActivities {
  if (!Array.isArray(records)) throw new ModelInputError('invalid-request', 'Records must be a list.');
  if (records.length > MAX_INPUT_RECORDS) {
    throw new ModelInputError('too-many-records', `Duplicate merging accepts at most ${MAX_INPUT_RECORDS} records.`);
  }
  const positions = new Map<string, number>();
  records.forEach((record, index) => {
    if (!isRecord(record) || !isText(record.id)) {
      throw new ModelInputError('invalid-id', `Record ${index + 1} needs an identifier of 1 to ${MODEL_INPUT_LIMITS.id} characters.`);
    }
    if (positions.has(record.id)) throw new ModelInputError('duplicate-id', `Record ${index + 1} reuses the identifier of another record.`);
    positions.set(record.id, index);
  });

  const groups = validateLinks(links, records, positions);
  const replacement = new Map<number, PreparedRecord>();
  const skipped = new Set<number>();
  const merges = new Map<string, MergedActivity>();
  const conflicts: MergeConflict[] = [];
  for (const { linkIndex, members } of groups) {
    const { record, merged, found } = mergeGroup(members, linkIndex);
    const first = Math.min(...members.map(member => positions.get(member.id)!));
    for (const member of members) skipped.add(positions.get(member.id)!);
    replacement.set(first, record);
    merges.set(record.id, merged);
    conflicts.push(...found);
  }

  const output: PreparedRecord[] = [];
  records.forEach((record, index) => {
    const merged = replacement.get(index);
    if (merged) output.push(merged);
    else if (!skipped.has(index)) output.push(record);
  });
  // Report conflicts in the order their merged records appear in the output.
  const order = new Map(output.map((record, index) => [record.id, index]));
  conflicts.sort((a, b) => order.get(a.mergedRecordId)! - order.get(b.mergedRecordId)!);
  return { records: output, merges, conflicts };
}

function validateLinks(links: unknown, records: readonly PreparedRecord[], positions: Map<string, number>) {
  if (!Array.isArray(links)) throw new DuplicateLinkError('invalid-link', 'Duplicate links must be a list.', null);
  const claimed = new Set<string>();
  return links.map((link: unknown, linkIndex) => {
    const where = `Duplicate link ${linkIndex + 1}`;
    if (!isRecord(link) || !Array.isArray(link.recordIds)) {
      throw new DuplicateLinkError('invalid-link', `${where} must be an object with a list of record IDs.`, linkIndex);
    }
    if (link.confirmedBy !== 'athlete') {
      throw new DuplicateLinkError('unconfirmed-link',
        `${where} is not confirmed by the athlete; records are merged only after a person confirms they are one session.`, linkIndex);
    }
    if (link.recordIds.length < 2) {
      throw new DuplicateLinkError('too-few-records', `${where} must name at least two records.`, linkIndex);
    }
    const members = (link.recordIds as unknown[]).map(id => {
      if (typeof id !== 'string') throw new DuplicateLinkError('invalid-link', `${where} lists a record ID that is not text.`, linkIndex);
      const position = positions.get(id);
      if (position === undefined) {
        throw new DuplicateLinkError('unknown-record', `${where} names record "${id}", which is not among the records.`, linkIndex, id);
      }
      if (claimed.has(id)) {
        throw new DuplicateLinkError('repeated-record', `${where} names record "${id}", which is already in a link.`, linkIndex, id);
      }
      claimed.add(id);
      return records[position];
    });
    return { linkIndex, members };
  });
}

function mergeGroup(group: PreparedRecord[], linkIndex: number) {
  const where = `Duplicate link ${linkIndex + 1}`;
  const members = [...group].sort((a, b) => compareText(a.id, b.id));
  const primary = members[0];
  const spans = members.map(member => {
    if (!LINKABLE_DOMAINS.includes(member.domain)) {
      throw new DuplicateLinkError('unsupported-domain',
        `${where} names record "${member.id}"; only exercise and activity records can be merged.`, linkIndex, member.id);
    }
    if (member.domain !== primary.domain) {
      throw new DuplicateLinkError('domain-mismatch',
        `${where} mixes domains: record "${member.id}" is ${member.domain}, record "${primary.id}" is ${primary.domain}.`, linkIndex, member.id);
    }
    if (member.status !== 'recorded') {
      throw new DuplicateLinkError('status-mismatch',
        `${where} names planned record "${member.id}"; only recorded sessions can be merged, and a plan is never merged with a recording.`,
        linkIndex, member.id);
    }
    validateMeasurements(member);
    return memberSpan(member, where, linkIndex);
  });
  for (let i = 0; i < spans.length; i++) {
    for (let j = i + 1; j < spans.length; j++) {
      if (!overlaps(spans[i], spans[j])) {
        throw new DuplicateLinkError('no-time-overlap',
          `${where} names records "${members[i].id}" and "${members[j].id}", which do not overlap in time, so they cannot be one session.`,
          linkIndex, members[j].id);
      }
    }
  }
  const start = Math.min(...spans.map(span => span.start));
  const end = Math.max(...spans.map(span => span.end));
  if (end - start > MAX_SPAN_MS) {
    throw new ModelInputError('invalid-time', `${where} would produce a session longer than 31 days.`);
  }

  const found: MergeConflict[] = [];
  const zones = members.map(member => ({ recordId: member.id, timeZone: member.time.timeZone }));
  const known = new Set(zones.map(zone => zone.timeZone).filter(zone => zone !== null));
  if (known.size > 1) found.push({ kind: 'time-zone', mergedRecordId: primary.id, reported: zones });
  const timeZone = known.size === 1 ? [...known][0] : null;
  const time: RecordTime = start === end ? { precision: 'instant', at: start, timeZone } : { precision: 'interval', start, end, timeZone };

  const byName = new Map<string, { recordId: string; value: number; unit: string }[]>();
  for (const member of members) {
    for (const { name, value, unit } of member.measurements) {
      const reported = byName.get(name) ?? [];
      reported.push({ recordId: member.id, value, unit });
      byName.set(name, reported);
    }
  }
  const measurements: Measurement[] = [];
  const measurementSources: MergedActivity['measurementSources'] = [];
  for (const [name, reported] of byName) {
    const { value, unit } = reported[0];
    if (reported.every(item => item.value === value && item.unit === unit)) {
      measurements.push({ name, value, unit });
      measurementSources.push({ name, recordIds: reported.map(item => item.recordId) });
    } else {
      found.push({ kind: 'measurement', mergedRecordId: primary.id, name, reported });
    }
  }
  if (measurements.length > MODEL_INPUT_LIMITS.measurements) {
    throw new DuplicateLinkError('too-many-measurements',
      `${where} would combine ${measurements.length} measurements; a record holds at most ${MODEL_INPUT_LIMITS.measurements}.`, linkIndex);
  }

  const record: PreparedRecord = {
    id: primary.id, domain: primary.domain, label: primary.label, status: primary.status,
    source: { ...primary.source }, time, readAt: primary.readAt ?? null, measurements, note: primary.note,
  };
  const merged: MergedActivity = {
    members: members.map(member => ({
      recordId: member.id, source: { ...member.source }, time: { ...member.time }, readAt: member.readAt ?? null,
    })),
    measurementSources,
  };
  return { record, merged, found };
}

function memberSpan(member: PreparedRecord, where: string, linkIndex: number): Span {
  const time = member.time as unknown;
  if (!isRecord(time)) throw new ModelInputError('invalid-time', `${where}: record "${member.id}" has no time.`);
  if (time.precision === 'day') {
    throw new DuplicateLinkError('unsupported-time',
      `${where} names day-level record "${member.id}"; its time within the day is unknown, so overlap cannot be checked.`,
      linkIndex, member.id);
  }
  if (time.precision === 'instant' && isTime(time.at)) return { start: time.at, end: time.at };
  if (time.precision === 'interval' && isTime(time.start) && isTime(time.end) && time.end > time.start) {
    return { start: time.start, end: time.end };
  }
  throw new ModelInputError('invalid-time', `${where}: record "${member.id}" needs a valid instant, or an interval that ends after it starts.`);
}

function validateMeasurements(member: PreparedRecord) {
  const where = `Record "${member.id}"`;
  if (!Array.isArray(member.measurements)) throw new ModelInputError('invalid-record', `${where} needs a list of measurements.`);
  const names = new Set<string>();
  for (const measurement of member.measurements as unknown[]) {
    if (!isRecord(measurement) || typeof measurement.name !== 'string' || names.has(measurement.name)
        || typeof measurement.value !== 'number' || !Number.isFinite(measurement.value) || typeof measurement.unit !== 'string') {
      throw new ModelInputError('invalid-record', `${where} has a measurement without a unique name, a finite value and a unit.`);
    }
    names.add(measurement.name);
  }
}

// Matches buildModelInput: an instant counts on an interval's endpoints; intervals must overlap by more than a touch.
function overlaps(a: Span, b: Span) {
  if (a.start === a.end) return a.start >= b.start && a.start <= b.end;
  if (b.start === b.end) return b.start >= a.start && b.start <= a.end;
  return a.start < b.end && b.start < a.end;
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= MODEL_INPUT_LIMITS.id;
}

function isTime(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= MAX_TIME;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Code-unit order, not locale order, so the result never depends on the device's language.
function compareText(a: string, b: string) { return a < b ? -1 : a > b ? 1 : 0; }
