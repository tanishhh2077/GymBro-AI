/**
 * Shapes already-prepared training, nutrition, sleep and other health records into a
 * provider-neutral input that a later model can reason over. "Prepared" means an earlier
 * stage has already read each source, removed duplicates and resolved conflicts; this module
 * does not know about any connector, model, prompt or storage.
 *
 * The work here is evidence shaping only: validate, keep the records that overlap the
 * requested time range, order them, cap their number and label each one with a reference
 * (E1, E2, ... for evidence, G1, G2, ... for availability gaps) that a later answer can cite.
 * It makes no judgement about what the evidence means and gives no advice.
 *
 * The question and the evidence stay in separate fields. Source text (labels, notes, gap
 * details) is carried as data and never joined to the question.
 *
 * Range rule: an instant counts when it falls on or between the range endpoints. An interval
 * or a whole day counts when it overlaps the range by more than a touching endpoint, and keeps
 * its full times with `partlyOutsideRange` set when it extends past either end.
 *
 * Size: every text field, measurement list and count has a fixed maximum (MODEL_INPUT_LIMITS),
 * and text may not contain control characters other than tab and newline or unpaired
 * surrogates, which JSON would escape into six characters. The serialized result therefore
 * never exceeds MAX_MODEL_INPUT_JSON_LENGTH UTF-16 code units, whatever the input.
 *
 * Truncation: when more records overlap the range than `maxEvidence` allows, records are taken
 * one domain at a time in DOMAIN_ORDER, newest first within each domain. A designated
 * question subject uses its domain's first slot, even when the cap leaves other domains out. `selection` reports how many records
 * overlapped the range, how many fell outside it, and per domain how many the cap left out and
 * the time span they covered, so a reader can see that evidence is missing rather than absent.
 */

export const MODEL_INPUT_FORMAT = 'gymbro.model-input';

export const DOMAIN_ORDER = ['exercise', 'nutrition', 'sleep', 'activity', 'heart', 'body', 'wellbeing'] as const;
export type EvidenceDomain = typeof DOMAIN_ORDER[number];

export const GAP_REASONS = ['not-recorded', 'permission-denied', 'not-connected', 'partial', 'stale', 'unavailable'] as const;
export type GapReason = typeof GAP_REASONS[number];

export const MODEL_INPUT_LIMITS = {
  question: 2000, label: 120, note: 500, gapDetail: 300, source: 80, id: 128,
  measurementName: 64, unit: 32, timeZone: 40, measurements: 12, gaps: 50,
} as const;
export const MAX_INPUT_RECORDS = 2000;
/** The default and largest number of evidence items in one model input. */
export const DEFAULT_MAX_EVIDENCE = 120;
/** Upper bound on `JSON.stringify(buildModelInput(...)).length`, verified by the worst-case test. */
export const MAX_MODEL_INPUT_JSON_LENGTH = 800_000;
const MAX_RANGE_MS = 31 * 24 * 60 * 60 * 1000;
const MAX_TIME = 8.64e15;
const HOUR = 60 * 60 * 1000;

export type ModelInputErrorReason =
  | 'invalid-request' | 'invalid-record' | 'invalid-gap' | 'missing-unit' | 'invalid-time'
  | 'invalid-id' | 'duplicate-id' | 'duplicate-source-record' | 'too-many-records';

export class ModelInputError extends Error {
  readonly reason: ModelInputErrorReason;
  constructor(reason: ModelInputErrorReason, message: string) {
    super(message);
    this.name = 'ModelInputError';
    this.reason = reason;
  }
}

/** Times are integer epoch milliseconds. `timeZone` is the event's IANA zone, or null when unknown. */
export type RecordTime =
  | { precision: 'instant'; at: number; timeZone: string | null }
  | { precision: 'interval'; start: number; end: number; timeZone: string | null }
  /** A record known only to its local calendar day, such as a diary entry; `end` is exclusive. */
  | { precision: 'day'; date: string; start: number; end: number; timeZone: string };

export interface Measurement { name: string; value: number; unit: string }

/** `origin` is the device or app that produced the record, `relay` the store it was read through. */
export interface RecordSource { origin: string | null; relay: string | null; sourceRecordId: string | null }

export interface PreparedRecord {
  id: string;
  domain: EvidenceDomain;
  label: string;
  status: 'recorded' | 'planned';
  source: RecordSource;
  time: RecordTime;
  readAt?: number | null;
  measurements: Measurement[];
  note: string | null;
}

export interface AvailabilityGap {
  id: string;
  domain: EvidenceDomain;
  reason: GapReason;
  detail: string | null;
  source: { origin: string | null; relay: string | null };
  start: number;
  end: number;
}

export interface ModelInputRequest {
  question: string;
  range: { start: number; end: number };
  targetRecordId?: string;
}
export interface ModelInputOptions { maxEvidence?: number }

export type EvidenceTime =
  | { precision: 'instant'; at: string; timeZone: string | null }
  | { precision: 'interval'; start: string; end: string; timeZone: string | null }
  | { precision: 'day'; date: string; start: string; end: string; timeZone: string };

export interface EvidenceItem {
  ref: string;
  recordId: string;
  domain: EvidenceDomain;
  label: string;
  status: 'recorded' | 'planned';
  source: RecordSource;
  time: EvidenceTime;
  readAt: string | null;
  partlyOutsideRange: boolean;
  measurements: Measurement[];
  note: string | null;
}

export interface GapItem {
  ref: string;
  gapId: string;
  domain: EvidenceDomain;
  reason: GapReason;
  detail: string | null;
  source: { origin: string | null; relay: string | null };
  start: string;
  end: string;
}

export interface OmittedEvidence { domain: EvidenceDomain; count: number; start: string; end: string }

export interface ModelInput {
  format: typeof MODEL_INPUT_FORMAT;
  version: 1;
  question: { text: string; targetRef?: string };
  range: { start: string; end: string };
  evidence: EvidenceItem[];
  gaps: GapItem[];
  selection: {
    maxEvidence: number; inRange: number; included: number; outsideRange: number;
    truncated: boolean; omitted: OmittedEvidence[];
  };
}

interface Candidate { record: PreparedRecord; start: number; end: number; domainIndex: number }

export function buildModelInput(
  request: ModelInputRequest, records: readonly PreparedRecord[],
  gaps: readonly AvailabilityGap[] = [], options: ModelInputOptions = {},
): ModelInput {
  const range = validateRequest(request);
  const maxEvidence = options.maxEvidence ?? DEFAULT_MAX_EVIDENCE;
  if (!Number.isSafeInteger(maxEvidence) || maxEvidence < 1 || maxEvidence > DEFAULT_MAX_EVIDENCE) {
    throw new ModelInputError('invalid-request', `The evidence limit must be a whole number from 1 to ${DEFAULT_MAX_EVIDENCE}.`);
  }
  if (!Array.isArray(records) || !Array.isArray(gaps)) {
    throw new ModelInputError('invalid-request', 'Records and gaps must each be a list.');
  }
  if (records.length > MAX_INPUT_RECORDS || gaps.length > MODEL_INPUT_LIMITS.gaps) {
    throw new ModelInputError('too-many-records',
      `A model input accepts at most ${MAX_INPUT_RECORDS} records and ${MODEL_INPUT_LIMITS.gaps} gaps.`);
  }

  const ids = new Set<string>();
  const sourceKeys = new Set<string>();
  const candidates: Candidate[] = [];
  let outsideRange = 0;
  records.forEach((record, index) => {
    const candidate = validateRecord(record, index);
    claimId(ids, record.id, `Record ${index + 1}`);
    if (record.source.sourceRecordId !== null) {
      const key = JSON.stringify([record.source.origin, record.source.relay, record.source.sourceRecordId]);
      if (sourceKeys.has(key)) {
        throw new ModelInputError('duplicate-source-record',
          `Record ${index + 1} repeats a source record identifier from the same origin and relay.`);
      }
      sourceKeys.add(key);
    }
    if (overlaps(candidate.start, candidate.end, range)) candidates.push(candidate);
    else outsideRange++;
  });
  const gapItems = gaps.map((gap, index) => validateGap(gap, index, ids))
    .filter(gap => overlaps(gap.start, gap.end, range))
    .sort((a, b) => compareSpans(a, b) || DOMAIN_ORDER.indexOf(a.domain) - DOMAIN_ORDER.indexOf(b.domain) || compareText(a.id, b.id))
    .map((gap, index): GapItem => ({
      ref: `G${index + 1}`, gapId: gap.id, domain: gap.domain, reason: gap.reason, detail: gap.detail,
      source: { origin: gap.source.origin, relay: gap.source.relay }, start: iso(gap.start), end: iso(gap.end),
    }));

  const target = request.targetRecordId === undefined ? undefined
    : candidates.find(item => item.record.id === request.targetRecordId);
  if (request.targetRecordId !== undefined && !target) {
    throw new ModelInputError('invalid-request', 'The question subject must match a record in the request range.');
  }
  const { included, omitted } = selectEvidence(candidates, maxEvidence, target);
  const evidence = included
    .sort((a, b) => compareSpans(a, b) || a.domainIndex - b.domainIndex || compareText(a.record.id, b.record.id))
    .map((candidate, index) => toEvidence(candidate, index, range));

  return {
    format: MODEL_INPUT_FORMAT,
    version: 1,
    question: {
      text: request.question,
      ...(target && { targetRef: evidence.find(item => item.recordId === target.record.id)!.ref }),
    },
    range: { start: iso(range.start), end: iso(range.end) },
    evidence,
    gaps: gapItems,
    selection: {
      maxEvidence, inRange: candidates.length, included: evidence.length, outsideRange,
      truncated: omitted.length > 0, omitted,
    },
  };
}

function selectEvidence(candidates: Candidate[], maxEvidence: number, target: Candidate | undefined) {
  const byDomain = DOMAIN_ORDER.map(() => [] as Candidate[]);
  for (const candidate of candidates) {
    if (candidate !== target) byDomain[candidate.domainIndex].push(candidate);
  }
  for (const list of byDomain) {
    list.sort((a, b) => b.end - a.end || b.start - a.start || compareText(a.record.id, b.record.id));
  }
  const included: Candidate[] = target ? [target] : [];
  const taken = byDomain.map(() => 0);
  // Start after the target's domain so another domain gets the next slot.
  const firstDomain = target ? target.domainIndex + 1 : 0;
  while (included.length < maxEvidence && included.length < candidates.length) {
    for (let offset = 0; offset < byDomain.length && included.length < maxEvidence; offset++) {
      const domain = (firstDomain + offset) % byDomain.length;
      if (taken[domain] < byDomain[domain].length) included.push(byDomain[domain][taken[domain]++]);
    }
  }
  const omitted: OmittedEvidence[] = [];
  byDomain.forEach((list, domain) => {
    const rest = list.slice(taken[domain]);
    if (rest.length === 0) return;
    omitted.push({ domain: DOMAIN_ORDER[domain], count: rest.length,
      start: iso(Math.min(...rest.map(item => item.start))), end: iso(Math.max(...rest.map(item => item.end))) });
  });
  return { included, omitted };
}

function toEvidence({ record, start, end }: Candidate, index: number, range: { start: number; end: number }): EvidenceItem {
  const time = record.time;
  return {
    ref: `E${index + 1}`,
    recordId: record.id,
    domain: record.domain,
    label: record.label,
    status: record.status,
    source: { origin: record.source.origin, relay: record.source.relay, sourceRecordId: record.source.sourceRecordId },
    time: time.precision === 'instant' ? { precision: 'instant', at: iso(time.at), timeZone: time.timeZone }
      : time.precision === 'interval' ? { precision: 'interval', start: iso(time.start), end: iso(time.end), timeZone: time.timeZone }
        : { precision: 'day', date: time.date, start: iso(time.start), end: iso(time.end), timeZone: time.timeZone },
    readAt: record.readAt == null ? null : iso(record.readAt),
    partlyOutsideRange: start < range.start || end > range.end,
    measurements: record.measurements.map(({ name, value, unit }) => ({ name, value, unit })),
    note: record.note,
  };
}

function validateRequest(request: ModelInputRequest) {
  if (!isRecord(request) || !isText(request.question, MODEL_INPUT_LIMITS.question)) {
    throw new ModelInputError('invalid-request',
      `The question must be non-empty text of at most ${MODEL_INPUT_LIMITS.question} characters.`);
  }
  const range = request.range;
  if (!isRecord(range) || !isTime(range.start) || !isTime(range.end) || range.end <= range.start
      || range.end - range.start > MAX_RANGE_MS) {
    throw new ModelInputError('invalid-request', 'The request range must end after it starts and span at most 31 days.');
  }
  return { start: range.start as number, end: range.end as number };
}

function validateRecord(record: PreparedRecord, index: number): Candidate {
  const where = `Record ${index + 1}`;
  if (!isRecord(record)) throw new ModelInputError('invalid-record', `${where} is not an object.`);
  requireId(record.id, where);
  const domainIndex = DOMAIN_ORDER.indexOf(record.domain);
  if (domainIndex < 0) throw new ModelInputError('invalid-record', `${where} has an unsupported domain.`);
  if (!isText(record.label, MODEL_INPUT_LIMITS.label)) {
    throw new ModelInputError('invalid-record', `${where} needs a label of at most ${MODEL_INPUT_LIMITS.label} characters.`);
  }
  if (record.status !== 'recorded' && record.status !== 'planned') {
    throw new ModelInputError('invalid-record', `${where} must be recorded or planned.`);
  }
  if (record.note !== null && !isText(record.note, MODEL_INPUT_LIMITS.note)) {
    throw new ModelInputError('invalid-record', `${where} has a note that is empty, malformed or longer than ${MODEL_INPUT_LIMITS.note} characters.`);
  }
  const source = record.source;
  if (!isRecord(source) || !validSourceNames(source)
      || (source.sourceRecordId !== null && !isText(source.sourceRecordId, MODEL_INPUT_LIMITS.id))) {
    throw new ModelInputError('invalid-record', `${where} needs a known origin or relay and a valid source record identifier or null.`);
  }
  if (record.readAt != null && !isTime(record.readAt)) {
    throw new ModelInputError('invalid-time', `${where} has an invalid source read time.`);
  }
  validateMeasurements(record.measurements, where);
  const [start, end] = validateTime(record.time, where);
  return { record, start, end, domainIndex };
}

function validateMeasurements(measurements: unknown, where: string) {
  if (!Array.isArray(measurements) || measurements.length > MODEL_INPUT_LIMITS.measurements) {
    throw new ModelInputError('invalid-record', `${where} may list at most ${MODEL_INPUT_LIMITS.measurements} measurements.`);
  }
  const names = new Set<string>();
  for (const measurement of measurements as unknown[]) {
    if (!isRecord(measurement) || !isText(measurement.name, MODEL_INPUT_LIMITS.measurementName)) {
      throw new ModelInputError('invalid-record', `${where} has a measurement without a valid name.`);
    }
    if (names.has(measurement.name)) {
      throw new ModelInputError('invalid-record', `${where} lists the measurement "${measurement.name}" more than once.`);
    }
    names.add(measurement.name);
    if (typeof measurement.value !== 'number' || !Number.isFinite(measurement.value)) {
      throw new ModelInputError('invalid-record', `${where} has a measurement whose value is not a finite number.`);
    }
    if (!isText(measurement.unit, MODEL_INPUT_LIMITS.unit)) {
      throw new ModelInputError('missing-unit', `${where} has a measurement without a unit.`);
    }
  }
}

function validateTime(time: RecordTime, where: string): [number, number] {
  const invalid = (detail: string) => new ModelInputError('invalid-time', `${where} ${detail}`);
  if (!isRecord(time)) throw invalid('has no time.');
  if (time.precision === 'instant') {
    if (!isTime(time.at)) throw invalid('has an invalid instant.');
    requireZone(time.timeZone, true, invalid);
    return [time.at, time.at];
  }
  if (time.precision !== 'interval' && time.precision !== 'day') throw invalid('has an unsupported time precision.');
  if (!isTime(time.start) || !isTime(time.end) || time.end <= time.start || time.end - time.start > MAX_RANGE_MS) {
    throw invalid('must end after it starts and span at most 31 days.');
  }
  if (time.precision === 'interval') {
    requireZone(time.timeZone, true, invalid);
    return [time.start, time.end];
  }
  requireZone(time.timeZone, false, invalid);
  // A day record must cover exactly its own local calendar day (22-26 hours allows daylight-saving changes).
  if (!isCalendarDate(time.date) || time.end - time.start < 22 * HOUR || time.end - time.start > 26 * HOUR
      || localDate(time.start, time.timeZone) !== time.date || localDate(time.end - 1, time.timeZone) !== time.date
      || localDate(time.start - 1, time.timeZone) === time.date || localDate(time.end, time.timeZone) === time.date) {
    throw invalid('must cover its stated local calendar day.');
  }
  return [time.start, time.end];
}

function validateGap(gap: AvailabilityGap, index: number, ids: Set<string>): AvailabilityGap {
  const where = `Gap ${index + 1}`;
  if (!isRecord(gap)) throw new ModelInputError('invalid-gap', `${where} is not an object.`);
  requireId(gap.id, where);
  claimId(ids, gap.id, where);
  if (!DOMAIN_ORDER.includes(gap.domain) || !GAP_REASONS.includes(gap.reason)) {
    throw new ModelInputError('invalid-gap', `${where} has an unsupported domain or reason.`);
  }
  if (gap.detail !== null && !isText(gap.detail, MODEL_INPUT_LIMITS.gapDetail)) {
    throw new ModelInputError('invalid-gap', `${where} has a detail that is empty, malformed or too long.`);
  }
  if (!isRecord(gap.source) || !validSourceNames(gap.source)) {
    throw new ModelInputError('invalid-gap', `${where} needs a known origin or relay.`);
  }
  if (!isTime(gap.start) || !isTime(gap.end) || gap.end <= gap.start || gap.end - gap.start > MAX_RANGE_MS) {
    throw new ModelInputError('invalid-time', `${where} must end after it starts and span at most 31 days.`);
  }
  return gap;
}

function requireId(id: unknown, where: string) {
  if (!isText(id, MODEL_INPUT_LIMITS.id)) {
    throw new ModelInputError('invalid-id', `${where} needs an identifier of 1 to ${MODEL_INPUT_LIMITS.id} characters.`);
  }
}

function claimId(ids: Set<string>, id: string, where: string) {
  if (ids.has(id)) throw new ModelInputError('duplicate-id', `${where} reuses the identifier of another record or gap.`);
  ids.add(id);
}

function validSourceNames(source: Record<string, unknown>) {
  const { origin, relay } = source;
  return (origin === null || isText(origin, MODEL_INPUT_LIMITS.source))
    && (relay === null || isText(relay, MODEL_INPUT_LIMITS.source))
    && (origin !== null || relay !== null);
}

const validZones = new Set<string>();
function requireZone(zone: unknown, nullable: boolean, invalid: (detail: string) => ModelInputError) {
  if (zone === null && nullable) return;
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > MODEL_INPUT_LIMITS.timeZone) {
    throw invalid('needs a valid time zone.');
  }
  if (validZones.has(zone)) return;
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); } catch { throw invalid('has an unknown time zone.'); }
  validZones.add(zone);
}

function localDate(time: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(time);
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max && !hasUnsafeText(value);
}

// Control characters other than tab and newline, and unpaired surrogates, would make JSON
// escape one character into six and break the documented size bound.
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

function overlaps(start: number, end: number, range: { start: number; end: number }) {
  return start === end ? start >= range.start && start <= range.end : start < range.end && end > range.start;
}

function compareSpans(a: { start: number; end: number }, b: { start: number; end: number }) {
  return a.start - b.start || a.end - b.end;
}

// Code-unit order, not locale order, so the result never depends on the device's language.
function compareText(a: string, b: string) { return a < b ? -1 : a > b ? 1 : 0; }

function iso(time: number) { return new Date(time).toISOString(); }
