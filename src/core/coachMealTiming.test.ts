import { describe, expect, it } from 'vitest';
import { measureLoggedMealTiming } from './coachMealTiming';
import { buildModelInput, type ModelInput, type PreparedRecord, type RecordTime } from './modelInput';

const minuteMs = 60_000;
const mealAt = Date.parse('2026-12-02T05:30:00.123Z'); // 11:30 p.m. in Chicago
const runAt = Date.parse('2026-12-02T12:00:00.456Z'); // 6:00 a.m. the next day
const timeZone = 'America/Chicago';
const instant = (at: number): RecordTime => ({ precision: 'instant', at, timeZone });

const meal: PreparedRecord = {
  id: 'meal', domain: 'nutrition', label: 'Dinner', status: 'recorded', time: instant(mealAt),
  source: { origin: 'Sample diary', relay: null, sourceRecordId: '1' }, measurements: [], note: null,
};
const exercise: PreparedRecord = {
  id: 'run', domain: 'exercise', label: 'Run', status: 'recorded',
  time: { precision: 'interval', start: runAt, end: runAt + 45 * minuteMs, timeZone },
  source: { origin: 'Sample watch', relay: null, sourceRecordId: '7' }, measurements: [], note: null,
};

function buildInput(mealRecord: PreparedRecord, exerciseRecord: PreparedRecord, ...others: PreparedRecord[]) {
  return buildModelInput({
    question: 'How long before this run was the logged meal?',
    range: { start: Date.UTC(2026, 11, 1), end: Date.UTC(2026, 11, 4) },
  }, [mealRecord, exerciseRecord, ...others], [{
    id: 'diary-gap', domain: 'nutrition', reason: 'partial', detail: null,
    source: { origin: 'Sample diary', relay: null },
    start: mealAt, end: runAt,
  }]);
}

describe('measureLoggedMealTiming', () => {
  it('measures across local midnight to the recorded exercise start and cites both exact refs', () => {
    const input = buildInput(meal, exercise);

    expect(measureLoggedMealTiming(input, { mealRef: 'E1', exerciseRef: 'E2' })).toEqual({
      status: 'available', mealRef: 'E1', exerciseRef: 'E2', elapsedMs: 390 * minuteMs + 333,
    });
  });

  it('uses the designated meal even when a later one appears in the request', () => {
    const input = buildInput(meal, { ...exercise, time: instant(runAt) }, {
      ...meal, id: 'snack', label: 'Snack', time: instant(runAt - 30 * minuteMs),
      source: { ...meal.source, sourceRecordId: '2' },
    });
    const before = JSON.stringify(input);

    expect(measureLoggedMealTiming(input, { mealRef: 'E1', exerciseRef: 'E3' })).toEqual({
      status: 'available', mealRef: 'E1', exerciseRef: 'E3', elapsedMs: 390 * minuteMs + 333,
    });
    expect(JSON.stringify(input)).toBe(before);
  });

  it('uses elapsed UTC time even if the event time zones have different local clocks', () => {
    const input = buildInput(
      { ...meal, time: { precision: 'instant', at: mealAt, timeZone: 'Asia/Tokyo' } },
      { ...exercise, time: { precision: 'instant', at: runAt, timeZone: 'Pacific/Honolulu' } },
    );

    expect(measureLoggedMealTiming(input, { mealRef: 'E1', exerciseRef: 'E2' })).toMatchObject({
      status: 'available', elapsedMs: 390 * minuteMs + 333,
    });
  });

  it('declines a day-only diary entry even when the calendar day precedes the run', () => {
    const input = buildInput({
      ...meal,
      time: { precision: 'day', date: '2026-12-01', timeZone,
        start: Date.UTC(2026, 11, 1, 6), end: Date.UTC(2026, 11, 2, 6) },
    }, exercise);

    expect(measureLoggedMealTiming(input, { mealRef: 'E1', exerciseRef: 'E2' })).toEqual({
      status: 'unavailable', reason: 'time-imprecise', evidence: 'meal',
    });
  });

  it('declines a meal interval because neither boundary establishes the meal time', () => {
    const input = buildInput({
      ...meal, time: { precision: 'interval', start: mealAt, end: mealAt + 30 * minuteMs, timeZone },
    }, exercise);

    expect(measureLoggedMealTiming(input, { mealRef: 'E1', exerciseRef: 'E2' })).toEqual({
      status: 'unavailable', reason: 'time-imprecise', evidence: 'meal',
    });
  });

  it('declines a day-only exercise record because the calendar day gives no exercise start', () => {
    const input = buildInput(meal, {
      ...exercise,
      time: { precision: 'day', date: '2026-12-02', timeZone,
        start: Date.UTC(2026, 11, 2, 6), end: Date.UTC(2026, 11, 3, 6) },
    });

    expect(measureLoggedMealTiming(input, { mealRef: 'E1', exerciseRef: 'E2' })).toEqual({
      status: 'unavailable', reason: 'time-imprecise', evidence: 'exercise',
    });
  });

  it.each([
    [{ ...meal, domain: 'wellbeing' as const }, exercise, 'unexpected-domain', 'meal'],
    [meal, { ...exercise, domain: 'activity' as const }, 'unexpected-domain', 'exercise'],
    [{ ...meal, status: 'planned' as const }, exercise, 'not-recorded', 'meal'],
    [meal, { ...exercise, status: 'planned' as const }, 'not-recorded', 'exercise'],
  ] as const)('declines ineligible records %#', (mealRecord, exerciseRecord, reason, evidence) => {
    const input = buildInput(mealRecord, exerciseRecord);

    expect(measureLoggedMealTiming(input, { mealRef: 'E1', exerciseRef: 'E2' })).toEqual({
      status: 'unavailable', reason, evidence,
    });
  });

  it.each([
    ['E99', 'E2', 'meal'], ['meal', 'E2', 'meal'], ['G1', 'E2', 'meal'], ['E1', 'E99', 'exercise'],
  ])('requires evidence refs in the current request (%s, %s)', (mealRef, exerciseRef, evidence) => {
    const input = buildInput(meal, exercise);

    expect(measureLoggedMealTiming(input, { mealRef, exerciseRef })).toEqual({
      status: 'unavailable', reason: 'missing-evidence', evidence,
    });
  });

  it.each([
    ['meal instant', 'meal', (input: ModelInput) => {
      input.evidence[0].time = { precision: 'instant', at: 'not a time', timeZone };
    }],
    ['exercise instant', 'exercise', (input: ModelInput) => {
      input.evidence[1].time = { precision: 'instant', at: '2026-13-45T99:00:00.000Z', timeZone };
    }],
    ['exercise interval start', 'exercise', (input: ModelInput) => {
      input.evidence[1].time = { precision: 'interval', start: '', end: '2026-12-02T12:45:00.000Z', timeZone };
    }],
  ] as const)('declines an unreadable %s in an input not built by buildModelInput', (_field, evidence, corrupt) => {
    // A deserialized or hand-made input skips buildModelInput's time validation. The reason differs
    // from time-imprecise, which means the record was kept without an exact time.
    const input = structuredClone(buildInput(meal, exercise));
    corrupt(input);

    expect(measureLoggedMealTiming(input, { mealRef: 'E1', exerciseRef: 'E2' })).toEqual({
      status: 'unavailable', reason: 'time-unreadable', evidence,
    });
  });

  it.each([
    ['at the same instant as', 0, 'E1', 'E2'],
    ['after', 1, 'E2', 'E1'],
  ] as const)('declines a meal %s exercise start', (_order, offsetMs, mealRef, exerciseRef) => {
    const input = buildInput({ ...meal, time: instant(runAt + offsetMs) }, exercise);

    expect(measureLoggedMealTiming(input, { mealRef, exerciseRef })).toEqual({
      status: 'unavailable', reason: 'meal-not-before-exercise',
    });
  });
});
