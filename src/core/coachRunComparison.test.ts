import { describe, expect, it } from 'vitest';
import { COMPARABLE_RUN_MEASUREMENTS, compareRecordedRuns } from './coachRunComparison';
import { buildModelInput, type Measurement, type PreparedRecord } from './modelInput';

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
      from: { ref: 'E1', recordId: 'run-a', source: earlierRun.source },
      to: { ref: 'E2', recordId: 'run-b', source: { origin: null, relay: 'Vega', sourceRecordId: '12' } },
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
