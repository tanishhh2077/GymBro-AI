/**
 * Turns meal and nutrient entries, already read from a diary or health store, into evidence that
 * buildModelInput accepts: one PreparedRecord per entry plus AvailabilityGaps for entries that had
 * to be left out. It knows no connector: a later adapter maps a vendor's fields onto NutritionEntry.
 *
 * Time precision is kept as the source gave it. An entry with an exact time stays an instant, so
 * it can be compared with a run's start. An entry known only by its date stays a day record that
 * covers that local calendar day; no time of day is invented. The day's start and end are the
 * first instants whose local date is that date and the next date, so a day containing a clock
 * change lasts 23 or 25 hours, and a day whose midnight is skipped starts when the clock resumes.
 *
 * Amounts and units are copied as reported, with no conversion. A nutrient the request asks about
 * that an entry does not report is missing, never zero: it gets no measurement, it is listed in
 * `missing`, and the record's note says so in fixed wording, so the model reads the absence next
 * to the record. A reported 0 stays a measurement of 0.
 *
 * Duplicates: a source record is identified by its origin, relay and source record identifier.
 * Reads of one source record with identical label, time and nutrients count once, keeping the
 * smallest entry ID and the latest read time. Reads that differ have no rule here that says which
 * is right, so none of them becomes evidence; the conflict is listed and reported to the model as
 * one `unavailable` gap per distinct time the reads give: the read's local day, or one millisecond
 * at an exact time, since a gap must have a span. One gap over all the reads could span the weeks
 * between an entry and its moved copy, past buildModelInput's 31-day limit and over meals that
 * were recorded. Entries without a source record identifier are never merged:
 * two identical "Beer" entries can be two drinks. The same meal reached through two different
 * relays has two identities and is not detected here.
 *
 * Text is checked for type, emptiness and length; buildModelInput still rejects characters that
 * JSON would escape. Names and counts are limited so the generated note and gap IDs stay within
 * buildModelInput's limits.
 */
import { MAX_INPUT_RECORDS, MODEL_INPUT_LIMITS, type AvailabilityGap, type PreparedRecord, type RecordSource } from './modelInput';

const CONFLICT_PREFIX = 'nutrition-conflict:';
const MISSING_PREFIX = 'Not reported by the source: ';
const HOUR = 60 * 60 * 1000;
const MAX_TIME = 8.64e15;

/** With 8 names of at most 40 characters, the missing-nutrient note stays under MODEL_INPUT_LIMITS.note. */
export const NUTRITION_LIMITS = {
  entries: MAX_INPUT_RECORDS,
  requestNutrients: 8,
  entryNutrients: MODEL_INPUT_LIMITS.measurements,
  nutrientName: 40,
  entryId: MODEL_INPUT_LIMITS.id - CONFLICT_PREFIX.length,
} as const;

export type NutritionEvidenceErrorReason =
  | 'invalid-request' | 'invalid-entry' | 'invalid-time' | 'missing-unit' | 'duplicate-id' | 'too-many-entries';

export class NutritionEvidenceError extends Error {
  readonly reason: NutritionEvidenceErrorReason;
  constructor(reason: NutritionEvidenceErrorReason, message: string) {
    super(message);
    this.name = 'NutritionEvidenceError';
    this.reason = reason;
  }
}

/** `at` is integer epoch milliseconds. A date-only entry needs its zone to define the day. */
export type NutritionTime =
  | { precision: 'instant'; at: number; timeZone: string | null }
  | { precision: 'day'; date: string; timeZone: string };

/** A nutrient the source reported. Leave out a nutrient the source did not report; never send 0 for it. */
export interface NutrientAmount { name: string; amount: number; unit: string }

export interface NutritionEntry {
  id: string;
  label: string;
  source: RecordSource;
  time: NutritionTime;
  readAt?: number | null;
  nutrients: NutrientAmount[];
}

/** `nutrients` names the nutrients the question needs; an entry without one of them reports it missing. */
export interface NutritionRequest { nutrients: string[] }

export interface MissingNutrients { recordId: string; nutrients: string[] }
export interface NutritionConflict { source: RecordSource; entryIds: string[]; gapIds: string[] }

export interface NutritionEvidence {
  records: PreparedRecord[];
  gaps: AvailabilityGap[];
  missing: MissingNutrients[];
  conflicts: NutritionConflict[];
}

interface Checked { entry: NutritionEntry; time: PreparedRecord['time']; start: number; end: number; contents: string }

export function prepareNutritionEvidence(request: NutritionRequest, entries: readonly NutritionEntry[]): NutritionEvidence {
  const wanted = validateRequest(request);
  if (!Array.isArray(entries)) throw new NutritionEvidenceError('invalid-request', 'Entries must be a list.');
  if (entries.length > NUTRITION_LIMITS.entries) {
    throw new NutritionEvidenceError('too-many-entries', `At most ${NUTRITION_LIMITS.entries} nutrition entries are accepted.`);
  }

  const days = new Map<string, [number, number]>();
  const ids = new Set<string>();
  const groups = new Map<string, Checked[]>();
  const single: Checked[] = [];
  entries.forEach((entry, index) => {
    const checked = validateEntry(entry, index, days);
    if (ids.has(entry.id)) throw new NutritionEvidenceError('duplicate-id', `Entry ${index + 1} reuses another entry's ID.`);
    ids.add(entry.id);
    const { origin, relay, sourceRecordId } = entry.source;
    if (sourceRecordId === null) { single.push(checked); return; }
    const key = JSON.stringify([origin, relay, sourceRecordId]);
    groups.set(key, [...(groups.get(key) ?? []), checked]);
  });

  const kept: Array<{ checked: Checked; readAt: number | null }> = single.map(checked => ({ checked, readAt: checked.entry.readAt ?? null }));
  const conflicts: NutritionConflict[] = [];
  const gaps: AvailabilityGap[] = [];
  for (const reads of groups.values()) {
    reads.sort((a, b) => compareText(a.entry.id, b.entry.id));
    if (reads.every(read => read.contents === reads[0].contents)) {
      const readTimes = reads.map(read => read.entry.readAt).filter((time): time is number => time != null);
      kept.push({ checked: reads[0], readAt: readTimes.length > 0 ? Math.max(...readTimes) : null });
      continue;
    }
    const { origin, relay, sourceRecordId } = reads[0].entry.source;
    const detail = `${reads.length} reads of one source record disagree, so the entry is left out.`;
    const spans = new Set<string>();
    const gapIds: string[] = [];
    // Reads are in ID order, so each span's gap takes the smallest ID of the reads that give it.
    for (const { entry, start, end } of reads) {
      const gapEnd = end > start ? end : start + 1;
      const span = `${start} ${gapEnd}`;
      if (spans.has(span)) continue;
      spans.add(span);
      gapIds.push(CONFLICT_PREFIX + entry.id);
      gaps.push({ id: CONFLICT_PREFIX + entry.id, domain: 'nutrition', reason: 'unavailable', detail, source: { origin, relay }, start, end: gapEnd });
    }
    conflicts.push({ source: { origin, relay, sourceRecordId }, entryIds: reads.map(read => read.entry.id), gapIds });
  }

  const missing: MissingNutrients[] = [];
  const records = kept.sort((a, b) => compareText(a.checked.entry.id, b.checked.entry.id))
    .map(({ checked: { entry, time }, readAt }): PreparedRecord => {
      const reported = new Set(entry.nutrients.map(nutrient => nutrient.name));
      const absent = wanted.filter(name => !reported.has(name));
      if (absent.length > 0) missing.push({ recordId: entry.id, nutrients: absent });
      const { origin, relay, sourceRecordId } = entry.source;
      return {
        id: entry.id, domain: 'nutrition', label: entry.label, status: 'recorded',
        note: absent.length > 0 ? `${MISSING_PREFIX}${absent.join(', ')}.` : null,
        source: { origin, relay, sourceRecordId }, time, readAt,
        measurements: entry.nutrients.map(({ name, amount, unit }) => ({ name, value: amount, unit })),
      };
    });
  conflicts.sort((a, b) => compareText(a.entryIds[0], b.entryIds[0]));
  gaps.sort((a, b) => compareText(a.id, b.id));
  return { records, gaps, missing, conflicts };
}

function validateRequest(request: NutritionRequest): string[] {
  const names = isObject(request) ? request.nutrients : undefined;
  if (!Array.isArray(names) || names.length === 0 || names.length > NUTRITION_LIMITS.requestNutrients
      || !names.every(name => isText(name, NUTRITION_LIMITS.nutrientName)) || new Set(names).size !== names.length) {
    throw new NutritionEvidenceError('invalid-request',
      `The request must name 1 to ${NUTRITION_LIMITS.requestNutrients} distinct nutrients of at most ${NUTRITION_LIMITS.nutrientName} characters.`);
  }
  return names;
}

function validateEntry(entry: NutritionEntry, index: number, days: Map<string, [number, number]>): Checked {
  const where = `Entry ${index + 1}`;
  const invalid = (detail: string) => new NutritionEvidenceError('invalid-entry', `${where} ${detail}`);
  if (!isObject(entry)) throw invalid('is not an object.');
  if (!isText(entry.id, NUTRITION_LIMITS.entryId)) throw invalid(`needs an ID of 1 to ${NUTRITION_LIMITS.entryId} characters.`);
  if (!isText(entry.label, MODEL_INPUT_LIMITS.label)) throw invalid(`needs a label of at most ${MODEL_INPUT_LIMITS.label} characters.`);
  const source = entry.source;
  if (!isObject(source) || !isNullableText(source.origin, MODEL_INPUT_LIMITS.source) || !isNullableText(source.relay, MODEL_INPUT_LIMITS.source)
      || (source.origin === null && source.relay === null) || !isNullableText(source.sourceRecordId, MODEL_INPUT_LIMITS.id)) {
    throw invalid('needs a known origin or relay and a valid source record ID or null.');
  }
  if (entry.readAt != null && !isTime(entry.readAt)) {
    throw new NutritionEvidenceError('invalid-time', `${where} has an invalid read time.`);
  }
  const nutrients = entry.nutrients;
  if (!Array.isArray(nutrients) || nutrients.length > NUTRITION_LIMITS.entryNutrients) {
    throw invalid(`may list at most ${NUTRITION_LIMITS.entryNutrients} nutrients.`);
  }
  const names = new Set<string>();
  for (const nutrient of nutrients as unknown[]) {
    if (!isObject(nutrient) || !isText(nutrient.name, NUTRITION_LIMITS.nutrientName) || names.has(nutrient.name)) {
      throw invalid('has a nutrient without a valid, distinct name.');
    }
    names.add(nutrient.name);
    if (typeof nutrient.amount !== 'number' || !Number.isFinite(nutrient.amount) || nutrient.amount < 0) {
      throw invalid(`reports "${nutrient.name}" without a finite, non-negative amount; leave out a nutrient the source did not report.`);
    }
    if (!isText(nutrient.unit, MODEL_INPUT_LIMITS.unit)) {
      throw new NutritionEvidenceError('missing-unit', `${where} reports "${nutrient.name}" without a unit.`);
    }
  }
  const [time, start, end] = checkTime(entry.time, where, days);
  const contents = JSON.stringify([entry.label, timeKey(entry.time),
    [...nutrients].sort((a, b) => compareText(a.name, b.name)).map(({ name, amount, unit }) => [name, amount, unit])]);
  return { entry, time, start, end, contents };
}

function checkTime(time: NutritionTime, where: string, days: Map<string, [number, number]>): [PreparedRecord['time'], number, number] {
  const invalid = (detail: string) => new NutritionEvidenceError('invalid-time', `${where} ${detail}`);
  if (!isObject(time)) throw invalid('has no time.');
  if (time.precision === 'instant') {
    if (!isTime(time.at)) throw invalid('has an invalid time.');
    if (time.timeZone !== null && !isZone(time.timeZone)) throw invalid('has an unknown time zone.');
    return [{ precision: 'instant', at: time.at, timeZone: time.timeZone }, time.at, time.at];
  }
  if (time.precision !== 'day') throw invalid('must be an exact time or a date.');
  if (!isZone(time.timeZone)) throw invalid('needs a known time zone to place its date.');
  if (!isCalendarDate(time.date)) throw invalid('has a date that is not a real calendar date.');
  const key = `${time.timeZone} ${time.date}`;
  let span = days.get(key);
  if (!span) {
    const start = dayStart(time.date, time.timeZone);
    const end = dayStart(nextDate(time.date), time.timeZone);
    if (localDate(start, time.timeZone) !== time.date || end <= start) throw invalid('names a date that does not exist in its time zone.');
    span = [start, end];
    days.set(key, span);
  }
  const [start, end] = span;
  return [{ precision: 'day', date: time.date, start, end, timeZone: time.timeZone }, start, end];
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

function timeKey(time: NutritionTime) {
  return time.precision === 'instant' ? ['instant', time.at, time.timeZone] : ['day', time.date, time.timeZone];
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function isNullableText(value: unknown, max: number) { return value === null || isText(value, max); }

function isTime(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= MAX_TIME;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Code-unit order, not locale order, so the result never depends on the device's language.
function compareText(a: string, b: string) { return a < b ? -1 : a > b ? 1 : 0; }
