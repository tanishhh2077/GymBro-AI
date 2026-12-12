import { describe, expect, it } from 'vitest';
import type { VegaActivity } from '@/types/vega';
import { buildModelInput, ModelInputError } from './modelInput';
import { prepareVegaActivityEvidence } from './vegaActivityEvidence';

const activity: VegaActivity = {
  id: 23,
  sport: 'run',
  started_at: '2026-12-12T23:55:00.000-06:00',
  distance_m: 5200,
  name: 'Private run title',
  source_filename: 'watch-route.gpx',
};

const start = Date.UTC(2026, 11, 13, 5, 55);

describe('prepareVegaActivityEvidence', () => {
  it('uses elapsed time for the observed interval and keeps reported quantities separate', () => {
    const summary = {
      ...activity,
      elapsed_s: 1800,
      moving_s: 1570,
      elevation_gain_m: 22,
      avg_hr: 148,
      max_hr: 171,
      avg_power_w: null,
      training_load: 52,
      source_format: 'gpx',
      route: [[41.88, -87.63]],
    };
    const readAt = start + 2000 * 1000;
    const record = prepareVegaActivityEvidence(summary, readAt);

    expect(record).toEqual({
      id: 'vega-activity:23',
      domain: 'exercise',
      status: 'recorded',
      label: 'Run',
      source: { origin: null, relay: 'Vega', sourceRecordId: '23' },
      time: { precision: 'interval', start, end: start + 1800 * 1000, timeZone: null },
      readAt,
      measurements: [
        { name: 'Distance', value: 5200, unit: 'm' },
        { name: 'Elapsed time', value: 1800, unit: 's' },
        { name: 'Moving time', value: 1570, unit: 's' },
        { name: 'Elevation gain', value: 22, unit: 'm' },
        { name: 'Average heart rate', value: 148, unit: 'bpm' },
        { name: 'Maximum heart rate', value: 171, unit: 'bpm' },
      ],
      note: null,
    });

    const input = buildModelInput({
      question: 'How far was this run?',
      range: { start, end: start + 3600 * 1000 },
      targetRecordId: record.id,
    }, [record]);
    expect(input.question.targetRef).toBe(input.evidence[0].ref);
    expect(input.evidence[0].source).toEqual(record.source);
    expect(input.evidence[0].time).toEqual({
      precision: 'interval', start: '2026-12-13T05:55:00.000Z', end: '2026-12-13T06:25:00.000Z', timeZone: null,
    });
  });

  it('retains an observed zero and omits unavailable quantities', () => {
    const zero = { ...activity, distance_m: 0, elapsed_s: 0, avg_power_w: 0 };
    const record = prepareVegaActivityEvidence(zero);
    expect(record.time).toEqual({ precision: 'instant', at: start, timeZone: null });
    expect(record.measurements).toEqual([
      { name: 'Distance', value: 0, unit: 'm' },
      { name: 'Elapsed time', value: 0, unit: 's' },
      { name: 'Average power', value: 0, unit: 'W' },
    ]);
    const missing = { ...activity, distance_m: null, moving_s: 42, sport: 'unknown-kind' };
    expect(prepareVegaActivityEvidence(missing)).toMatchObject({
      label: 'Vega activity',
      time: { precision: 'instant', at: start, timeZone: null },
      readAt: null,
      measurements: [{ name: 'Moving time', value: 42, unit: 's' }],
    });
  });

  it('keeps zero distance and power while dropping zero heart rate from the sensor summary', () => {
    const summary = { ...activity, distance_m: 0, avg_power_w: 0, avg_hr: 0, max_hr: 0 };
    expect(prepareVegaActivityEvidence(summary).measurements).toEqual([
      { name: 'Distance', value: 0, unit: 'm' },
      { name: 'Average power', value: 0, unit: 'W' },
    ]);
  });

  it('records negative zero as zero, so a later difference cannot display as "-0"', () => {
    const summary = {
      ...activity, distance_m: -0, elapsed_s: -0, moving_s: -0, elevation_gain_m: -0,
      avg_hr: -0, max_hr: -0, avg_power_w: -0,
    };
    const record = prepareVegaActivityEvidence(summary, -0);

    expect(record.measurements.map(({ name, value }) => [name, Object.is(value, 0)])).toEqual([
      ['Distance', true], ['Elapsed time', true], ['Moving time', true], ['Elevation gain', true], ['Average power', true],
    ]);
    expect(Object.is(record.readAt, 0)).toBe(true);
    expect(record.time).toEqual({ precision: 'instant', at: start, timeZone: null });
    // The run comparison subtracts recorded values: 0 - 0 is 0, but -0 - 0 is -0.
    expect(Object.is(record.measurements[0].value - 0, 0)).toBe(true);
  });

  it.each([
    { started_at: '2026-12-12T23:55:00' },
    { started_at: '2026-02-30T12:00:00Z' },
    { started_at: '2026-12-12T24:00:00Z' },
    { elapsed_s: 31 * 24 * 60 * 60 + 1 },
    { elapsed_s: 1800.5 },
    { distance_m: -1 },
    { avg_hr: Number.NaN },
    { moving_s: Number.POSITIVE_INFINITY },
    { id: 0 },
  ])('rejects malformed Vega evidence %j', (fields) => {
    expect(() => prepareVegaActivityEvidence({ ...activity, ...fields })).toThrow(ModelInputError);
  });

  it('rejects an invalid read time and accepts backend fractional seconds', () => {
    expect(() => prepareVegaActivityEvidence(activity, -1)).toThrow(ModelInputError);
    expect(prepareVegaActivityEvidence({ ...activity, started_at: '2026-12-13T05:55:00.123456+00:00' }).time)
      .toEqual({ precision: 'instant', at: start + 123, timeZone: null });
  });
});
