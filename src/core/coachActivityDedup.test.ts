import { describe, expect, it } from 'vitest';
import { buildModelInput, ModelInputError, type PreparedRecord } from './modelInput';
import { DuplicateLinkError, mergeConfirmedDuplicates, type ConfirmedDuplicateLink } from './coachActivityDedup';

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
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
  time: { precision: 'interval', start, end: start + 30 * MIN, timeZone: 'America/Chicago' },
  readAt: start + 60 * MIN,
  measurements: [
    { name: 'Distance', value: 5200, unit: 'm' },
    { name: 'Active energy', value: 410, unit: 'kcal' },
  ],
});
const vega = run({
  id: 'vega-activity:23',
  source: { origin: 'Garmin', relay: 'Vega', sourceRecordId: '23' },
  time: { precision: 'interval', start, end: start + 30 * MIN, timeZone: 'America/Chicago' },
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
const withTime = (record: PreparedRecord, time: PreparedRecord['time']): PreparedRecord => ({ ...record, time });

function linkError(run: () => unknown) {
  try { run(); } catch (error) { return error; }
  throw new Error('Expected the call to throw.');
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe('mergeConfirmedDuplicates', () => {
  it('turns a confirmed Apple Health and Vega copy of one run into one activity with both source references', () => {
    const result = mergeConfirmedDuplicates([vega, sleep, apple], [confirmed(vega.id, apple.id)]);

    expect(result.records).toEqual([
      {
        id: apple.id, domain: 'exercise', label: 'Outdoor run', status: 'recorded',
        source: apple.source, time: apple.time, readAt: apple.readAt,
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
    expect(result.mergedIdOf).toEqual(new Map([[apple.id, apple.id], [vega.id, apple.id]]));
    expect(result.conflicts).toEqual([]);
  });

  it('chooses the same merged record whatever order the records and link list them in', () => {
    const forward = mergeConfirmedDuplicates([apple, vega], [confirmed(apple.id, vega.id)]);
    const reverse = mergeConfirmedDuplicates([vega, apple], [confirmed(vega.id, apple.id)]);
    expect(reverse).toEqual(forward);
  });

  it('merges three confirmed copies into one record', () => {
    const strava = run({
      id: 'strava:900', source: { origin: 'Garmin', relay: 'Strava', sourceRecordId: '900' },
      time: apple.time, measurements: [{ name: 'Distance', value: 5200, unit: 'm' }],
    });
    const result = mergeConfirmedDuplicates([strava, vega, apple, sleep], [confirmed(vega.id, strava.id, apple.id)]);
    expect(result.records.map(record => record.id)).toEqual([apple.id, sleep.id]);
    expect(result.merges.get(apple.id)!.members.map(member => member.recordId)).toEqual([apple.id, strava.id, vega.id]);
    expect(result.merges.get(apple.id)!.measurementSources[0]).toEqual({ name: 'Distance', recordIds: [apple.id, strava.id, vega.id] });
    expect([...result.mergedIdOf.values()]).toEqual([apple.id, apple.id, apple.id]);
    expect(result.conflicts).toEqual([]);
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
    expect(result.mergedIdOf.size).toBe(0);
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

  it('keeps the primary time and reports a time conflict when overlapping copies report different times', () => {
    const later = withTime(vega, { precision: 'interval', start: start + 20 * MIN, end: start + 50 * MIN, timeZone: null });
    const result = mergeConfirmedDuplicates([apple, later], [confirmed(apple.id, vega.id)]);
    expect(result.records[0].time).toEqual(apple.time);
    expect(result.merges.get(apple.id)!.members.map(member => member.time)).toEqual([apple.time, later.time]);
    expect(result.conflicts).toEqual([{ kind: 'time', mergedRecordId: apple.id, reported: [
      { recordId: apple.id, time: apple.time },
      { recordId: vega.id, time: later.time },
    ] }]);
  });

  it('treats a differing time zone as a time conflict and keeps the primary zone', () => {
    const zoned = withTime(vega, { ...vega.time, timeZone: 'America/Denver' } as PreparedRecord['time']);
    const result = mergeConfirmedDuplicates([apple, zoned], [confirmed(apple.id, vega.id)]);
    expect(result.records[0].time).toEqual(apple.time);
    expect(result.conflicts).toMatchObject([{ kind: 'time', mergedRecordId: apple.id }]);
  });

  it('merges a start-time-only copy that falls within the other copy, keeping the primary interval', () => {
    const instant = withTime(vega, { precision: 'instant', at: start + 5 * MIN, timeZone: null });
    const result = mergeConfirmedDuplicates([apple, instant], [confirmed(apple.id, vega.id)]);
    expect(result.records).toHaveLength(1);
    expect(result.records[0].time).toEqual(apple.time);
    expect(result.conflicts).toMatchObject([{ kind: 'time' }]);
  });

  it('accepts an instant exactly on an interval endpoint', () => {
    for (const at of [start, start + 30 * MIN]) {
      const instant = withTime(vega, { precision: 'instant', at, timeZone: null });
      expect(mergeConfirmedDuplicates([apple, instant], [confirmed(apple.id, vega.id)]).records).toHaveLength(1);
    }
  });

  it('does not change its inputs', () => {
    const records = [vega, sleep, { ...apple, time: { ...apple.time, timeZone: null } } as PreparedRecord];
    const links = [confirmed(vega.id, apple.id)];
    const before = structuredClone({ records, links });
    deepFreeze(records);
    deepFreeze(links);
    mergeConfirmedDuplicates(records, links);
    expect({ records, links }).toEqual(before);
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

  it('maps a question about a non-primary copy to the merged record', () => {
    const result = mergeConfirmedDuplicates([apple, vega], [confirmed(apple.id, vega.id)]);
    const input = buildModelInput({
      question: 'How far was this run?',
      range: { start: start - 60 * MIN, end: start + 60 * MIN },
      targetRecordId: result.mergedIdOf.get(vega.id),
    }, result.records);
    expect(input.question.targetRef).toBe('E1');
    expect(input.evidence[0].recordId).toBe(apple.id);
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
      const later = withTime(vega, { precision: 'interval', start: start + 60 * MIN, end: start + 90 * MIN, timeZone: null });
      expect(linkError(() => mergeConfirmedDuplicates([apple, later], [confirmed(apple.id, vega.id)])))
        .toMatchObject({ reason: 'no-time-overlap', linkIndex: 0 });
    });

    it('records that only touch at an endpoint', () => {
      const touching = withTime(vega, { precision: 'interval', start: start + 30 * MIN, end: start + 90 * MIN, timeZone: null });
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
      const day = withTime(vega, { precision: 'day', date: '2026-12-13', start: Date.UTC(2026, 11, 13), end: Date.UTC(2026, 11, 14), timeZone: 'UTC' });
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

    it('a repeated read of one source workout, even when only one read is linked', () => {
      const firstRead = { ...apple, id: 'apple-read-1' };
      const secondRead = { ...apple, id: 'z-apple-read-2' };
      const error = linkError(() => mergeConfirmedDuplicates([firstRead, secondRead, vega], [confirmed('z-apple-read-2', vega.id)]));
      expect(error).toBeInstanceOf(ModelInputError);
      expect(error).toMatchObject({ reason: 'duplicate-source-record' });
    });

    it('a repeated read of one source record among unlinked records', () => {
      expect(linkError(() => mergeConfirmedDuplicates([sleep, { ...sleep, id: 'sleep-again' }], [])))
        .toMatchObject({ name: 'ModelInputError', reason: 'duplicate-source-record' });
    });

    it('but not records that share a source without a source record identifier', () => {
      const noId = { origin: 'GymBro AI', relay: null, sourceRecordId: null };
      const records = [run({ id: 'g1', source: noId }), run({ id: 'g2', source: noId })];
      expect(mergeConfirmedDuplicates(records, []).records).toEqual(records);
    });

    const invalidMembers: [string, Partial<PreparedRecord>, string][] = [
      ['an empty label', { label: ' ' }, 'invalid-record'],
      ['a label that is too long', { label: 'x'.repeat(121) }, 'invalid-record'],
      ['a note with a control character', { note: 'bad\u0000note' }, 'invalid-record'],
      ['a source with neither origin nor relay', { source: { origin: null, relay: null, sourceRecordId: '23' } }, 'invalid-record'],
      ['a source record identifier that is not text', { source: { origin: 'Garmin', relay: 'Vega', sourceRecordId: 23 as unknown as string } }, 'invalid-record'],
      ['an invalid read time', { readAt: -1 }, 'invalid-time'],
      ['an unknown time zone', { time: { precision: 'interval', start, end: start + 30 * MIN, timeZone: 'Mars/Olympus' } }, 'invalid-time'],
      ['an interval that ends before it starts', { time: { precision: 'interval', start: start + 30 * MIN, end: start, timeZone: null } }, 'invalid-time'],
      ['an interval longer than 31 days', { time: { precision: 'interval', start: start - 31 * DAY, end: start + 1, timeZone: null } }, 'invalid-time'],
      ['an unknown status', { status: 'done' as PreparedRecord['status'] }, 'invalid-record'],
      ['an unknown domain', { domain: 'cardio' as PreparedRecord['domain'] }, 'invalid-record'],
      ['a malformed measurement', { measurements: [{ name: 'Distance', value: Number.NaN, unit: 'm' }] }, 'invalid-record'],
      ['a measurement without a unit', { measurements: [{ name: 'Distance', value: 1, unit: '' }] }, 'missing-unit'],
      ['more than 12 measurements', { measurements: Array.from({ length: 13 }, (_, index) => ({ name: `m${index}`, value: index, unit: 'u' })) }, 'invalid-record'],
    ];
    it.each(invalidMembers)('a non-primary linked member with %s', (_name, change, reason) => {
      const error = linkError(() => mergeConfirmedDuplicates([apple, { ...vega, ...change }], [confirmed(apple.id, vega.id)]));
      expect(error).toBeInstanceOf(ModelInputError);
      expect(error).toMatchObject({ reason });
    });
  });
});
