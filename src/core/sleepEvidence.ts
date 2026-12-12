/**
 * Turns wearable sleep samples (stage intervals such as "in bed", "awake" or "deep") into one
 * piece of sleep evidence that buildModelInput accepts: a PreparedRecord with the asleep time in
 * an explicit window, or an AvailabilityGap saying why that time is unknown. It knows no
 * connector: a later adapter maps HealthKit or Health Connect stages onto SLEEP_STAGES.
 *
 * Counting: asleep time is the union of the asleep-stage intervals that fall inside the window,
 * minus the union of awake intervals, so overlapping stages count once and in-bed time never
 * counts. Times are epoch milliseconds and durations are their differences, so a daylight-saving
 * change cannot add or remove an hour; the time zone only labels the window.
 *
 * Duplicates and conflicts: a source record (origin, relay and source record identifier) read
 * more than once with identical contents counts once. The same source record with different
 * contents, or stage data from more than one source in the window, has no rule that resolves it
 * here, so the result is `unavailable` with the records involved instead of a chosen number.
 * In-bed-only samples from another source (a phone's bedtime schedule) cannot change the asleep
 * total and are not treated as a conflict.
 *
 * Missing data: no samples in the window yields a `not-recorded` gap, and in-bed or awake samples
 * without asleep time yield a `partial` gap. Neither is reported as zero sleep.
 */
import { MODEL_INPUT_LIMITS, type AvailabilityGap, type PreparedRecord } from './modelInput';

export const SLEEP_STAGES = ['in-bed', 'awake', 'asleep', 'light', 'deep', 'rem'] as const;
export type SleepStage = typeof SLEEP_STAGES[number];
const ASLEEP_STAGES: ReadonlySet<SleepStage> = new Set(['asleep', 'light', 'deep', 'rem']);

export const MAX_SLEEP_SAMPLES = 2000;
const HOUR = 60 * 60 * 1000;
/** One night's window; 26 hours leaves room for a full day that contains a clock change. */
const MAX_WINDOW_MS = 26 * HOUR;
const MAX_TIME = 8.64e15;

export type SleepEvidenceErrorReason = 'invalid-request' | 'invalid-window' | 'invalid-sample' | 'too-many-samples';

export class SleepEvidenceError extends Error {
  readonly reason: SleepEvidenceErrorReason;
  constructor(reason: SleepEvidenceErrorReason, message: string) {
    super(message);
    this.name = 'SleepEvidenceError';
    this.reason = reason;
  }
}

export interface SleepSourceNames { origin: string | null; relay: string | null }

/** `start` and `end` are integer epoch milliseconds; `end` is exclusive. */
export interface SleepSample {
  stage: SleepStage;
  start: number;
  end: number;
  source: SleepSourceNames & { sourceRecordId: string };
}

export interface SleepRequest {
  /** The identifier given to the resulting record or gap. */
  id: string;
  /** The span whose asleep time is counted, in epoch milliseconds, and the athlete's IANA zone. */
  window: { start: number; end: number; timeZone: string };
  /** The store the samples were read from, named on any gap. */
  feed: SleepSourceNames;
  readAt?: number | null;
}

export interface SourceRecords { origin: string | null; relay: string | null; recordIds: string[] }

export type SleepEvidence =
  | { status: 'available'; record: PreparedRecord; asleepMs: number; contributingRecordIds: string[];
    /** True when a counted asleep record extends past the window and was cut at its edge. */
    clippedAtWindowEdge: boolean }
  | { status: 'unavailable'; reason: 'conflicting-record' | 'conflicting-sources'; gap: AvailabilityGap; conflicts: SourceRecords[] }
  | { status: 'missing'; reason: 'no-records' | 'no-asleep-time'; gap: AvailabilityGap };

type Span = { start: number; end: number };

export function normalizeSleep(request: SleepRequest, samples: readonly SleepSample[]): SleepEvidence {
  const window = validateRequest(request);
  if (!Array.isArray(samples)) throw new SleepEvidenceError('invalid-request', 'Sleep samples must be a list.');
  if (samples.length > MAX_SLEEP_SAMPLES) {
    throw new SleepEvidenceError('too-many-samples', `At most ${MAX_SLEEP_SAMPLES} sleep samples can be read at once.`);
  }
  samples.forEach(validateSample);

  const gap = (reason: AvailabilityGap['reason'], detail: string): AvailabilityGap => ({
    id: request.id, domain: 'sleep', reason, detail,
    source: { origin: request.feed.origin, relay: request.feed.relay }, start: window.start, end: window.end,
  });

  const unique = new Map<string, SleepSample>();
  const conflicting: SleepSample[] = [];
  for (const sample of samples) {
    const key = recordKey(sample);
    const first = unique.get(key);
    if (!first) unique.set(key, sample);
    else if (!sameSample(first, sample) && (overlaps(first, window) || overlaps(sample, window))) conflicting.push(first);
  }
  if (conflicting.length > 0) {
    return { status: 'unavailable', reason: 'conflicting-record', conflicts: groupBySource(conflicting),
      gap: gap('unavailable', 'A sleep record was read more than once with different contents.') };
  }

  const inWindow = [...unique.values()].filter(sample => overlaps(sample, window));
  if (inWindow.length === 0) {
    return { status: 'missing', reason: 'no-records', gap: gap('not-recorded', 'No sleep records were read for this window.') };
  }
  const staged = inWindow.filter(sample => sample.stage !== 'in-bed');
  const sources = groupBySource(staged);
  if (sources.length > 1) {
    return { status: 'unavailable', reason: 'conflicting-sources', conflicts: sources,
      gap: gap('unavailable', 'More than one source recorded sleep stages in this window, and no rule chooses between them.') };
  }

  const asleepSamples = staged.filter(sample => ASLEEP_STAGES.has(sample.stage));
  const awakeSamples = staged.filter(sample => sample.stage === 'awake');
  const asleep = union(asleepSamples.map(sample => clip(sample, window)));
  const counted = subtract(asleep, union(awakeSamples.map(sample => clip(sample, window))));
  const asleepMs = total(counted);
  if (asleepMs === 0) {
    return { status: 'missing', reason: 'no-asleep-time',
      gap: gap('partial', 'Time in bed or awake was recorded without any asleep time.') };
  }

  const countedSleep = asleepSamples.filter(sample => overlapLength(clip(sample, window), counted) > 0);
  const removedAwake = awakeSamples.filter(sample => overlapLength(clip(sample, window), asleep) > 0);
  const contributingRecordIds = [...new Set([...countedSleep, ...removedAwake].map(sample => sample.source.sourceRecordId))]
    .sort(compareText);
  const { origin, relay } = staged[0].source;
  const clippedAtWindowEdge = countedSleep.some(sample => sample.start < window.start || sample.end > window.end);
  // A record cut at the edge also counts in the neighbouring window, and buildModelInput rejects
  // two records naming one source record, so only a record wholly inside the window is named.
  const sourceRecordId = contributingRecordIds.length === 1 && !clippedAtWindowEdge ? contributingRecordIds[0] : null;
  return {
    status: 'available',
    record: {
      id: request.id, domain: 'sleep', label: 'Asleep', status: 'recorded',
      source: { origin, relay, sourceRecordId },
      time: { precision: 'interval', start: window.start, end: window.end, timeZone: window.timeZone },
      readAt: request.readAt ?? null,
      measurements: [{ name: 'asleep', value: asleepMs / 60_000, unit: 'min' }],
      note: null,
    },
    asleepMs,
    contributingRecordIds,
    clippedAtWindowEdge,
  };
}

function validateRequest(request: SleepRequest) {
  if (!isRecord(request) || !isText(request.id, MODEL_INPUT_LIMITS.id)) {
    throw new SleepEvidenceError('invalid-request', `The sleep request needs an identifier of 1 to ${MODEL_INPUT_LIMITS.id} characters.`);
  }
  if (!isRecord(request.feed) || !validSourceNames(request.feed)) {
    throw new SleepEvidenceError('invalid-request', 'The sleep request needs a known feed origin or relay.');
  }
  if (request.readAt != null && !isTime(request.readAt)) {
    throw new SleepEvidenceError('invalid-request', 'The sleep read time must be whole epoch milliseconds.');
  }
  const window = request.window;
  if (!isRecord(window) || !isTime(window.start) || !isTime(window.end) || window.end <= window.start
      || window.end - window.start > MAX_WINDOW_MS) {
    throw new SleepEvidenceError('invalid-window', 'The sleep window must end after it starts and span at most 26 hours.');
  }
  if (!isZone(window.timeZone)) throw new SleepEvidenceError('invalid-window', 'The sleep window needs a known IANA time zone.');
  return { start: window.start, end: window.end, timeZone: window.timeZone };
}

function validateSample(sample: SleepSample, index: number) {
  const invalid = (detail: string) => new SleepEvidenceError('invalid-sample', `Sleep sample ${index + 1} ${detail}`);
  if (!isRecord(sample)) throw invalid('is not an object.');
  if (!SLEEP_STAGES.includes(sample.stage)) throw invalid('has an unsupported stage.');
  if (!isTime(sample.start) || !isTime(sample.end) || sample.end <= sample.start) {
    throw invalid('must start and end at whole epoch milliseconds, ending after it starts.');
  }
  const source = sample.source;
  if (!isRecord(source) || !validSourceNames(source) || !isText(source.sourceRecordId, MODEL_INPUT_LIMITS.id)) {
    throw invalid('needs a known origin or relay and a source record identifier.');
  }
}

function recordKey(sample: SleepSample) {
  return JSON.stringify([sample.source.origin, sample.source.relay, sample.source.sourceRecordId]);
}

function sameSample(a: SleepSample, b: SleepSample) {
  return a.stage === b.stage && a.start === b.start && a.end === b.end;
}

function groupBySource(samples: SleepSample[]): SourceRecords[] {
  const groups = new Map<string, SourceRecords>();
  for (const { source } of samples) {
    const key = JSON.stringify([source.origin, source.relay]);
    const group = groups.get(key) ?? { origin: source.origin, relay: source.relay, recordIds: [] };
    if (!group.recordIds.includes(source.sourceRecordId)) group.recordIds.push(source.sourceRecordId);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(group => ({ ...group, recordIds: group.recordIds.sort(compareText) }))
    .sort((a, b) => compareText(a.origin ?? '', b.origin ?? '') || compareText(a.relay ?? '', b.relay ?? ''));
}

function overlaps(span: Span, window: Span) { return span.start < window.end && span.end > window.start; }

function clip(span: Span, window: Span): Span {
  return { start: Math.max(span.start, window.start), end: Math.min(span.end, window.end) };
}

/** Sorted, non-overlapping spans covering every moment at least one input span covers. */
function union(spans: Span[]): Span[] {
  const merged: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  return merged;
}

/** Removes `removed` from `kept`; both must be results of union(). */
function subtract(kept: Span[], removed: Span[]): Span[] {
  const result: Span[] = [];
  for (const span of kept) {
    let start = span.start;
    for (const cut of removed) {
      if (cut.end <= start || cut.start >= span.end) continue;
      if (cut.start > start) result.push({ start, end: cut.start });
      start = Math.max(start, cut.end);
    }
    if (start < span.end) result.push({ start, end: span.end });
  }
  return result;
}

function overlapLength(span: Span, spans: Span[]) {
  return spans.reduce((sum, other) => sum + Math.max(0, Math.min(span.end, other.end) - Math.max(span.start, other.start)), 0);
}

function total(spans: Span[]) { return spans.reduce((sum, span) => sum + span.end - span.start, 0); }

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

function isZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > MODEL_INPUT_LIMITS.timeZone) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; }
}

function isTime(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= MAX_TIME;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Code-unit order, not locale order, so the result never depends on the device's language.
function compareText(a: string, b: string) { return a < b ? -1 : a > b ? 1 : 0; }
