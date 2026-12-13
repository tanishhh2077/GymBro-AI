import { describe, expect, it } from 'vitest';
import { buildModelInput, DOMAIN_ORDER, type RecordTime } from './modelInput';
import {
  MAX_VITAL_SAMPLES, prepareWearableVitals, VITAL_DEFINITIONS, VITAL_KINDS, WearableVitalsError,
  type VitalKind, type VitalSample, type VitalTime, type WearableVitalsErrorReason,
} from './wearableVitalsEvidence';

// Synthetic readings around Saturday 5 Dec 2026 in Chicago (UTC-6, no clock change that week).
const hour = 60 * 60 * 1000;
const satMidnight = Date.UTC(2026, 11, 5, 6);
const at = (localHour: number) => satMidnight + localHour * hour; // hours after Saturday 00:00 Chicago
const timeZone = 'America/Chicago';
const watch = { origin: 'Apple Watch', relay: 'Apple Health' };
const ring = { origin: 'Synthetic Ring', relay: 'Health Connect' };

const heartRate: VitalSample = {
  id: 'hr-1', kind: 'heart-rate', value: 62, unit: 'bpm',
  source: { ...watch, sourceRecordId: 'hk-hr-1' }, time: { precision: 'instant', at: at(7), timeZone }, readAt: at(9),
};
const restingHeartRate: VitalSample = {
  id: 'rhr-1', kind: 'resting-heart-rate', value: 51, unit: 'bpm',
  source: { ...watch, sourceRecordId: 'hk-rhr-1' }, time: { precision: 'day', date: '2026-12-05', timeZone }, readAt: at(9),
};
const vo2Max: VitalSample = {
  id: 'vo2-1', kind: 'vo2-max-estimate', value: 47.3, unit: 'mL/kg/min',
  source: { ...watch, sourceRecordId: 'hk-vo2-1' }, time: { precision: 'instant', at: at(8), timeZone: null }, readAt: null,
};
const oxygen: VitalSample = {
  id: 'spo2-1', kind: 'oxygen-saturation', value: 97, unit: '%',
  source: { ...ring, sourceRecordId: null }, time: { precision: 'instant', at: at(6.5), timeZone },
};

const base: Record<VitalKind, VitalSample> = {
  'heart-rate': heartRate, 'resting-heart-rate': restingHeartRate, 'vo2-max-estimate': vo2Max, 'oxygen-saturation': oxygen,
};

function vital(sample: VitalSample, changes: Record<string, unknown>): VitalSample {
  return { ...sample, ...changes } as VitalSample;
}

function reasonOf(action: () => unknown): WearableVitalsErrorReason | undefined {
  try { action(); } catch (error) {
    expect(error).toBeInstanceOf(WearableVitalsError);
    return (error as WearableVitalsError).reason;
  }
  return undefined;
}

function messageOf(action: () => unknown): string {
  try { action(); } catch (error) { return (error as Error).message; }
  return '';
}

describe('prepareWearableVitals', () => {
  it('keeps each metric as its own record with one measurement, its unit, time and source', () => {
    const result = prepareWearableVitals([heartRate, restingHeartRate, vo2Max, oxygen]);

    expect(result.gaps).toEqual([]);
    expect(result.records).toEqual([
      {
        id: 'hr-1', domain: 'heart', label: 'Heart rate', status: 'recorded',
        source: { origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: 'hk-hr-1' },
        time: { precision: 'instant', at: at(7), timeZone }, readAt: at(9),
        measurements: [{ name: 'Heart rate', value: 62, unit: 'bpm' }], note: null,
      },
      {
        id: 'rhr-1', domain: 'heart', label: 'Resting heart rate', status: 'recorded',
        source: { origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: 'hk-rhr-1' },
        time: { precision: 'day', date: '2026-12-05', start: at(0), end: at(24), timeZone }, readAt: at(9),
        measurements: [{ name: 'Resting heart rate', value: 51, unit: 'bpm' }], note: null,
      },
      {
        id: 'vo2-1', domain: 'heart', label: 'Estimated VO2 max', status: 'recorded',
        source: { origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: 'hk-vo2-1' },
        time: { precision: 'instant', at: at(8), timeZone: null }, readAt: null,
        measurements: [{ name: 'Estimated VO2 max', value: 47.3, unit: 'mL/kg/min' }], note: null,
      },
      {
        id: 'spo2-1', domain: 'heart', label: 'Oxygen saturation', status: 'recorded',
        source: { origin: 'Synthetic Ring', relay: 'Health Connect', sourceRecordId: null },
        time: { precision: 'instant', at: at(6.5), timeZone }, readAt: null,
        measurements: [{ name: 'Oxygen saturation', value: 97, unit: '%' }], note: null,
      },
    ]);
  });

  it('never merges metrics that share a time into one record', () => {
    const sameInstant = { precision: 'instant', at: at(7), timeZone } as const;
    const result = prepareWearableVitals([
      heartRate,
      vital(vo2Max, { time: sameInstant }),
      vital(oxygen, { time: sameInstant }),
    ]);
    expect(result.records.map(record => [record.id, record.measurements.length])).toEqual([['hr-1', 1], ['vo2-1', 1], ['spo2-1', 1]]);
  });

  it('keeps "estimated" visible on VO2 max in both the label and the measurement name', () => {
    const [record] = prepareWearableVitals([vo2Max]).records;
    expect(record.label).toMatch(/^Estimated /);
    expect(record.measurements[0].name).toMatch(/^Estimated /);
  });

  it('files every kind under the heart domain, which the model input supports', () => {
    expect(VITAL_KINDS.map(kind => VITAL_DEFINITIONS[kind].domain)).toEqual(['heart', 'heart', 'heart', 'heart']);
    expect(DOMAIN_ORDER).toContain('heart');
    expect(VITAL_KINDS.map(kind => VITAL_DEFINITIONS[kind].unit)).toEqual(['bpm', 'bpm', 'mL/kg/min', '%']);
  });

  it('keeps heart rate and oxygen saturation over an interval with their full span', () => {
    const interval = { precision: 'interval', start: at(7), end: at(7) + 60_000, timeZone } as const;
    const overnight = { precision: 'interval', start: at(-2), end: at(6), timeZone: null } as const;
    const result = prepareWearableVitals([
      vital(heartRate, { value: 71.5, time: interval }),
      vital(oxygen, { time: overnight }),
    ]);
    expect(result.records.map(record => record.time)).toEqual([interval, overnight]);
    expect(result.records[0].measurements).toEqual([{ name: 'Heart rate', value: 71.5, unit: 'bpm' }]);
  });

  it('places a day reading on its local calendar day, including a 23-hour clock-change day', () => {
    const result = prepareWearableVitals([
      vital(restingHeartRate, { time: { precision: 'day', date: '2026-03-08', timeZone } }),
      vital(vo2Max, { time: { precision: 'day', date: '2026-03-08', timeZone: 'UTC' } }),
    ]);
    expect(result.records[0].time).toEqual({
      precision: 'day', date: '2026-03-08', start: Date.UTC(2026, 2, 8, 6), end: Date.UTC(2026, 2, 9, 5), timeZone,
    });
    expect(result.records[1].time).toEqual({
      precision: 'day', date: '2026-03-08', start: Date.UTC(2026, 2, 8), end: Date.UTC(2026, 2, 9), timeZone: 'UTC',
    });
  });

  it('accepts a resting heart rate that the source reports at an instant', () => {
    const time = { precision: 'instant', at: at(5), timeZone } as const;
    expect(prepareWearableVitals([vital(restingHeartRate, { time })]).records[0].time).toEqual(time);
  });

  it('produces records and gaps that buildModelInput accepts and cites separately', () => {
    const missing = vital(oxygen, { id: 'spo2-missing', value: null, unit: null, time: { precision: 'instant', at: at(7.5), timeZone } });
    const { records, gaps } = prepareWearableVitals([heartRate, restingHeartRate, vo2Max, oxygen, missing]);
    const input = buildModelInput({ question: 'What did my watch record?', range: { start: at(0), end: at(24) } }, records, gaps);

    expect(input.evidence.map(item => [item.recordId, item.domain, item.measurements.length]))
      .toEqual([['rhr-1', 'heart', 1], ['spo2-1', 'heart', 1], ['hr-1', 'heart', 1], ['vo2-1', 'heart', 1]]);
    expect(input.gaps).toEqual([{
      ref: 'G1', gapId: 'spo2-missing', domain: 'heart', reason: 'not-recorded',
      detail: 'No value was reported for this oxygen saturation reading.',
      source: { origin: 'Synthetic Ring', relay: 'Health Connect' },
      start: new Date(at(7.5)).toISOString(), end: new Date(at(7.5) + 1).toISOString(),
    }]);
  });
});

describe('prepareWearableVitals with missing values', () => {
  it('reports a reading without a value as a not-recorded gap over its time, never as zero', () => {
    const result = prepareWearableVitals([
      vital(heartRate, { value: null }),
      vital(restingHeartRate, { value: null, unit: null }),
      vital(oxygen, { value: null, time: { precision: 'interval', start: at(-2), end: at(6), timeZone } }),
    ]);

    expect(result.records).toEqual([]);
    expect(result.gaps).toEqual([
      { id: 'hr-1', domain: 'heart', reason: 'not-recorded', detail: 'No value was reported for this heart rate reading.',
        source: watch, start: at(7), end: at(7) + 1 },
      { id: 'rhr-1', domain: 'heart', reason: 'not-recorded', detail: 'No value was reported for this resting heart rate reading.',
        source: watch, start: at(0), end: at(24) },
      { id: 'spo2-1', domain: 'heart', reason: 'not-recorded', detail: 'No value was reported for this oxygen saturation reading.',
        source: { origin: 'Synthetic Ring', relay: 'Health Connect' }, start: at(-2), end: at(6) },
    ]);
  });

  it('rejects a sample whose value field is absent, since a dropped field is not a missing reading', () => {
    const withoutValue: Record<string, unknown> = { ...heartRate };
    delete withoutValue.value;
    expect(reasonOf(() => prepareWearableVitals([withoutValue as unknown as VitalSample]))).toBe('missing-value');
    expect(reasonOf(() => prepareWearableVitals([vital(heartRate, { value: undefined })]))).toBe('missing-value');
  });
});

describe('prepareWearableVitals units', () => {
  it.each<[VitalKind, string]>([
    ['heart-rate', 'Hz'],
    ['heart-rate', 'BPM'],
    ['heart-rate', 'count/min'],
    ['resting-heart-rate', 'beats/s'],
    ['vo2-max-estimate', 'L/min'],
    ['vo2-max-estimate', 'ml/kg/min'],
    ['oxygen-saturation', 'fraction'],
    ['oxygen-saturation', 'percent'],
  ])('rejects %s given in %s instead of converting it', (kind, unit) => {
    expect(reasonOf(() => prepareWearableVitals([vital(base[kind], { unit })]))).toBe('invalid-unit');
  });

  it('names the expected unit so the caller can fix the mapping', () => {
    expect(messageOf(() => prepareWearableVitals([vital(heartRate, { value: 1.1, unit: 'Hz' })]))).toContain('bpm');
  });

  it.each([null, undefined, ''])('rejects a numeric value whose unit is %j', unit => {
    expect(reasonOf(() => prepareWearableVitals([vital(heartRate, { unit })]))).toBe('missing-unit');
  });

  it('rejects a wrong unit on a reading without a value, because it shows a mapping error', () => {
    expect(reasonOf(() => prepareWearableVitals([vital(oxygen, { value: null, unit: 'fraction' })]))).toBe('invalid-unit');
  });

  it.each([0.97, 0.5, 1])('rejects oxygen saturation %j in percent as a likely 0 to 1 fraction', value => {
    const action = () => prepareWearableVitals([vital(oxygen, { value })]);
    expect(reasonOf(action)).toBe('invalid-unit');
    expect(messageOf(action)).toMatch(/fraction/);
  });

  it.each([1.5, 88, 100])('copies oxygen saturation %j percent as reported', value => {
    expect(prepareWearableVitals([vital(oxygen, { value })]).records[0].measurements).toEqual([{ name: 'Oxygen saturation', value, unit: '%' }]);
  });
});

describe('prepareWearableVitals values', () => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '62', true])('rejects the value %s', value => {
    expect(reasonOf(() => prepareWearableVitals([vital(heartRate, { value })]))).toBe('invalid-value');
  });

  it.each<[VitalKind, number]>([
    ['heart-rate', -1], ['resting-heart-rate', -0.5], ['vo2-max-estimate', -40], ['oxygen-saturation', -97],
  ])('rejects a negative %s of %s', (kind, value) => {
    expect(reasonOf(() => prepareWearableVitals([vital(base[kind], { value })]))).toBe('negative-value');
  });

  it.each<[VitalKind, number]>([
    ['heart-rate', 0], ['heart-rate', 0.5], ['heart-rate', 301],
    ['resting-heart-rate', 0], ['resting-heart-rate', 300.5],
    ['vo2-max-estimate', 0], ['vo2-max-estimate', 100.1],
    ['oxygen-saturation', 0], ['oxygen-saturation', 100.01],
  ])('rejects an impossible %s of %s', (kind, value) => {
    expect(reasonOf(() => prepareWearableVitals([vital(base[kind], { value })]))).toBe('out-of-range');
  });

  it('tells the caller to send null rather than 0 for a missing reading', () => {
    expect(messageOf(() => prepareWearableVitals([vital(restingHeartRate, { value: 0 })]))).toMatch(/null/);
  });

  it.each<[VitalKind, number]>([
    ['heart-rate', 1], ['heart-rate', 300], ['resting-heart-rate', 1], ['resting-heart-rate', 300],
    ['vo2-max-estimate', 0.1], ['vo2-max-estimate', 100],
  ])('accepts the %s boundary value %s', (kind, value) => {
    expect(prepareWearableVitals([vital(base[kind], { value })]).records[0].measurements[0].value).toBe(value);
  });
});

describe('prepareWearableVitals negative zero', () => {
  it('treats a value of -0 exactly as 0, not as a negative number', () => {
    const negative = () => prepareWearableVitals([vital(oxygen, { value: -0 })]);
    expect(reasonOf(negative)).toBe('out-of-range');
    expect(messageOf(negative)).toBe(messageOf(() => prepareWearableVitals([vital(oxygen, { value: 0 })])));
  });

  it('stores -0 times and read times as 0', () => {
    const result = prepareWearableVitals([
      vital(heartRate, { time: { precision: 'instant', at: -0, timeZone: null }, readAt: -0 }),
      vital(oxygen, { id: 'spo2-interval', time: { precision: 'interval', start: -0, end: 60_000, timeZone: null } }),
      vital(vo2Max, { value: null, time: { precision: 'instant', at: -0, timeZone: null } }),
    ]);
    const instant = result.records[0].time as Extract<RecordTime, { precision: 'instant' }>;
    const interval = result.records[1].time as Extract<RecordTime, { precision: 'interval' }>;
    expect(Object.is(instant.at, 0)).toBe(true);
    expect(Object.is(result.records[0].readAt, 0)).toBe(true);
    expect(Object.is(interval.start, 0)).toBe(true);
    expect(Object.is(result.gaps[0].start, 0)).toBe(true);
  });
});

describe('prepareWearableVitals times', () => {
  it.each<[VitalKind, VitalTime]>([
    ['heart-rate', { precision: 'day', date: '2026-12-05', timeZone }],
    ['resting-heart-rate', { precision: 'interval', start: at(0), end: at(1), timeZone }],
    ['vo2-max-estimate', { precision: 'interval', start: at(0), end: at(1), timeZone }],
    ['oxygen-saturation', { precision: 'day', date: '2026-12-05', timeZone }],
  ])('rejects %s with a time precision the kind does not use', (kind, time) => {
    expect(reasonOf(() => prepareWearableVitals([vital(base[kind], { time })]))).toBe('invalid-time');
  });

  it.each<[string, unknown]>([
    ['no time', null],
    ['an unknown precision', { precision: 'week', at: at(7), timeZone }],
    ['a fractional instant', { precision: 'instant', at: at(7) + 0.5, timeZone }],
    ['a negative instant', { precision: 'instant', at: -1, timeZone }],
    ['an instant without an explicit zone', { precision: 'instant', at: at(7) }],
    ['an unknown zone', { precision: 'instant', at: at(7), timeZone: 'Mars/Olympus' }],
    ['an interval that ends at its start', { precision: 'interval', start: at(7), end: at(7), timeZone }],
    ['an interval longer than 31 days', { precision: 'interval', start: at(0), end: at(0) + 32 * 24 * hour, timeZone }],
  ])('rejects a heart rate with %s', (_case, time) => {
    expect(reasonOf(() => prepareWearableVitals([vital(heartRate, { time })]))).toBe('invalid-time');
  });

  it.each<[string, unknown]>([
    ['a date that is not on the calendar', { precision: 'day', date: '2026-02-30', timeZone }],
    ['a date in another format', { precision: 'day', date: '12/05/2026', timeZone }],
    ['no zone', { precision: 'day', date: '2026-12-05', timeZone: null }],
    ['a day before 1970 in its zone', { precision: 'day', date: '1970-01-01', timeZone: 'Asia/Tokyo' }],
  ])('rejects a resting heart rate day with %s', (_case, time) => {
    expect(reasonOf(() => prepareWearableVitals([vital(restingHeartRate, { time })]))).toBe('invalid-time');
  });

  it.each([1.5, -1, Number.NaN, '2026-12-05'])('rejects the read time %s', readAt => {
    expect(reasonOf(() => prepareWearableVitals([vital(heartRate, { readAt })]))).toBe('invalid-time');
  });
});

describe('prepareWearableVitals input checks', () => {
  it('rejects a list that is not an array or holds too many samples', () => {
    expect(reasonOf(() => prepareWearableVitals({} as unknown as VitalSample[]))).toBe('invalid-request');
    const many = Array.from({ length: MAX_VITAL_SAMPLES + 1 }, (_, n) => vital(heartRate, { id: `hr-${n}`, source: { ...watch, sourceRecordId: null } }));
    expect(reasonOf(() => prepareWearableVitals(many))).toBe('too-many-samples');
  });

  it.each<[string, unknown]>([
    ['a non-object', 'hr'],
    ['an empty ID', vital(heartRate, { id: ' ' })],
    ['an ID longer than the model input allows', vital(heartRate, { id: 'x'.repeat(129) })],
    ['an unknown kind', vital(heartRate, { kind: 'heart-rate-variability' })],
    ['an inherited property name as kind', vital(heartRate, { kind: 'toString' })],
    ['no origin or relay', vital(heartRate, { source: { origin: null, relay: null, sourceRecordId: null } })],
    ['an empty source record ID', vital(heartRate, { source: { ...watch, sourceRecordId: '' } })],
    ['a control character in the origin', vital(heartRate, { source: { origin: 'Watch\u0007', relay: null, sourceRecordId: null } })],
  ])('rejects %s', (_case, sample) => {
    expect(reasonOf(() => prepareWearableVitals([sample as VitalSample]))).toBe('invalid-sample');
  });

  it('rejects two samples with one ID', () => {
    expect(reasonOf(() => prepareWearableVitals([heartRate, vital(oxygen, { id: 'hr-1' })]))).toBe('duplicate-id');
  });

  it('rejects one source record read twice, even when one read has no value', () => {
    const again = vital(heartRate, { id: 'hr-2', value: null });
    expect(reasonOf(() => prepareWearableVitals([heartRate, again]))).toBe('duplicate-source-record');
  });

  it('keeps samples without a source record ID apart, since two equal readings can be two readings', () => {
    const first = vital(oxygen, { id: 'spo2-a' });
    const second = vital(oxygen, { id: 'spo2-b' });
    expect(prepareWearableVitals([first, second]).records.map(record => record.id)).toEqual(['spo2-a', 'spo2-b']);
  });
});

describe('prepareWearableVitals adds no interpretation', () => {
  it('copies unusual values without a score, zone, trend or health wording', () => {
    const result = prepareWearableVitals([
      vital(heartRate, { value: 192 }),
      vital(restingHeartRate, { value: 38 }),
      vital(vo2Max, { value: 21.4 }),
      vital(oxygen, { value: 86 }),
    ]);
    expect(result.records.every(record => record.note === null && record.measurements.length === 1)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /\b(low|high|normal|abnormal|elevated|zone|readiness|recovery|strain|score|risk|trend|hypox\w*|tachy\w*|brady\w*)\b/i);
  });
});
