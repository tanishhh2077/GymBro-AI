import { describe, expect, it } from 'vitest';
import { COMPARABLE_RUN_MEASUREMENTS, compareRecordedRuns } from './coachRunComparison';
import { buildModelInput, type Measurement, type PreparedRecord } from './modelInput';
import { prepareVegaActivityEvidence } from './vegaActivityEvidence';

const minuteMs = 60_000;
const timeZone = 'America/Chicago';
// Chicago is UTC-6 in December, so 06:30 local is 12:30 UTC.
const morning = (day: number) => Date.UTC(2026, 11, day, 12, 30);

const run = (id: string, day: number, measurements: Measurement[], extra: Partial<PreparedRecord> = {}): PreparedRecord => ({
  id, domain: 'exercise', label: 'Easy run', status: 'recorded', note: null,
  source: { origin: 'Sample watch', relay: 'Sample health store', sourceRecordId: `sample-${id}` },
  time: { precision: 'interval', start: morning(day), end: morning(day) + 45 * minuteMs, timeZone },
  measurements, ...extra,
});

const earlierRun = run('run-a', 2, [
  { name: 'distance', value: 6, unit: 'km' },
  { name: 'duration', value: 42, unit: 'min' },
  { name: 'perceived effort', value: 4, unit: 'of 10' },
]);
const laterRun = run('run-b', 4, [
  { name: 'distance', value: 6, unit: 'km' },
  { name: 'duration', value: 45.5, unit: 'min' },
  { name: 'perceived effort', value: 7, unit: 'of 10' },
], { source: { origin: null, relay: 'Vega', sourceRecordId: '12' } });
const selfReport: PreparedRecord = {
  id: 'check-in', domain: 'wellbeing', label: 'Self-reported: feeling well', status: 'recorded', note: null,
  source: { origin: 'Self-report', relay: 'GymBro AI', sourceRecordId: 'c1' },
  time: { precision: 'instant', at: morning(5), timeZone }, measurements: [],
};
const plannedRun = run('run-plan', 6, [{ name: 'duration', value: 45, unit: 'min' }], {
  status: 'planned', label: 'Planned easy run', source: { origin: 'GymBro AI', relay: null, sourceRecordId: 'p1' },
});

// Evidence refs follow start time: E1 run-a, E2 run-b, E3 check-in, E4 planned run; G1 is a gap.
function buildInput(first = earlierRun, second = laterRun) {
  const input = buildModelInput({
    question: 'How did these two runs differ?',
    range: { start: Date.UTC(2026, 11, 1), end: Date.UTC(2026, 11, 8) },
  }, [first, second, selfReport, plannedRun], [{
    id: 'watch-gap', domain: 'exercise', reason: 'not-connected', detail: null,
    source: { origin: 'Sample watch', relay: null }, start: morning(3), end: morning(3) + 60 * minuteMs,
  }]);
  expect(input.evidence.map(item => [item.ref, item.recordId])).toEqual([
    ['E1', first.id], ['E2', second.id], ['E3', 'check-in'], ['E4', 'run-plan'],
  ]);
  expect(input.gaps.map(gap => gap.ref)).toEqual(['G1']);
  return input;
}

describe('compareRecordedRuns', () => {
  it('reports each requested difference as the to value minus the from value, with both refs and sources', () => {
    const input = buildInput();
    const before = JSON.stringify(input);

    const result = compareRecordedRuns(input, {
      fromRef: 'E1', toRef: 'E2', measurements: ['duration', 'perceived effort', 'distance'],
    });

    expect(result).toEqual({
      status: 'compared',
      from: {
        ref: 'E1', recordId: 'run-a', label: 'Easy run', source: earlierRun.source,
        time: { precision: 'interval', start: '2026-12-02T12:30:00.000Z', end: '2026-12-02T13:15:00.000Z', timeZone },
      },
      to: {
        ref: 'E2', recordId: 'run-b', label: 'Easy run', source: { origin: null, relay: 'Vega', sourceRecordId: '12' },
        time: { precision: 'interval', start: '2026-12-04T12:30:00.000Z', end: '2026-12-04T13:15:00.000Z', timeZone },
      },
      measures: [
        { measurement: 'duration', status: 'available', unit: 'min', difference: 3.5,
          from: { ref: 'E1', value: 42, unit: 'min' }, to: { ref: 'E2', value: 45.5, unit: 'min' } },
        { measurement: 'perceived effort', status: 'available', unit: 'of 10', difference: 3,
          from: { ref: 'E1', value: 4, unit: 'of 10' }, to: { ref: 'E2', value: 7, unit: 'of 10' } },
        { measurement: 'distance', status: 'available', unit: 'km', difference: 0,
          from: { ref: 'E1', value: 6, unit: 'km' }, to: { ref: 'E2', value: 6, unit: 'km' } },
      ],
    });
    expect(JSON.stringify(input)).toBe(before);
    if (result.status === 'compared') expect(result.from.source).not.toBe(input.evidence[0].source);
  });

  it('compares a Vega Run with a Vega Ride and names each activity type', () => {
    // The caller decides comparability; the labels let it see what it asked to compare.
    const vegaRun = prepareVegaActivityEvidence({
      id: 21, sport: 'run', started_at: '2026-12-02T06:30:00-06:00', distance_m: 8000, elapsed_s: 2700,
    });
    const vegaRide = prepareVegaActivityEvidence({
      id: 22, sport: 'ride', started_at: '2026-12-04T06:30:00-06:00', distance_m: 30000,
    });
    const input = buildInput(vegaRun, vegaRide);

    const result = compareRecordedRuns(input, { fromRef: 'E1', toRef: 'E2', measurements: ['Distance'] });

    expect(result).toEqual({
      status: 'compared',
      from: {
        ref: 'E1', recordId: 'vega-activity:21', label: 'Run', source: vegaRun.source,
        time: { precision: 'interval', start: '2026-12-02T12:30:00.000Z', end: '2026-12-02T13:15:00.000Z', timeZone: null },
      },
      to: {
        ref: 'E2', recordId: 'vega-activity:22', label: 'Ride', source: vegaRide.source,
        time: { precision: 'instant', at: '2026-12-04T12:30:00.000Z', timeZone: null },
      },
      measures: [{ measurement: 'Distance', status: 'available', unit: 'm', difference: 22000,
        from: { ref: 'E1', value: 8000, unit: 'm' }, to: { ref: 'E2', value: 30000, unit: 'm' } }],
    });
  });

  it('returns copies of each run’s label and time, so changing the result leaves the input alone', () => {
    // Chicago's 3 December runs from 06:00 UTC to 06:00 UTC the next day.
    const wholeDay = run('run-day', 3, [{ name: 'distance', value: 5, unit: 'km' }], {
      label: 'Day of running',
      time: { precision: 'day', date: '2026-12-03', start: Date.UTC(2026, 11, 3, 6), end: Date.UTC(2026, 11, 4, 6), timeZone },
    });
    const input = buildInput(earlierRun, wholeDay);
    const before = JSON.stringify(input);

    const result = compareRecordedRuns(input, { fromRef: 'E1', toRef: 'E2', measurements: ['distance'] });
    if (result.status !== 'compared') throw new Error('expected a comparison');
    expect(result.to).toMatchObject({ label: 'Day of running', time: {
      precision: 'day', date: '2026-12-03', start: '2026-12-03T06:00:00.000Z', end: '2026-12-04T06:00:00.000Z', timeZone,
    } });
    expect(result.from.time).not.toBe(input.evidence[0].time);
    expect(result.to.time).not.toBe(input.evidence[1].time);

    result.from.label = 'Changed';
    result.to.label = 'Changed';
    Object.assign(result.from.time, { start: '2000-01-01T00:00:00.000Z', timeZone: 'UTC' });
    Object.assign(result.to.time, { date: '2000-01-01', timeZone: 'UTC' });

    expect(JSON.stringify(input)).toBe(before);
  });

  it('reverses the sign when the caller swaps from and to, whatever the runs’ time order', () => {
    const input = buildInput();

    const result = compareRecordedRuns(input, { fromRef: 'E2', toRef: 'E1', measurements: ['duration', 'perceived effort'] });

    expect(result).toMatchObject({
      status: 'compared', from: { ref: 'E2' }, to: { ref: 'E1' },
      measures: [
        { measurement: 'duration', difference: -3.5, from: { ref: 'E2', value: 45.5 }, to: { ref: 'E1', value: 42 } },
        { measurement: 'perceived effort', difference: -3, from: { ref: 'E2', value: 7 }, to: { ref: 'E1', value: 4 } },
      ],
    });
  });

  it('marks a measurement missing from one or both runs as unavailable instead of using zero', () => {
    const input = buildInput(earlierRun, {
      ...laterRun, measurements: laterRun.measurements.filter(item => item.name !== 'perceived effort'),
    });

    const result = compareRecordedRuns(input, {
      fromRef: 'E1', toRef: 'E2', measurements: ['perceived effort', 'distance', 'Average power'],
    });
    const reversed = compareRecordedRuns(input, { fromRef: 'E2', toRef: 'E1', measurements: ['perceived effort'] });

    expect(result).toMatchObject({ status: 'compared', measures: [
      { measurement: 'perceived effort', status: 'unavailable', reason: 'missing-to',
        from: { ref: 'E1', value: 4, unit: 'of 10' }, to: null },
      { measurement: 'distance', status: 'available', difference: 0 },
      { measurement: 'Average power', status: 'unavailable', reason: 'missing-both', from: null, to: null },
    ] });
    expect(reversed).toMatchObject({ status: 'compared', measures: [
      { measurement: 'perceived effort', status: 'unavailable', reason: 'missing-from',
        from: null, to: { ref: 'E1', value: 4, unit: 'of 10' } },
    ] });
    for (const measure of result.status === 'compared' ? result.measures : []) {
      if (measure.status === 'unavailable') expect(measure).not.toHaveProperty('difference');
    }
  });

  it('keeps both values of a measurement recorded in different units and does not convert them', () => {
    const input = buildInput(earlierRun, {
      ...laterRun, measurements: [{ name: 'duration', value: 2730, unit: 's' }, { name: 'distance', value: 6, unit: 'KM' }],
    });

    const result = compareRecordedRuns(input, { fromRef: 'E1', toRef: 'E2', measurements: ['duration', 'distance'] });

    expect(result).toEqual(expect.objectContaining({ status: 'compared', measures: [
      { measurement: 'duration', status: 'unavailable', reason: 'unit-mismatch',
        from: { ref: 'E1', value: 42, unit: 'min' }, to: { ref: 'E2', value: 2730, unit: 's' } },
      { measurement: 'distance', status: 'unavailable', reason: 'unit-mismatch',
        from: { ref: 'E1', value: 6, unit: 'km' }, to: { ref: 'E2', value: 6, unit: 'KM' } },
    ] }));
  });

  it('treats measurement names that differ only in case as different quantities', () => {
    // Vega writes "Distance" in metres; the demo writes "distance" in kilometres.
    const input = buildInput(earlierRun, { ...laterRun, measurements: [{ name: 'Distance', value: 6000, unit: 'm' }] });

    const result = compareRecordedRuns(input, { fromRef: 'E1', toRef: 'E2', measurements: ['distance'] });

    expect(result).toEqual(expect.objectContaining({ status: 'compared', measures: [
      { measurement: 'distance', status: 'unavailable', reason: 'missing-to', from: { ref: 'E1', value: 6, unit: 'km' }, to: null },
    ] }));
  });

  it('reports a zero difference as 0, never -0, so a formatted difference cannot read "-0"', () => {
    // -0 - 0 is -0. Vega stores -0 as 0, but another source, or parsed JSON text, can still carry -0.
    const input = buildInput(
      { ...earlierRun, measurements: [{ name: 'Elevation gain', value: 0, unit: 'm' }] },
      { ...laterRun, measurements: [{ name: 'Elevation gain', value: -0, unit: 'm' }] },
    );
    expect(Object.is(input.evidence[1].measurements[0].value, -0)).toBe(true);

    const result = compareRecordedRuns(input, { fromRef: 'E1', toRef: 'E2', measurements: ['Elevation gain'] });

    if (result.status !== 'compared' || result.measures[0].status !== 'available') throw new Error('expected a difference');
    // toBe compares with Object.is, which tells 0 from -0.
    expect(result.measures[0].difference).toBe(0);
    expect(new Intl.NumberFormat('en-US').format(result.measures[0].difference)).toBe('0');
  });

  it('marks a difference that overflows a finite number as unavailable', () => {
    const input = buildInput(
      { ...earlierRun, measurements: [{ name: 'Distance', value: -1.7e308, unit: 'm' }] },
      { ...laterRun, measurements: [{ name: 'Distance', value: 1.7e308, unit: 'm' }] },
    );

    expect(compareRecordedRuns(input, { fromRef: 'E1', toRef: 'E2', measurements: ['Distance'] })).toMatchObject({
      status: 'compared', measures: [{ measurement: 'Distance', status: 'unavailable', reason: 'difference-not-finite',
        from: { value: -1.7e308 }, to: { value: 1.7e308 } }],
    });
  });

  it.each([
    ['E4', 'E1', 'from'],
    ['E1', 'E4', 'to'],
  ] as const)('refuses a planned run (%s to %s)', (fromRef, toRef, evidence) => {
    expect(compareRecordedRuns(buildInput(), { fromRef, toRef, measurements: ['duration'] })).toEqual({
      status: 'refused', reason: 'not-recorded', evidence,
    });
  });

  it('refuses the same reference given as both runs', () => {
    expect(compareRecordedRuns(buildInput(), { fromRef: 'E1', toRef: 'E1', measurements: ['duration'] })).toEqual({
      status: 'refused', reason: 'duplicate-reference',
    });
  });

  it.each([
    ['E99', 'E2', 'from'], ['G1', 'E2', 'from'], ['run-a', 'E2', 'from'], ['e1', 'E2', 'from'],
    ['E1', 'E99', 'to'], ['E1', 'G1', 'to'], ['E1', '', 'to'],
  ])('refuses a reference that is not evidence in this input (%s to %s)', (fromRef, toRef, evidence) => {
    expect(compareRecordedRuns(buildInput(), { fromRef, toRef, measurements: ['duration'] })).toEqual({
      status: 'refused', reason: 'missing-evidence', evidence,
    });
  });

  it('refuses a record outside the exercise domain', () => {
    expect(compareRecordedRuns(buildInput(), { fromRef: 'E1', toRef: 'E3', measurements: ['duration'] })).toEqual({
      status: 'refused', reason: 'unexpected-domain', evidence: 'to',
    });
  });

  it.each(['time since last logged meal', 'Planned duration', 'Duration', 'duration ', 'energy'])(
    'refuses the unsupported measurement "%s"', name => {
      expect(compareRecordedRuns(buildInput(), { fromRef: 'E1', toRef: 'E2', measurements: ['duration', name] })).toEqual({
        status: 'refused', reason: 'unsupported-measurement', measurement: name,
      });
    });

  it('refuses a measurement requested twice and an empty request', () => {
    const input = buildInput();

    expect(compareRecordedRuns(input, { fromRef: 'E1', toRef: 'E2', measurements: ['duration', 'distance', 'duration'] }))
      .toEqual({ status: 'refused', reason: 'duplicate-measurement', measurement: 'duration' });
    expect(compareRecordedRuns(input, { fromRef: 'E1', toRef: 'E2', measurements: [] }))
      .toEqual({ status: 'refused', reason: 'no-measurements' });
  });

  it('supports only recorded run measurements whose difference keeps the unit', () => {
    expect(COMPARABLE_RUN_MEASUREMENTS).toEqual([
      'Distance', 'Elapsed time', 'Moving time', 'Elevation gain', 'Average heart rate', 'Maximum heart rate',
      'Average power', 'distance', 'duration', 'perceived effort',
    ]);
  });
});
