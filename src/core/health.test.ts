import { describe, expect, it } from 'vitest';
import { cardioMinutesThisWeek, cardioSessions, hasHealthRecords, HealthReadingError, mindfulMinutesToday, nights, parseHealthReading, usual, type HealthWorkout, type SleepRecord } from './health';

const at = (day: number, hour = 0, minute = 0) => new Date(2026, 9, day, hour, minute).getTime();
const MINUTE = 60_000, HOUR = 60 * MINUTE;
const WATCH = { source: 'Watch', app: 'com.apple.health.watch' }, PHONE = { source: 'iPhone', app: 'com.apple.health.phone' }, OTHER = { source: 'Sleepy', app: 'app.sleepy' };
const slept = (stage: SleepRecord['stage'], start: number, end: number, from = WATCH): SleepRecord => ({ stage, start, end, ...from });
const raw = (over: object = {}) => ({ from: at(1), readAt: at(20, 12), daily: {}, sleep: [], mindful: [], workouts: [], failed: [], ...over });
const night = (...sleep: SleepRecord[]) => nights({ sleep, from: at(1) });

describe('parseHealthReading', () => {
  it('keeps days in order, turns shares into percent and leaves out what cannot be a reading', () => {
    const reading = parseHealthReading(raw({ daily: {
      restingHeartRate: [{ at: at(3), value: 52 }, { at: at(2), value: 54 }, { at: at(4), value: 0 }, { at: at(5), value: null }],
      bloodOxygen: [{ at: at(2), value: .97 }], steps: [{ at: at(2), value: 0 }], vo2Max: [], unknownKind: [{ at: at(2), value: 1 }] } }));
    expect(reading.daily).toEqual({ restingHeartRate: [{ at: at(2), value: 54 }, { at: at(3), value: 52 }], bloodOxygen: [{ at: at(2), value: 97 }], steps: [{ at: at(2), value: 0 }] });
  });
  it('leaves out records without a length, a source or a known stage, and optional numbers that are not there', () => {
    const reading = parseHealthReading(raw({
      sleep: [slept('deep', at(2, 1), at(2, 2)), slept('deep', at(2, 1), at(2, 1)), { ...slept('deep', at(2, 1), at(2, 2)), stage: 'dreaming' }, { start: at(2), end: at(3), stage: 'deep' }],
      workouts: [{ id: 'a', kind: 'run', seconds: 1800, start: at(2, 8), end: at(2, 9), ...WATCH, metres: 5000, heartRate: 0 }, { id: 'b', kind: 'quidditch', seconds: 60, start: at(2), end: at(2, 1), ...WATCH }] }));
    expect(reading.sleep).toHaveLength(1);
    expect(reading.workouts).toEqual([expect.objectContaining({ id: 'a', metres: 5000 }), expect.objectContaining({ id: 'b', kind: 'other' })]);
    expect(reading.workouts[0]).not.toHaveProperty('heartRate');
  });
  it.each([[null], [{}], [raw({ sleep: null })], [raw({ daily: { steps: 5 } })]])('refuses an answer it does not know: %j', value => {
    expect(() => parseHealthReading(value)).toThrow(HealthReadingError);
  });
  it('tells nothing recorded from something', () => {
    expect(hasHealthRecords(parseHealthReading(raw()))).toBe(false);
    expect(hasHealthRecords(parseHealthReading(raw({ daily: { steps: [{ at: at(2), value: 10 }] } })))).toBe(true);
  });
});

describe('usual', () => {
  const days = (...values: number[]) => values.map((value, i) => ({ at: at(i + 1), value }));
  it('is the middle of the days before the latest, once there are seven', () => {
    expect(usual(days(50, 51, 52, 53, 54, 55, 90))).toBeUndefined();
    expect(usual(days(50, 51, 52, 53, 54, 55, 200, 90))).toBe(53);
    expect(usual(days(50, 51, 52, 53, 54, 55, 56, 57, 90))).toBe(53.5);
    expect(usual([])).toBeUndefined();
  });
  it('forgets days more than four weeks before the latest', () => {
    const old = Array.from({ length: 10 }, (_, i) => ({ at: new Date(2026, 7, i + 1).getTime(), value: 80 }));
    expect(usual([...old, { at: at(20), value: 50 }])).toBeUndefined();
  });
});

describe('nights', () => {
  it('adds up the stages, takes time awake out and dates the night by its morning', () => {
    const [only, ...rest] = night(slept('in-bed', at(4, 22, 30), at(5, 7)), slept('light', at(4, 23), at(5, 1)), slept('deep', at(5, 1), at(5, 2)),
      slept('awake', at(5, 2), at(5, 2, 20)), slept('rem', at(5, 2, 20), at(5, 4)), slept('light', at(5, 4), at(5, 6, 30)));
    expect(rest).toEqual([]);
    expect(only).toEqual({ at: at(5), start: at(4, 23), end: at(5, 6, 30), asleep: 7.5 * HOUR - 20 * MINUTE, other: 0, inBed: 8.5 * HOUR, source: 'Watch',
      stages: { light: 4.5 * HOUR, deep: HOUR, rem: 100 * MINUTE, awake: 20 * MINUTE } });
  });
  it('takes a night from one source and never adds sources up', () => {
    const [both] = night(slept('asleep', at(4, 22), at(5, 8), OTHER), slept('light', at(4, 23), at(5, 5)), slept('deep', at(5, 5), at(5, 6)));
    expect(both).toMatchObject({ source: 'Watch', asleep: 7 * HOUR });
    const [plain] = night(slept('asleep', at(4, 22), at(5, 6), OTHER), slept('asleep', at(4, 23), at(5, 5), PHONE));
    expect(plain).toMatchObject({ source: 'Sleepy', asleep: 8 * HOUR });
    expect(plain).not.toHaveProperty('stages');
  });
  it('does not call time in bed sleep', () => {
    const [bed] = night(slept('in-bed', at(4, 23), at(5, 7), PHONE));
    expect(bed).toMatchObject({ at: at(5), inBed: 8 * HOUR, start: at(4, 23), end: at(5, 7) }); expect(bed).not.toHaveProperty('asleep');
  });
  it('counts overlapping records of one source once and leaves stages out when they do not add up', () => {
    const [twice] = night(slept('light', at(5, 0), at(5, 4)), slept('light', at(5, 2), at(5, 6)), slept('deep', at(5, 1), at(5, 2)));
    expect(twice).toMatchObject({ asleep: 6 * HOUR, stages: { light: 5 * HOUR, deep: HOUR, rem: 0 } });
    expect(night(slept('asleep', at(5, 0), at(5, 4)), slept('deep', at(5, 4), at(5, 5)))[0]).not.toHaveProperty('stages');
  });
  it.each([['after', [3, 10, 14, 15]], ['before', [3, 10, 0, 1]]] as const)('adds a second sleep %s the main one on the same day', (_when, [from, to, napFrom, napTo]) => {
    const [day, ...rest] = night(slept('asleep', at(5, from + 1), at(5, to)), slept('asleep', at(5, napFrom), at(5, napTo)));
    expect(rest).toEqual([]);
    expect(day).toMatchObject({ start: at(5, 4), end: at(5, 10), asleep: 7 * HOUR, other: HOUR });
  });
  it('knows when someone got up after a night in two parts, and that a nap is not a night', () => {
    const first = slept('asleep', at(5, -1), at(5, 3));
    expect(night(first, slept('asleep', at(5, 6), at(5, 8)))).toMatchObject([{ end: at(5, 3), up: at(5, 8), asleep: 6 * HOUR }]);
    expect(night(first, slept('asleep', at(5, 14), at(5, 15)))[0].up).toBeUndefined();
    expect(night(slept('asleep', at(5, -1), at(5, 1)), slept('asleep', at(5, 4), at(5, 8)))[0]).toMatchObject({ end: at(5, 8) });
  });
  it('adds up three sleeps in one day whichever comes first', () => {
    const [day] = night(slept('asleep', at(5, 0), at(5, 1)), slept('asleep', at(5, 4), at(5, 10)), slept('asleep', at(5, 14), at(5, 15)));
    expect(day).toMatchObject({ start: at(5, 4), asleep: 8 * HOUR, other: 2 * HOUR });
  });
  it('keeps a day sleeper’s sleep whole and leaves out a night that ended before the days read', () => {
    expect(nights({ sleep: [slept('asleep', at(5, 14), at(5, 21))], from: at(5) })).toMatchObject([{ at: at(5), asleep: 7 * HOUR }]);
    expect(nights({ sleep: [slept('asleep', at(4, 1), at(4, 8))], from: at(5) })).toEqual([]);
  });
});

describe('cardio', () => {
  const workout = (id: string, kind: HealthWorkout['kind'], start: number, minutes: number, more: Partial<HealthWorkout> = {}): HealthWorkout => ({ id, kind, start, end: start + minutes * MINUTE, seconds: minutes * 60, ...WATCH, ...more });
  const strava = { source: 'Strava', app: 'com.strava' };
  it('counts a run saved by two apps once, as the fuller record, and leaves lifting out', () => {
    const sessions = cardioSessions({ workouts: [workout('copy', 'run', at(6, 8, 1), 31, strava), workout('run', 'run', at(6, 8), 30, { metres: 5000, heartRate: 150 }),
      workout('lift', 'strength', at(6, 18), 60), workout('ride', 'ride', at(7, 8), 45, strava)] });
    expect(sessions.map(session => session.id)).toEqual(['ride', 'run']);
  });
  it('keeps two sessions of one app, and two that only touch', () => {
    expect(cardioSessions({ workouts: [workout('a', 'run', at(6, 8), 30), workout('b', 'walk', at(6, 8), 30), workout('c', 'ride', at(6, 8, 25), 30, strava)] })).toHaveLength(3);
  });
  it('adds up the minutes since the week began', () => {
    // 8 October 2026 is a Thursday.
    const sessions = cardioSessions({ workouts: [workout('now', 'run', at(8, 8), 30), workout('same', 'ride', at(6, 8), 45), workout('before', 'run', at(1, 8), 60)] });
    expect(cardioMinutesThisWeek(sessions, at(8, 12))).toBe(75);
  });
});

it('adds up today’s mindful minutes and says nothing without any', () => {
  const mindful = [{ start: at(8, 7), end: at(8, 7, 10), ...WATCH }, { start: at(8, 7, 5), end: at(8, 7, 15), ...OTHER }];
  expect(mindfulMinutesToday({ mindful }, at(8, 12))).toBe(15); expect(mindfulMinutesToday({ mindful }, at(9, 12))).toBeUndefined();
});
