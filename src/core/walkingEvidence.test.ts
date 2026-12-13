import { describe, expect, it } from 'vitest';
import { buildModelInput } from './modelInput';
import {
  MAX_WALKING_SUMMARIES, prepareWalkingEvidence, WalkingEvidenceError,
  type WalkingDaySummary, type WalkingEvidenceErrorReason, type WalkingRequest,
} from './walkingEvidence';

// Synthetic week in Chicago, December 2026 (UTC-6, no clock change): Monday is 7 Dec, Sunday is 13 Dec.
const zone = 'America/Chicago';
const hour = 60 * 60 * 1000;
const chicago = (day: number, hours = 0, minutes = 0) => Date.UTC(2026, 11, day, hours + 6, minutes);
const phone = { origin: 'iPhone', relay: 'Apple Health' };
const watch = { origin: 'Apple Watch', relay: 'Apple Health' };
const feed = { origin: null, relay: 'Apple Health' };
const week: WalkingRequest = { firstDate: '2026-12-07', lastDate: '2026-12-13', timeZone: zone, feed };
const oneDay = (date: string): WalkingRequest => ({ ...week, firstDate: date, lastDate: date });

const MISSING_DISTANCE = 'Not reported by the source: distance.';
const MISSING_STEPS = 'Not reported by the source: steps.';
const PARTIAL = 'Read before this day ended, so the totals cover only part of the day.';
const OVERLAP = 'Another source also reported this day. Totals from different sources can include the same walking, '
  + 'so they are kept separate and not added.';

/** A phone summary for a December day, read at 06:00 the next morning. */
function summary(overrides: Partial<WalkingDaySummary> & Pick<WalkingDaySummary, 'id' | 'date'>): WalkingDaySummary {
  return {
    timeZone: zone,
    source: { ...phone, sourceRecordId: null },
    readAt: chicago(Number(overrides.date.slice(8)) + 1, 6),
    steps: { value: 8200, unit: 'steps' },
    distance: { value: 6.1, unit: 'km' },
    ...overrides,
  };
}

function reasonOf(action: () => unknown): WalkingEvidenceErrorReason | undefined {
  try { action(); } catch (error) {
    expect(error).toBeInstanceOf(WalkingEvidenceError);
    return (error as WalkingEvidenceError).reason;
  }
  return undefined;
}

describe('prepareWalkingEvidence', () => {
  it('turns one day summary into a day-level activity record with units, source and read time', () => {
    const monday = summary({ id: 'walk-mon', date: '2026-12-07', source: { ...phone, sourceRecordId: 'hk-1207' } });

    const result = prepareWalkingEvidence(oneDay('2026-12-07'), [monday]);

    expect(result).toEqual({
      records: [{
        id: 'walk-mon', domain: 'activity', label: 'Daily steps and distance', status: 'recorded',
        source: { origin: 'iPhone', relay: 'Apple Health', sourceRecordId: 'hk-1207' },
        time: { precision: 'day', date: '2026-12-07', start: chicago(7), end: chicago(8), timeZone: zone },
        readAt: chicago(8, 6),
        measurements: [{ name: 'steps', value: 8200, unit: 'steps' }, { name: 'distance', value: 6.1, unit: 'km' }],
        note: null,
      }],
      gaps: [], overlaps: [], notReported: [], partialDays: [],
    });

    const input = buildModelInput({ question: 'How much did I walk on Monday?', range: { start: chicago(7), end: chicago(8) } },
      result.records, result.gaps);
    expect(input.evidence[0]).toMatchObject({
      recordId: 'walk-mon', domain: 'activity', readAt: '2026-12-08T12:00:00.000Z',
      source: { origin: 'iPhone', relay: 'Apple Health', sourceRecordId: 'hk-1207' },
      time: { precision: 'day', date: '2026-12-07', start: '2026-12-07T06:00:00.000Z', end: '2026-12-08T06:00:00.000Z', timeZone: zone },
    });
  });

  it('copies distance in its reported unit without converting kilometres and metres', () => {
    // 0.07 km * 1000 is 70.00000000000001 in binary floating point, a figure no source reported.
    const short = summary({ id: 'short', date: '2026-12-07', distance: { value: 0.07, unit: 'km' } });
    const metres = summary({ id: 'metres', date: '2026-12-08', distance: { value: 5200, unit: 'm' } });

    const { records } = prepareWalkingEvidence(week, [short, metres]);

    expect(records.map(record => record.measurements[1])).toEqual([
      { name: 'distance', value: 0.07, unit: 'km' }, { name: 'distance', value: 5200, unit: 'm' },
    ]);
  });

  it('keeps a reported zero as a measurement of 0, separate from a metric the source did not report', () => {
    const still = summary({ id: 'zero', date: '2026-12-07', steps: { value: 0, unit: 'steps' }, distance: { value: 0, unit: 'm' } });
    const stepsOnly = summary({ id: 'steps-only', date: '2026-12-08', distance: undefined });
    const distanceOnly = summary({ id: 'distance-only', date: '2026-12-09', steps: null });
    const withoutField = summary({ id: 'no-field', date: '2026-12-10' });
    delete withoutField.distance;

    const { records, gaps } = prepareWalkingEvidence(week, [still, stepsOnly, distanceOnly, withoutField]);

    const byId = Object.fromEntries(records.map(record => [record.id, record]));
    expect(byId.zero.measurements).toEqual([{ name: 'steps', value: 0, unit: 'steps' }, { name: 'distance', value: 0, unit: 'm' }]);
    expect(byId.zero.note).toBeNull();
    expect(byId['steps-only'].measurements).toEqual([{ name: 'steps', value: 8200, unit: 'steps' }]);
    expect(byId['steps-only'].note).toBe(MISSING_DISTANCE);
    expect(byId['distance-only'].measurements).toEqual([{ name: 'distance', value: 6.1, unit: 'km' }]);
    expect(byId['distance-only'].note).toBe(MISSING_STEPS);
    expect(byId['no-field'].note).toBe(MISSING_DISTANCE);
    // A day with one reported metric is not missing.
    expect(gaps.map(gap => gap.id)).toEqual(['walking-gap:2026-12-11']);
  });

  it('reports days without a summary, or with an empty one, as gaps and never as zero', () => {
    const monday = summary({ id: 'mon', date: '2026-12-07' });
    const emptyTuesday = summary({ id: 'tue-empty', date: '2026-12-08', steps: null, distance: undefined });
    const friday = summary({ id: 'fri', date: '2026-12-11' });
    const sunday = summary({ id: 'sun', date: '2026-12-13' });

    const result = prepareWalkingEvidence(week, [sunday, emptyTuesday, friday, monday]);

    expect(result.records.map(record => record.id)).toEqual(['mon', 'fri', 'sun']);
    expect(result.notReported).toEqual(['tue-empty']);
    expect(result.gaps).toEqual([
      { id: 'walking-gap:2026-12-08', domain: 'activity', reason: 'not-recorded',
        detail: 'No source reported steps or distance from 2026-12-08 to 2026-12-10.', source: feed, start: chicago(8), end: chicago(11) },
      { id: 'walking-gap:2026-12-12', domain: 'activity', reason: 'not-recorded',
        detail: 'No source reported steps or distance on 2026-12-12.', source: feed, start: chicago(12), end: chicago(13) },
    ]);

    const input = buildModelInput({ question: 'How much did I walk this week?', range: { start: chicago(7), end: chicago(14) } },
      result.records, result.gaps);
    expect(input.gaps.map(gap => gap.gapId)).toEqual(['walking-gap:2026-12-08', 'walking-gap:2026-12-12']);
    expect(input.evidence.flatMap(item => item.measurements).every(measurement => measurement.value > 0)).toBe(true);
  });

  it('reports an empty read as one gap over the whole request', () => {
    const { records, gaps } = prepareWalkingEvidence(week, []);

    expect(records).toEqual([]);
    expect(gaps).toMatchObject([{ id: 'walking-gap:2026-12-07', start: chicago(7), end: chicago(14),
      detail: 'No source reported steps or distance from 2026-12-07 to 2026-12-13.' }]);
  });

  it('splits a run of missing days that would exceed the model input\'s 31-day gap limit', () => {
    // 15 October to 14 November 2026 is 31 local days, one of them 25 hours long (clock change on 1 November).
    const request: WalkingRequest = { ...week, firstDate: '2026-10-15', lastDate: '2026-11-14' };

    const { gaps } = prepareWalkingEvidence(request, []);

    expect(gaps).toMatchObject([
      { id: 'walking-gap:2026-10-15', start: Date.UTC(2026, 9, 15, 5), end: Date.UTC(2026, 10, 14, 6),
        detail: 'No source reported steps or distance from 2026-10-15 to 2026-11-13.' },
      { id: 'walking-gap:2026-11-14', start: Date.UTC(2026, 10, 14, 6), end: Date.UTC(2026, 10, 15, 6),
        detail: 'No source reported steps or distance on 2026-11-14.' },
    ]);
    const input = buildModelInput({ question: 'Steps?', range: { start: Date.UTC(2026, 10, 8, 6), end: Date.UTC(2026, 10, 15, 6) } }, [], gaps);
    expect(input.gaps.map(gap => gap.gapId)).toEqual(['walking-gap:2026-10-15', 'walking-gap:2026-11-14']);
  });

  it('keeps phone and watch totals for one day as separate records and never adds them', () => {
    const fromPhone = summary({ id: 'phone-sat', date: '2026-12-12',
      steps: { value: 6000, unit: 'steps' }, distance: { value: 4.2, unit: 'km' } });
    const fromWatch = summary({ id: 'watch-sat', date: '2026-12-12', source: { ...watch, sourceRecordId: 'w-1212' },
      steps: { value: 9000, unit: 'steps' }, distance: { value: 6400, unit: 'm' } });
    // The same device through another relay is another source too.
    const viaSyncApp = summary({ id: 'watch-sat-relay', date: '2026-12-12', source: { ...watch, relay: 'Sample sync app', sourceRecordId: null },
      steps: { value: 9000, unit: 'steps' }, distance: null });
    const sunday = summary({ id: 'phone-sun', date: '2026-12-13' });

    const result = prepareWalkingEvidence({ ...week, firstDate: '2026-12-12' }, [viaSyncApp, sunday, fromWatch, fromPhone]);

    expect(result.records.map(record => [record.id, record.source.origin, record.source.relay, record.measurements])).toEqual([
      ['watch-sat', 'Apple Watch', 'Apple Health', [{ name: 'steps', value: 9000, unit: 'steps' }, { name: 'distance', value: 6400, unit: 'm' }]],
      ['watch-sat-relay', 'Apple Watch', 'Sample sync app', [{ name: 'steps', value: 9000, unit: 'steps' }]],
      ['phone-sat', 'iPhone', 'Apple Health', [{ name: 'steps', value: 6000, unit: 'steps' }, { name: 'distance', value: 4.2, unit: 'km' }]],
      ['phone-sun', 'iPhone', 'Apple Health', [{ name: 'steps', value: 8200, unit: 'steps' }, { name: 'distance', value: 6.1, unit: 'km' }]],
    ]);
    expect(result.overlaps).toEqual([{ date: '2026-12-12', recordIds: ['phone-sat', 'watch-sat', 'watch-sat-relay'] }]);
    const notes = Object.fromEntries(result.records.map(record => [record.id, record.note]));
    expect(notes).toEqual({
      'phone-sat': OVERLAP, 'watch-sat': OVERLAP, 'watch-sat-relay': `${MISSING_DISTANCE} ${OVERLAP}`, 'phone-sun': null,
    });

    const input = buildModelInput({ question: 'How much did I walk on Saturday?', range: { start: chicago(12), end: chicago(13) } },
      result.records, result.gaps);
    expect(input.evidence.map(item => [item.recordId, item.measurements.find(measurement => measurement.name === 'steps')!.value]))
      .toEqual([['phone-sat', 6000], ['watch-sat', 9000], ['watch-sat-relay', 9000]]);
    // Neither sum of the step totals appears anywhere.
    expect(JSON.stringify(input)).not.toMatch(/15000|24000/);
  });

  it('covers whole local days across clock changes, 23 and 25 hours long, which the model input accepts', () => {
    // Chicago moves to UTC-5 at 02:00 on 8 March 2026 and back to UTC-6 at 02:00 on 1 November 2026.
    const spring = summary({ id: 'spring', date: '2026-03-08', readAt: Date.UTC(2026, 2, 9, 12) });
    const autumn = summary({ id: 'autumn', date: '2026-11-01', readAt: Date.UTC(2026, 10, 2, 12) });

    const springResult = prepareWalkingEvidence(oneDay('2026-03-08'), [spring]);
    const autumnResult = prepareWalkingEvidence(oneDay('2026-11-01'), [autumn]);

    expect(springResult.records[0].time).toEqual(
      { precision: 'day', date: '2026-03-08', start: Date.UTC(2026, 2, 8, 6), end: Date.UTC(2026, 2, 9, 5), timeZone: zone });
    expect(autumnResult.records[0].time).toEqual(
      { precision: 'day', date: '2026-11-01', start: Date.UTC(2026, 10, 1, 5), end: Date.UTC(2026, 10, 2, 6), timeZone: zone });
    for (const result of [springResult, autumnResult]) {
      const time = result.records[0].time;
      if (time.precision !== 'day') throw new Error('expected day precision');
      expect((time.end - time.start) / hour).toBe(time.date === '2026-03-08' ? 23 : 25);
      expect(buildModelInput({ question: 'Steps?', range: { start: time.start, end: time.end } }, result.records).evidence).toHaveLength(1);
    }
  });

  it('marks totals read before their day ended as covering only part of that day', () => {
    // A zero read five minutes after midnight is not a day without walking.
    const early = summary({ id: 'sun-early', date: '2026-12-13', readAt: chicago(13, 0, 5),
      steps: { value: 0, unit: 'steps' }, distance: { value: 0, unit: 'km' } });
    const atEnd = summary({ id: 'sat-at-end', date: '2026-12-12', readAt: chicago(13), distance: null });

    const result = prepareWalkingEvidence(week, [early, atEnd]);

    const byId = Object.fromEntries(result.records.map(record => [record.id, record]));
    expect(byId['sun-early'].measurements).toEqual([{ name: 'steps', value: 0, unit: 'steps' }, { name: 'distance', value: 0, unit: 'km' }]);
    expect(byId['sun-early'].note).toBe(PARTIAL);
    expect(byId['sat-at-end'].note).toBe(MISSING_DISTANCE);
    expect(result.partialDays).toEqual(['sun-early']);
  });

  it('stores negative zero as zero, so a later difference cannot display as "-0"', () => {
    const utc: WalkingRequest = { firstDate: '1970-01-01', lastDate: '1970-01-01', timeZone: 'UTC', feed };
    const negative = summary({ id: 'neg', date: '1970-01-01', timeZone: 'UTC', readAt: -0,
      steps: { value: -0, unit: 'steps' }, distance: { value: -0, unit: 'm' } });

    const [record] = prepareWalkingEvidence(utc, [negative]).records;

    expect(record.measurements.map(({ value }) => Object.is(value, 0))).toEqual([true, true]);
    expect(Object.is(record.readAt, 0)).toBe(true);
    expect(Object.is(record.measurements[0].value - 0, 0)).toBe(true);
  });

  it('returns the same result whatever order the summaries arrive in', () => {
    const summaries = [
      summary({ id: 'a', date: '2026-12-09' }),
      summary({ id: 'b', date: '2026-12-09', source: { ...watch, sourceRecordId: null } }),
      summary({ id: 'c', date: '2026-12-07', steps: null }),
      summary({ id: 'd', date: '2026-12-08', steps: null, distance: null }),
      summary({ id: 'e', date: '2026-12-13', readAt: chicago(13, 9) }),
    ];

    const result = prepareWalkingEvidence(week, summaries);

    expect(result.records.map(record => record.id)).toEqual(['c', 'b', 'a', 'e']);
    expect(prepareWalkingEvidence(week, [...summaries].reverse())).toEqual(result);
  });

  it('fails with typed errors on invalid requests instead of guessing', () => {
    const run = (request: unknown) => () => prepareWalkingEvidence(request as WalkingRequest, []);

    expect(reasonOf(run(null))).toBe('invalid-request');
    expect(reasonOf(run({ ...week, firstDate: '2026-02-30' }))).toBe('invalid-request');
    expect(reasonOf(run({ ...week, lastDate: '2026-12-6' }))).toBe('invalid-request');
    expect(reasonOf(run({ ...week, firstDate: '2026-12-08', lastDate: '2026-12-07' }))).toBe('invalid-request');
    expect(reasonOf(run({ ...week, firstDate: '2026-11-12', lastDate: '2026-12-13' }))).toBe('invalid-request');
    expect(reasonOf(run({ ...week, timeZone: 'Mars/Olympus' }))).toBe('invalid-request');
    expect(reasonOf(run({ ...week, feed: { origin: null, relay: null } }))).toBe('invalid-request');
    expect(reasonOf(run({ ...week, firstDate: '1969-12-31', lastDate: '1969-12-31', timeZone: 'UTC' }))).toBe('invalid-request');
    expect(reasonOf(() => prepareWalkingEvidence(week, null as unknown as WalkingDaySummary[]))).toBe('invalid-request');
    // A 31-day request is accepted.
    expect(reasonOf(run({ ...week, firstDate: '2026-11-13', lastDate: '2026-12-13' }))).toBeUndefined();
  });

  it('fails with typed errors on invalid summaries instead of guessing', () => {
    const one = (overrides: Record<string, unknown>) => () =>
      prepareWalkingEvidence(week, [summary({ id: 'w', date: '2026-12-09', ...overrides } as WalkingDaySummary)]);
    const cases: [WalkingEvidenceErrorReason, Record<string, unknown>][] = [
      ['invalid-summary', { id: '' }],
      ['invalid-summary', { id: 'x'.repeat(129) }],
      ['invalid-summary', { source: { origin: null, relay: null, sourceRecordId: null } }],
      ['invalid-summary', { source: { ...phone } }],
      ['invalid-summary', { distance: [6.1, 'km'] }],
      // Bad dates: impossible, malformed, outside the request, or in another zone than the request.
      ['invalid-time', { date: '2026-12-32' }],
      ['invalid-time', { date: '2026-12-9' }],
      ['invalid-time', { date: '12/09/2026' }],
      ['outside-request', { date: '2026-12-14' }],
      ['invalid-time', { timeZone: 'UTC' }],
      ['invalid-time', { readAt: undefined }],
      ['invalid-time', { readAt: chicago(10) + 0.5 }],
      ['invalid-time', { readAt: chicago(9) - 1 }],
      // Values: negative, not finite, not a number, or a fractional step count.
      ['invalid-value', { steps: { value: -1, unit: 'steps' } }],
      ['invalid-value', { distance: { value: -0.5, unit: 'km' } }],
      ['invalid-value', { steps: { value: Number.NaN, unit: 'steps' } }],
      ['invalid-value', { distance: { value: Number.POSITIVE_INFINITY, unit: 'm' } }],
      ['invalid-value', { distance: { value: null, unit: 'm' } }],
      ['invalid-value', { distance: { value: '5', unit: 'km' } }],
      ['invalid-value', { steps: { value: 8200.5, unit: 'steps' } }],
      // Units: absent, empty or not one this adapter carries.
      ['missing-unit', { steps: 8200 }],
      ['missing-unit', { steps: { value: 8200 } }],
      ['missing-unit', { distance: { value: 6.1, unit: '' } }],
      ['missing-unit', { distance: { value: 6.1, unit: null } }],
      ['unsupported-unit', { distance: { value: 3.8, unit: 'mi' } }],
      ['unsupported-unit', { steps: { value: 8200, unit: 'count' } }],
      ['unsupported-unit', { distance: { value: 6.1, unit: 'steps' } }],
    ];
    for (const [reason, overrides] of cases) {
      expect([reason, reasonOf(one(overrides))]).toEqual([reason, reason]);
    }
  });

  it('rejects a second summary of one day from one source, even an identical read', () => {
    const first = summary({ id: 'read-1', date: '2026-12-09' });
    const differing = summary({ id: 'read-2', date: '2026-12-09', steps: { value: 9100, unit: 'steps' } });
    const identical = summary({ id: 'read-3', date: '2026-12-09' });

    expect(reasonOf(() => prepareWalkingEvidence(week, [first, differing]))).toBe('duplicate-day');
    expect(reasonOf(() => prepareWalkingEvidence(week, [first, identical]))).toBe('duplicate-day');
    // An empty summary still claims its source's day.
    expect(reasonOf(() => prepareWalkingEvidence(week,
      [first, summary({ id: 'read-4', date: '2026-12-09', steps: null, distance: null })]))).toBe('duplicate-day');
    expect(() => prepareWalkingEvidence(week, [first, identical])).toThrow(/Summaries 1 and 2 both report 2026-12-09 from iPhone via Apple Health/);
  });

  it('rejects reused summary IDs, reused source record IDs and too many summaries', () => {
    const source = { ...phone, sourceRecordId: 'hk-1' };

    expect(reasonOf(() => prepareWalkingEvidence(week, [
      summary({ id: 'same', date: '2026-12-08' }), summary({ id: 'same', date: '2026-12-09' }),
    ]))).toBe('duplicate-id');
    expect(reasonOf(() => prepareWalkingEvidence(week, [
      summary({ id: 'a', date: '2026-12-08', source }), summary({ id: 'b', date: '2026-12-09', source }),
    ]))).toBe('duplicate-source-record');
    expect(reasonOf(() => prepareWalkingEvidence(week,
      Array.from({ length: MAX_WALKING_SUMMARIES + 1 }, (_, n) => summary({ id: `s${n}`, date: '2026-12-09' }))))).toBe('too-many-summaries');
  });
});
