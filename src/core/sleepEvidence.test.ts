import { describe, expect, it } from 'vitest';
import { buildModelInput } from './modelInput';
import {
  MAX_SLEEP_SAMPLES, normalizeSleep, SleepEvidenceError,
  type SleepEvidence, type SleepEvidenceErrorReason, type SleepRequest, type SleepSample, type SleepStage,
} from './sleepEvidence';

// Synthetic night from Saturday 6 Dec 2025 to Sunday 7 Dec 2025 in Chicago (UTC-6, no clock change).
const hour = 60 * 60 * 1000;
const minute = 60 * 1000;
const satMidnight = Date.UTC(2025, 11, 6, 6);
const at = (localHour: number) => satMidnight + localHour * hour; // hours after Saturday 00:00 Chicago
const timeZone = 'America/Chicago';
const watch = { origin: 'Apple Watch', relay: 'Apple Health' };
const garmin = { origin: 'Garmin Forerunner', relay: 'Apple Health' };
const phone = { origin: 'iPhone', relay: 'Apple Health' };

const request: SleepRequest = {
  id: 'sleep-2025-12-06', window: { start: at(18), end: at(36), timeZone }, feed: { origin: null, relay: 'Apple Health' },
};

function sample(id: string, stage: SleepStage, start: number, end: number, source: { origin: string | null; relay: string | null } = watch): SleepSample {
  return { stage, start, end, source: { ...source, sourceRecordId: id } };
}

function available(result: SleepEvidence) {
  if (result.status !== 'available') throw new Error(`Expected available sleep evidence, got ${result.status}`);
  return result;
}

function reasonOf(action: () => unknown): SleepEvidenceErrorReason | undefined {
  try { action(); } catch (error) {
    expect(error).toBeInstanceOf(SleepEvidenceError);
    return (error as SleepEvidenceError).reason;
  }
  return undefined;
}

describe('normalizeSleep', () => {
  it('counts six hours asleep inside eight hours in bed and produces a record the model input accepts', () => {
    const samples = [
      sample('bed', 'in-bed', at(22), at(30)),
      sample('light-1', 'light', at(23), at(27)),
      sample('awake-1', 'awake', at(27), at(27.5)),
      sample('rem-1', 'rem', at(27.5), at(29.5)),
    ];
    const result = available(normalizeSleep(request, samples));

    expect(result.asleepMs).toBe(6 * hour);
    expect(result.contributingRecordIds).toEqual(['light-1', 'rem-1']);
    expect(result.clippedAtWindowEdge).toBe(false);
    expect(result.record).toEqual({
      id: 'sleep-2025-12-06', domain: 'sleep', label: 'Asleep', status: 'recorded',
      source: { origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: null },
      time: { precision: 'interval', start: at(18), end: at(36), timeZone },
      readAt: null,
      measurements: [{ name: 'asleep', value: 360, unit: 'min' }],
      note: null,
    });

    const input = buildModelInput({ question: 'How did I sleep?', range: request.window }, [result.record]);
    expect(input.evidence[0]).toMatchObject({ recordId: 'sleep-2025-12-06', measurements: [{ name: 'asleep', value: 360, unit: 'min' }] });
  });

  it('counts overlapping asleep stages from one source once', () => {
    const samples = [
      sample('asleep-block', 'asleep', at(23), at(29)),
      sample('deep-1', 'deep', at(24), at(25)),
      sample('rem-late', 'rem', at(28), at(30)),
    ];
    const result = available(normalizeSleep(request, samples));
    expect(result.asleepMs).toBe(7 * hour);
    expect(result.contributingRecordIds).toEqual(['asleep-block', 'deep-1', 'rem-late']);
  });

  it('removes time marked awake from an asleep block it overlaps', () => {
    const samples = [sample('asleep-block', 'asleep', at(23), at(29)), sample('awake-mid', 'awake', at(26), at(26.5))];
    const result = available(normalizeSleep(request, samples));
    expect(result.asleepMs).toBe(5.5 * hour);
    expect(result.contributingRecordIds).toEqual(['asleep-block', 'awake-mid']);
  });

  it('removes overlapping awake samples once and only where they overlap asleep time', () => {
    const samples = [
      sample('asleep-block', 'asleep', at(23), at(29)),
      sample('awake-a', 'awake', at(25), at(26)), sample('awake-b', 'awake', at(25.5), at(26.5)),
      sample('awake-morning', 'awake', at(28.5), at(30)),
    ];
    // Six hours asleep, minus 25:00-26:30 and the half hour of morning waking before 29:00.
    expect(available(normalizeSleep(request, samples)).asleepMs).toBe(4 * hour);
  });

  it('counts a repeated read of the same record once and names it once', () => {
    const light = sample('light-1', 'light', at(23), at(29));
    const result = available(normalizeSleep(request, [light, { ...light, source: { ...light.source } }, light]));
    expect(result.asleepMs).toBe(6 * hour);
    expect(result.contributingRecordIds).toEqual(['light-1']);
    expect(result.record.source.sourceRecordId).toBe('light-1');
  });

  it('returns unavailable when one record identifier arrives with different contents', () => {
    const first = sample('light-1', 'light', at(23), at(29));
    const edited = sample('light-1', 'light', at(23), at(30));
    const result = normalizeSleep(request, [first, edited]);

    expect(result.status).toBe('unavailable');
    if (result.status !== 'unavailable') return;
    expect(result.reason).toBe('conflicting-record');
    expect(result.conflicts).toEqual([{ origin: 'Apple Watch', relay: 'Apple Health', recordIds: ['light-1'] }]);
    expect(result.gap).toMatchObject({ id: request.id, domain: 'sleep', reason: 'unavailable',
      source: request.feed, start: at(18), end: at(36) });
  });

  it('returns unavailable with both sources when two devices recorded different sleep', () => {
    const samples = [
      sample('w-1', 'asleep', at(23), at(29), watch),
      sample('g-2', 'light', at(22.5), at(27), garmin),
      sample('g-1', 'deep', at(27), at(29.5), garmin),
    ];
    const result = normalizeSleep(request, samples);

    expect(result.status).toBe('unavailable');
    if (result.status !== 'unavailable') return;
    expect(result.reason).toBe('conflicting-sources');
    expect(result.conflicts).toEqual([
      { origin: 'Apple Watch', relay: 'Apple Health', recordIds: ['w-1'] },
      { origin: 'Garmin Forerunner', relay: 'Apple Health', recordIds: ['g-1', 'g-2'] },
    ]);
    expect(result.gap.detail).toMatch(/more than one source/i);
    expect(() => buildModelInput({ question: 'How did I sleep?', range: request.window }, [], [result.gap])).not.toThrow();
  });

  it('does not treat a second source that only reports time in bed as a conflict', () => {
    const samples = [sample('bedtime', 'in-bed', at(22), at(30), phone), sample('w-1', 'asleep', at(23), at(29), watch)];
    const result = available(normalizeSleep(request, samples));
    expect(result.asleepMs).toBe(6 * hour);
    expect(result.record.source).toEqual({ origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: 'w-1' });
  });

  it('measures elapsed time across the autumn and spring daylight-saving changes', () => {
    // 2 Nov 2025: Chicago clocks fall back at 02:00, so 23:00 CDT to 06:00 CST is 8 elapsed hours, not 7.
    const autumn: SleepRequest = { ...request, id: 'sleep-autumn',
      window: { start: Date.UTC(2025, 10, 1, 23), end: Date.UTC(2025, 10, 2, 18), timeZone } };
    const autumnResult = available(normalizeSleep(autumn, [
      sample('a-1', 'asleep', Date.UTC(2025, 10, 2, 4), Date.UTC(2025, 10, 2, 12))]));
    expect(autumnResult.asleepMs).toBe(8 * hour);
    expect(autumnResult.record.measurements).toEqual([{ name: 'asleep', value: 480, unit: 'min' }]);

    // 8 Mar 2026: clocks spring forward at 02:00, so 23:00 CST to 06:00 CDT is 6 elapsed hours, not 7.
    const spring: SleepRequest = { ...request, id: 'sleep-spring',
      window: { start: Date.UTC(2026, 2, 8, 0), end: Date.UTC(2026, 2, 8, 17), timeZone } };
    const springResult = available(normalizeSleep(spring, [
      sample('s-1', 'asleep', Date.UTC(2026, 2, 8, 5), Date.UTC(2026, 2, 8, 11))]));
    expect(springResult.asleepMs).toBe(6 * hour);
    expect(buildModelInput({ question: 'How did I sleep?', range: spring.window }, [springResult.record])
      .evidence[0].time).toEqual({ precision: 'interval', start: '2026-03-08T00:00:00.000Z', end: '2026-03-08T17:00:00.000Z', timeZone });
  });

  it('reports an empty feed as missing evidence instead of zero sleep', () => {
    const result = normalizeSleep(request, []);
    expect(result).toEqual({
      status: 'missing', reason: 'no-records',
      gap: { id: request.id, domain: 'sleep', reason: 'not-recorded', detail: 'No sleep records were read for this window.',
        source: { origin: null, relay: 'Apple Health' }, start: at(18), end: at(36) },
    });
    if (result.status !== 'missing') return;
    expect(() => buildModelInput({ question: 'How did I sleep?', range: request.window }, [], [result.gap])).not.toThrow();
  });

  it('reports records outside the window as missing evidence', () => {
    const result = normalizeSleep(request, [sample('earlier', 'asleep', at(-2), at(6))]);
    expect(result).toMatchObject({ status: 'missing', reason: 'no-records', gap: { reason: 'not-recorded' } });
  });

  it('reports time in bed or awake without any asleep time as partial evidence', () => {
    const result = normalizeSleep(request, [sample('bed', 'in-bed', at(22), at(30)), sample('awake', 'awake', at(23), at(24))]);
    expect(result).toMatchObject({ status: 'missing', reason: 'no-asleep-time',
      gap: { reason: 'partial', detail: 'Time in bed or awake was recorded without any asleep time.' } });
  });

  it('counts only the asleep time inside the window and says when a record was cut at its edge', () => {
    const result = available(normalizeSleep(request, [sample('nap-into-night', 'asleep', at(17), at(23))]));
    expect(result.asleepMs).toBe(5 * hour);
    expect(result.clippedAtWindowEdge).toBe(true);
  });

  it('does not name a record cut at the window edge, so adjacent windows can share one model input', () => {
    // One unbroken asleep record from 02:00 to 12:30 crosses the noon boundary between two daily windows.
    const sleepIn = sample('sleep-in', 'asleep', at(26), at(36.5));
    const first = available(normalizeSleep({ ...request, id: 'sleep-a', window: { start: at(12), end: at(36), timeZone } }, [sleepIn]));
    const second = available(normalizeSleep({ ...request, id: 'sleep-b', window: { start: at(36), end: at(60), timeZone } }, [sleepIn]));

    expect(first.asleepMs + second.asleepMs).toBe(10.5 * hour);
    expect([first.contributingRecordIds, second.contributingRecordIds]).toEqual([['sleep-in'], ['sleep-in']]);
    expect(() => buildModelInput({ question: 'How did I sleep?', range: { start: at(12), end: at(60) } },
      [first.record, second.record])).not.toThrow();
    expect([first.record.source.sourceRecordId, second.record.source.sourceRecordId]).toEqual([null, null]);
  });

  it('keeps the read time and accepts minutes that are not whole', () => {
    const readAt = at(37);
    const result = available(normalizeSleep({ ...request, readAt }, [sample('short', 'light', at(23), at(23) + 90 * 1000)]));
    expect(result.record.readAt).toBe(readAt);
    expect(result.record.measurements).toEqual([{ name: 'asleep', value: 1.5, unit: 'min' }]);
    expect(result.asleepMs).toBe(1.5 * minute);
  });

  it('gives the same result whatever order the samples arrive in', () => {
    const samples = [
      sample('bed', 'in-bed', at(22), at(30)), sample('light-1', 'light', at(23), at(27)),
      sample('awake-1', 'awake', at(26.5), at(27.5)), sample('rem-1', 'rem', at(27), at(29.5)),
    ];
    expect(normalizeSleep(request, [...samples].reverse())).toEqual(normalizeSleep(request, samples));
  });

  it('rejects malformed requests and samples with typed errors', () => {
    const good = sample('light-1', 'light', at(23), at(29));
    expect(reasonOf(() => normalizeSleep({ ...request, window: { ...request.window, end: request.window.start } }, []))).toBe('invalid-window');
    expect(reasonOf(() => normalizeSleep({ ...request, window: { ...request.window, end: request.window.start + 27 * hour } }, []))).toBe('invalid-window');
    expect(reasonOf(() => normalizeSleep({ ...request, window: { ...request.window, timeZone: 'Mars/Olympus' } }, []))).toBe('invalid-window');
    expect(reasonOf(() => normalizeSleep({ ...request, id: '' }, []))).toBe('invalid-request');
    expect(reasonOf(() => normalizeSleep({ ...request, feed: { origin: null, relay: null } }, []))).toBe('invalid-request');
    expect(reasonOf(() => normalizeSleep({ ...request, readAt: 1.5 }, []))).toBe('invalid-request');
    expect(reasonOf(() => normalizeSleep(request, [{ ...good, stage: 'napping' as SleepStage }]))).toBe('invalid-sample');
    expect(reasonOf(() => normalizeSleep(request, [{ ...good, end: good.start }]))).toBe('invalid-sample');
    expect(reasonOf(() => normalizeSleep(request, [{ ...good, start: 0.5 }]))).toBe('invalid-sample');
    expect(reasonOf(() => normalizeSleep(request, [{ ...good, source: { ...good.source, sourceRecordId: '' } }]))).toBe('invalid-sample');
    expect(reasonOf(() => normalizeSleep(request, [{ ...good, source: { ...good.source, origin: 'Watch\u0000' } }]))).toBe('invalid-sample');
    expect(reasonOf(() => normalizeSleep(request, Array.from({ length: MAX_SLEEP_SAMPLES + 1 }, () => good)))).toBe('too-many-samples');
  });
});
