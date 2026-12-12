import { describe, expect, it } from 'vitest';
import { buildModelInput, ModelInputError, type PreparedRecord } from './modelInput';
import { DuplicateLinkError, mergeConfirmedDuplicates, type ConfirmedDuplicateLink } from './coachActivityDedup';

const MIN = 60 * 1000;
const start = Date.UTC(2026, 11, 13, 14, 0);

function run(overrides: Partial<PreparedRecord> & Pick<PreparedRecord, 'id'>): PreparedRecord {
  return {
    domain: 'exercise',
    label: 'Run',
    status: 'recorded',
    source: { origin: null, relay: 'Vega', sourceRecordId: overrides.id },
    time: { precision: 'interval', start, end: start + 30 * MIN, timeZone: null },
    readAt: null,
    measurements: [],
    note: null,
    ...overrides,
  };
}

// Synthetic: the same run read from Apple Health (recorded by an Apple Watch) and imported into Vega from a Garmin file.
const apple = run({
  id: 'apple-health:workout-1',
  label: 'Outdoor run',
  source: { origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: 'HK-1' },
  time: { precision: 'interval', start: start - 10 * 1000, end: start + 30 * MIN + 5 * 1000, timeZone: 'America/Chicago' },
  readAt: start + 60 * MIN,
  measurements: [
    { name: 'Distance', value: 5200, unit: 'm' },
    { name: 'Active energy', value: 410, unit: 'kcal' },
  ],
});
const vega = run({
  id: 'vega-activity:23',
  source: { origin: 'Garmin', relay: 'Vega', sourceRecordId: '23' },
  time: { precision: 'interval', start, end: start + 30 * MIN, timeZone: null },
  readAt: start + 90 * MIN,
  measurements: [
    { name: 'Distance', value: 5200, unit: 'm' },
    { name: 'Average heart rate', value: 148, unit: 'bpm' },
  ],
});
const sleep = run({
  id: 'sleep-1', domain: 'sleep', label: 'Asleep',
  source: { origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: 'HK-S1' },
  time: { precision: 'interval', start: start - 9 * 60 * MIN, end: start - 2 * 60 * MIN, timeZone: null },
});
const confirmed = (...recordIds: string[]): ConfirmedDuplicateLink => ({ recordIds, confirmedBy: 'athlete' });

function linkError(run: () => unknown) {
  try { run(); } catch (error) { return error; }
  throw new Error('Expected the call to throw.');
}

describe('mergeConfirmedDuplicates', () => {
  it('turns a confirmed Apple Health and Vega copy of one run into one activity with both source references', () => {
    const result = mergeConfirmedDuplicates([vega, sleep, apple], [confirmed(vega.id, apple.id)]);

    expect(result.records).toEqual([
      {
        id: apple.id, domain: 'exercise', label: 'Outdoor run', status: 'recorded',
        source: apple.source,
        // The merged time spans every member's reported time; each member's own time stays in `merges`.
        time: { precision: 'interval', start: start - 10 * 1000, end: start + 30 * MIN + 5 * 1000, timeZone: 'America/Chicago' },
        readAt: apple.readAt,
        measurements: [
          { name: 'Distance', value: 5200, unit: 'm' },
          { name: 'Active energy', value: 410, unit: 'kcal' },
          { name: 'Average heart rate', value: 148, unit: 'bpm' },
        ],
        note: null,
      },
      sleep,
    ]);
    expect(result.records[1]).toBe(sleep);
    expect(result.merges).toEqual(new Map([[apple.id, {
      members: [
        { recordId: apple.id, source: apple.source, time: apple.time, readAt: apple.readAt },
        { recordId: vega.id, source: vega.source, time: vega.time, readAt: vega.readAt },
      ],
      measurementSources: [
        { name: 'Distance', recordIds: [apple.id, vega.id] },
        { name: 'Active energy', recordIds: [apple.id] },
        { name: 'Average heart rate', recordIds: [vega.id] },
      ],
    }]]));
    expect(result.conflicts).toEqual([]);
  });

  it('chooses the same merged record whatever order the records and link list them in', () => {
    const forward = mergeConfirmedDuplicates([apple, vega], [confirmed(apple.id, vega.id)]);
    const reverse = mergeConfirmedDuplicates([vega, apple], [confirmed(vega.id, apple.id)]);
    expect(reverse).toEqual(forward);
  });

  it('keeps two separate nearby runs with similar start time and distance as two activities without a link', () => {
    const morning = run({ id: 'vega-activity:30', measurements: [{ name: 'Distance', value: 5000, unit: 'm' }] });
    const second = run({
      id: 'vega-activity:31',
      time: { precision: 'interval', start: start + 2 * MIN, end: start + 31 * MIN, timeZone: null },
      measurements: [{ name: 'Distance', value: 5010, unit: 'm' }],
    });
    const result = mergeConfirmedDuplicates([morning, second], []);
    expect(result.records).toEqual([morning, second]);
    expect(result.records[0]).toBe(morning);
    expect(result.merges.size).toBe(0);
    expect(result.conflicts).toEqual([]);
  });

  it('reports and excludes measurements whose values or units differ between linked copies', () => {
    const appleCopy = { ...apple, measurements: [
      { name: 'Distance', value: 5200, unit: 'm' },
      { name: 'Elapsed time', value: 1815, unit: 's' },
      { name: 'Active energy', value: 410, unit: 'kcal' },
    ] };
    const vegaCopy = { ...vega, measurements: [
      { name: 'Distance', value: 5.2, unit: 'km' },
      { name: 'Elapsed time', value: 1800, unit: 's' },
      { name: 'Average heart rate', value: 148, unit: 'bpm' },
    ] };
    const result = mergeConfirmedDuplicates([appleCopy, vegaCopy], [confirmed(apple.id, vega.id)]);

    expect(result.records[0].measurements).toEqual([
      { name: 'Active energy', value: 410, unit: 'kcal' },
      { name: 'Average heart rate', value: 148, unit: 'bpm' },
    ]);
    expect(result.merges.get(apple.id)!.measurementSources).toEqual([
      { name: 'Active energy', recordIds: [apple.id] },
      { name: 'Average heart rate', recordIds: [vega.id] },
    ]);
    expect(result.conflicts).toEqual([
      { kind: 'measurement', mergedRecordId: apple.id, name: 'Distance', reported: [
        { recordId: apple.id, value: 5200, unit: 'm' },
        { recordId: vega.id, value: 5.2, unit: 'km' },
      ] },
      { kind: 'measurement', mergedRecordId: apple.id, name: 'Elapsed time', reported: [
        { recordId: apple.id, value: 1815, unit: 's' },
        { recordId: vega.id, value: 1800, unit: 's' },
      ] },
    ]);
  });

  it('reports differing known time zones and leaves the merged zone unknown', () => {
    const vegaZoned = { ...vega, time: { ...vega.time, timeZone: 'America/Denver' } } as PreparedRecord;
    const result = mergeConfirmedDuplicates([apple, vegaZoned], [confirmed(apple.id, vega.id)]);
    expect(result.records[0].time).toEqual({
      precision: 'interval', start: start - 10 * 1000, end: start + 30 * MIN + 5 * 1000, timeZone: null,
    });
    expect(result.conflicts).toEqual([{ kind: 'time-zone', mergedRecordId: apple.id, reported: [
      { recordId: apple.id, timeZone: 'America/Chicago' },
      { recordId: vega.id, timeZone: 'America/Denver' },
    ] }]);
  });

  it('merges a start-time-only copy that falls within the other copy', () => {
    const instant = { ...vega, time: { precision: 'instant', at: start, timeZone: null } } as PreparedRecord;
    const result = mergeConfirmedDuplicates([apple, instant], [confirmed(apple.id, vega.id)]);
    expect(result.records).toHaveLength(1);
    expect(result.records[0].time).toEqual(apple.time);
  });

  it('feeds the merged result through buildModelInput as one session with unlinked records unchanged', () => {
    const other = run({ id: 'vega-activity:40', time: { precision: 'interval', start: start + 3 * 60 * MIN, end: start + 4 * 60 * MIN, timeZone: null } });
    const result = mergeConfirmedDuplicates([apple, sleep, vega, other], [confirmed(apple.id, vega.id)]);
    const input = buildModelInput({
      question: 'How did this weekend go?',
      range: { start: start - 12 * 60 * MIN, end: start + 12 * 60 * MIN },
    }, result.records);

    expect(input.evidence.map(item => item.recordId)).toEqual([sleep.id, apple.id, other.id]);
    expect(input.evidence.filter(item => item.domain === 'exercise')).toHaveLength(2);
    expect(input.evidence[1].source).toEqual(apple.source);
    expect(result.merges.get(input.evidence[1].recordId)!.members.map(member => member.source))
      .toEqual([apple.source, vega.source]);
  });

  it('returns every record unchanged when there are no links', () => {
    const result = mergeConfirmedDuplicates([vega, apple, sleep], []);
    expect(result.records).toEqual([vega, apple, sleep]);
    expect(result.records.every((record, index) => record === [vega, apple, sleep][index])).toBe(true);
  });

  describe('rejects invalid links with a typed error', () => {
    const cases: [string, unknown, string][] = [
      ['a link that no person confirmed', [{ recordIds: [apple.id, vega.id] }], 'unconfirmed-link'],
      ['a link confirmed by something other than the athlete', [{ recordIds: [apple.id, vega.id], confirmedBy: 'similar times' }], 'unconfirmed-link'],
      ['a link with fewer than two records', [confirmed(apple.id)], 'too-few-records'],
      ['a link that names one record twice', [confirmed(apple.id, apple.id)], 'repeated-record'],
      ['a record in two links', [confirmed(apple.id, vega.id), confirmed('vega-activity:50', apple.id)], 'repeated-record'],
      ['an unknown record', [confirmed(apple.id, 'missing')], 'unknown-record'],
      ['a link that is not an object', ['apple-health:workout-1'], 'invalid-link'],
      ['record IDs that are not a list', [{ recordIds: apple.id, confirmedBy: 'athlete' }], 'invalid-link'],
      ['links that are not a list', { recordIds: [apple.id, vega.id], confirmedBy: 'athlete' }, 'invalid-link'],
    ];
    const third = run({ id: 'vega-activity:50' });
    it.each(cases)('%s', (_name, links, reason) => {
      const error = linkError(() => mergeConfirmedDuplicates([apple, vega, third], links as ConfirmedDuplicateLink[]));
      expect(error).toBeInstanceOf(DuplicateLinkError);
      expect(error).toMatchObject({ name: 'DuplicateLinkError', reason });
    });

    it('a planned record linked to a recorded one', () => {
      const planned = { ...vega, status: 'planned' } as PreparedRecord;
      const error = linkError(() => mergeConfirmedDuplicates([apple, planned], [confirmed(apple.id, vega.id)]));
      expect(error).toMatchObject({ reason: 'status-mismatch', linkIndex: 0, recordId: vega.id });
    });

    it('two planned records', () => {
      const plannedA = { ...apple, status: 'planned' } as PreparedRecord;
      const plannedB = { ...vega, status: 'planned' } as PreparedRecord;
      expect(linkError(() => mergeConfirmedDuplicates([plannedA, plannedB], [confirmed(apple.id, vega.id)])))
        .toMatchObject({ reason: 'status-mismatch' });
    });

    it('records from different domains', () => {
      const activity = { ...vega, domain: 'activity' } as PreparedRecord;
      expect(linkError(() => mergeConfirmedDuplicates([apple, activity], [confirmed(apple.id, vega.id)])))
        .toMatchObject({ reason: 'domain-mismatch', recordId: vega.id });
    });

    it('records outside the exercise and activity domains', () => {
      const sleepCopy = { ...sleep, id: 'sleep-2', source: { ...sleep.source, sourceRecordId: 'HK-S2' } };
      expect(linkError(() => mergeConfirmedDuplicates([sleep, sleepCopy], [confirmed(sleep.id, 'sleep-2')])))
        .toMatchObject({ reason: 'unsupported-domain' });
    });

    it('records that do not overlap in time', () => {
      const later = { ...vega, time: { precision: 'interval', start: start + 60 * MIN, end: start + 90 * MIN, timeZone: null } } as PreparedRecord;
      expect(linkError(() => mergeConfirmedDuplicates([apple, later], [confirmed(apple.id, vega.id)])))
        .toMatchObject({ reason: 'no-time-overlap', linkIndex: 0 });
    });

    it('records that only touch at an endpoint', () => {
      const touching = { ...vega, time: { precision: 'interval', start: apple.time.precision === 'interval' ? apple.time.end : 0, end: start + 90 * MIN, timeZone: null } } as PreparedRecord;
      expect(linkError(() => mergeConfirmedDuplicates([apple, touching], [confirmed(apple.id, vega.id)])))
        .toMatchObject({ reason: 'no-time-overlap' });
    });

    it('a chain whose first and last records do not overlap', () => {
      const early = run({ id: 'a', time: { precision: 'interval', start, end: start + 30 * MIN, timeZone: null } });
      const long = run({ id: 'b', time: { precision: 'interval', start: start + 20 * MIN, end: start + 80 * MIN, timeZone: null } });
      const late = run({ id: 'c', time: { precision: 'interval', start: start + 60 * MIN, end: start + 90 * MIN, timeZone: null } });
      expect(linkError(() => mergeConfirmedDuplicates([early, long, late], [confirmed('a', 'b', 'c')])))
        .toMatchObject({ reason: 'no-time-overlap' });
    });

    it('a day-level record, whose time within the day is unknown', () => {
      const day = { ...vega, time: { precision: 'day', date: '2026-12-13', start: Date.UTC(2026, 11, 13), end: Date.UTC(2026, 11, 14), timeZone: 'UTC' } } as PreparedRecord;
      expect(linkError(() => mergeConfirmedDuplicates([apple, day], [confirmed(apple.id, vega.id)])))
        .toMatchObject({ reason: 'unsupported-time' });
    });

    it('a merge whose combined measurements exceed the model input limit', () => {
      const many = (prefix: string) => Array.from({ length: 7 }, (_, index) => ({ name: `${prefix} ${index}`, value: index, unit: 'u' }));
      expect(linkError(() => mergeConfirmedDuplicates(
        [{ ...apple, measurements: many('A') }, { ...vega, measurements: many('B') }], [confirmed(apple.id, vega.id)],
      ))).toMatchObject({ reason: 'too-many-measurements' });
    });
  });

  describe('rejects invalid records with a model input error', () => {
    it('two records that share an ID', () => {
      const error = linkError(() => mergeConfirmedDuplicates([apple, { ...vega, id: apple.id }], []));
      expect(error).toBeInstanceOf(ModelInputError);
      expect(error).toMatchObject({ reason: 'duplicate-id' });
    });

    it('records that are not a list', () => {
      expect(linkError(() => mergeConfirmedDuplicates(apple as unknown as PreparedRecord[], [])))
        .toMatchObject({ reason: 'invalid-request' });
    });

    it('a linked record with an invalid time', () => {
      const broken = { ...vega, time: { precision: 'interval', start: start + 30 * MIN, end: start, timeZone: null } } as PreparedRecord;
      const error = linkError(() => mergeConfirmedDuplicates([apple, broken], [confirmed(apple.id, vega.id)]));
      expect(error).toBeInstanceOf(ModelInputError);
      expect(error).toMatchObject({ reason: 'invalid-time' });
    });

    it('a linked record with a malformed measurement', () => {
      const broken = { ...vega, measurements: [{ name: 'Distance', value: Number.NaN, unit: 'm' }] };
      expect(linkError(() => mergeConfirmedDuplicates([apple, broken], [confirmed(apple.id, vega.id)])))
        .toMatchObject({ name: 'ModelInputError', reason: 'invalid-record' });
    });
  });
});
