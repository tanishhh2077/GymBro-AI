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
 * Repeated reads of one source record (the same origin, relay and non-null source record ID, the
 * rule buildModelInput applies) are rejected across all input records, linked or not. Otherwise a
 * second read could hide behind a merge whose primary is another source and be counted twice.
 *
 * Every linked record is checked for the fields the merge drops or carries into `merges` (label,
 * note, source, read time, time and time zone, measurements), with buildModelInput's error reasons.
 * Unlinked records are left for buildModelInput to validate.
 *
 * The merged record:
 * - The primary member is the linked record whose ID sorts first in code-unit order, so neither
 *   the record order nor the link order changes the result. The merged record keeps the primary's
 *   ID, label, source, read time, note and time. `merges` maps that ID to every member's ID,
 *   source, time and read time, primary first and then by ID; `mergedIdOf` maps every member ID
 *   to the merged ID, so a question about any copy can find the merged record.
 * - When members report different times (start, end, precision or time zone), the merged record
 *   keeps the primary's own time and a `time` conflict lists every member's time. A span covering
 *   all members would be a time that no source reported.
 * - A measurement kept from members is one that every member reporting its name gives the same
 *   value and unit, compared exactly. Units are never converted, so 5200 m and 5.2 km conflict.
 *   A conflicting measurement is reported and left out instead of picked or averaged.
 *   `measurementSources` attributes each kept measurement to the members that reported it.
 *
 * Unlinked records are returned as the same objects, in input order; each merged record takes the
 * input position of its earliest-listed member. Inputs are never modified.
 */
import {
  DOMAIN_ORDER, MAX_INPUT_RECORDS, MODEL_INPUT_LIMITS, ModelInputError,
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
  | { kind: 'time'; mergedRecordId: string; reported: { recordId: string; time: RecordTime }[] };
export interface DeduplicatedActivities {
  records: PreparedRecord[];
  merges: Map<string, MergedActivity>;
  /** Every linked record ID, primary included, mapped to the ID of the record it was merged into. */
  mergedIdOf: Map<string, string>;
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
  const sourceKeys = new Set<string>();
  records.forEach((record, index) => {
    if (!isRecord(record) || !isText(record.id, MODEL_INPUT_LIMITS.id)) {
      throw new ModelInputError('invalid-id', `Record ${index + 1} needs an identifier of 1 to ${MODEL_INPUT_LIMITS.id} characters.`);
    }
    if (positions.has(record.id)) throw new ModelInputError('duplicate-id', `Record ${index + 1} reuses the identifier of another record.`);
    positions.set(record.id, index);
    const source = record.source as unknown;
    if (isRecord(source) && typeof source.sourceRecordId === 'string') {
      const key = JSON.stringify([source.origin, source.relay, source.sourceRecordId]);
      if (sourceKeys.has(key)) {
        throw new ModelInputError('duplicate-source-record',
          `Record ${index + 1} repeats a source record identifier from the same origin and relay; remove repeated reads before merging.`);
      }
      sourceKeys.add(key);
    }
  });

  const groups = validateLinks(links, records, positions);
  const replacement = new Map<number, PreparedRecord>();
  const skipped = new Set<number>();
  const merges = new Map<string, MergedActivity>();
  const mergedIdOf = new Map<string, string>();
  const conflicts: MergeConflict[] = [];
  for (const { linkIndex, members } of groups) {
    const { record, merged, found } = mergeGroup(members, linkIndex);
    const first = Math.min(...members.map(member => positions.get(member.id)!));
    for (const member of members) skipped.add(positions.get(member.id)!);
    replacement.set(first, record);
    merges.set(record.id, merged);
    for (const member of merged.members) mergedIdOf.set(member.recordId, record.id);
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
  return { records: output, merges, mergedIdOf, conflicts };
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
  const spans = members.map(member => validateMember(member, where, linkIndex));
  for (const member of members) {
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
  }
  for (let i = 0; i < spans.length; i++) {
    for (let j = i + 1; j < spans.length; j++) {
      if (!overlaps(spans[i], spans[j])) {
        throw new DuplicateLinkError('no-time-overlap',
          `${where} names records "${members[i].id}" and "${members[j].id}", which do not overlap in time, so they cannot be one session.`,
          linkIndex, members[j].id);
      }
    }
  }

  const found: MergeConflict[] = [];
  const primaryTime = timeKey(primary.time);
  if (members.some(member => timeKey(member.time) !== primaryTime)) {
    found.push({ kind: 'time', mergedRecordId: primary.id,
      reported: members.map(member => ({ recordId: member.id, time: { ...member.time } })) });
  }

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
    source: { ...primary.source }, time: { ...primary.time }, readAt: primary.readAt ?? null, measurements, note: primary.note,
  };
  const merged: MergedActivity = {
    members: members.map(member => ({
      recordId: member.id, source: { ...member.source }, time: { ...member.time }, readAt: member.readAt ?? null,
    })),
    measurementSources,
  };
  return { record, merged, found };
}

/** Checks the fields a merge drops or carries, with buildModelInput's reasons, and returns the record's time span. */
function validateMember(member: PreparedRecord, where: string, linkIndex: number): Span {
  const record = `${where}: record "${member.id}"`;
  const invalid = (detail: string) => new ModelInputError('invalid-record', `${record} ${detail}`);
  if (!DOMAIN_ORDER.includes(member.domain)) throw invalid('has an unsupported domain.');
  if (member.status !== 'recorded' && member.status !== 'planned') throw invalid('must be recorded or planned.');
  if (!isText(member.label, MODEL_INPUT_LIMITS.label)) throw invalid(`needs a label of at most ${MODEL_INPUT_LIMITS.label} characters.`);
  if (member.note !== null && !isText(member.note, MODEL_INPUT_LIMITS.note)) {
    throw invalid(`has a note that is empty, malformed or longer than ${MODEL_INPUT_LIMITS.note} characters.`);
  }
  const source = member.source as unknown;
  if (!isRecord(source) || !validSourceName(source.origin) || !validSourceName(source.relay)
      || (source.origin === null && source.relay === null)
      || (source.sourceRecordId !== null && !isText(source.sourceRecordId, MODEL_INPUT_LIMITS.id))) {
    throw invalid('needs a known origin or relay and a valid source record identifier or null.');
  }
  if (member.readAt != null && !isTime(member.readAt)) {
    throw new ModelInputError('invalid-time', `${record} has an invalid source read time.`);
  }
  validateMeasurements(member.measurements, invalid, record);
  return validateTime(member, where, record, linkIndex);
}

function validateMeasurements(measurements: unknown, invalid: (detail: string) => ModelInputError, record: string) {
  if (!Array.isArray(measurements) || measurements.length > MODEL_INPUT_LIMITS.measurements) {
    throw invalid(`may list at most ${MODEL_INPUT_LIMITS.measurements} measurements.`);
  }
  const names = new Set<string>();
  for (const measurement of measurements as unknown[]) {
    if (!isRecord(measurement) || !isText(measurement.name, MODEL_INPUT_LIMITS.measurementName) || names.has(measurement.name)) {
      throw invalid('has a measurement without a valid, unique name.');
    }
    names.add(measurement.name);
    if (typeof measurement.value !== 'number' || !Number.isFinite(measurement.value)) {
      throw invalid('has a measurement whose value is not a finite number.');
    }
    if (!isText(measurement.unit, MODEL_INPUT_LIMITS.unit)) {
      throw new ModelInputError('missing-unit', `${record} has a measurement without a unit.`);
    }
  }
}

function validateTime(member: PreparedRecord, where: string, record: string, linkIndex: number): Span {
  const invalid = (detail: string) => new ModelInputError('invalid-time', `${record} ${detail}`);
  const time = member.time as unknown;
  if (!isRecord(time)) throw invalid('has no time.');
  if (time.precision === 'day') {
    throw new DuplicateLinkError('unsupported-time',
      `${where} names day-level record "${member.id}"; its time within the day is unknown, so overlap cannot be checked.`,
      linkIndex, member.id);
  }
  let span: Span;
  if (time.precision === 'instant') {
    if (!isTime(time.at)) throw invalid('has an invalid instant.');
    span = { start: time.at, end: time.at };
  } else if (time.precision === 'interval') {
    if (!isTime(time.start) || !isTime(time.end) || time.end <= time.start || time.end - time.start > MAX_SPAN_MS) {
      throw invalid('must end after it starts and span at most 31 days.');
    }
    span = { start: time.start, end: time.end };
  } else {
    throw invalid('has an unsupported time precision.');
  }
  if (time.timeZone !== null && !validZone(time.timeZone)) throw invalid('has an unknown or invalid time zone.');
  return span;
}

function timeKey(time: RecordTime) {
  return time.precision === 'instant' ? JSON.stringify([time.precision, time.at, time.timeZone])
    : JSON.stringify([time.precision, time.start, time.end, time.timeZone]);
}

// Matches buildModelInput: an instant counts on an interval's endpoints; intervals must overlap by more than a touch.
function overlaps(a: Span, b: Span) {
  if (a.start === a.end) return a.start >= b.start && a.start <= b.end;
  if (b.start === b.end) return b.start >= a.start && b.start <= a.end;
  return a.start < b.end && b.start < a.end;
}

function validSourceName(name: unknown) { return name === null || isText(name, MODEL_INPUT_LIMITS.source); }

function validZone(zone: unknown) {
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > MODEL_INPUT_LIMITS.timeZone) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; }
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max && !hasUnsafeText(value);
}

// The same text rule as buildModelInput: no control characters other than tab and newline, and no unpaired surrogates.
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Code-unit order, not locale order, so the result never depends on the device's language.
function compareText(a: string, b: string) { return a < b ? -1 : a > b ? 1 : 0; }
