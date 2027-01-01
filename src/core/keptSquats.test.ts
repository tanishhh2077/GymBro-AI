import { expect, it } from 'vitest';
import type { SquatTrace } from './formCheck';
import { byDay, deepestSquat, depthAt, differenceText, MOST_SQUATS, parseSquats, pastOf, squatNumbers, writeSquats, type KeptSquat } from './keptSquats';

const today = new Date(2027, 0, 6, 12).getTime();
/** Standing, down, up and standing again, ten pictures a second. */
function squat(id: string, on: string, peak: number, down: number, up: number, load?: number): KeptSquat {
  const seconds: number[] = [], depth: number[] = [], steps = Math.round((down + up) * 10);
  for (let i = -5; i <= steps + 5; i++) { const t = i / 10; seconds.push(Math.round((t - down) * 1000) / 1000); depth.push(t <= 0 || t >= down + up ? 0 : peak * (t <= down ? t / down : (down + up - t) / up)); }
  return { id, on, seconds, depth, ...(load ? { load: { weight: load, unit: 'kg' } } : {}) };
}
it('keeps the deepest squat of a video, counted from its bottom', () => {
  const trace: SquatTrace = { version: 1, seconds: [0, 1, 2, 3, 4, 5, 6], depth: [0, .5, 0, .4, .91234, .3, 0], reps: [{ start: 0, bottom: 1, end: 2 }, { start: 2, bottom: 4, end: 6 }] };
  expect(deepestSquat(trace)).toEqual({ seconds: [-2, -1, 0, 1, 2], depth: [0, .4, .912, .3, 0] });
  expect(deepestSquat({ ...trace, reps: [] })).toBeNull();
  expect(deepestSquat({ ...trace, depth: trace.depth.map(() => NaN) })).toBeNull();
});
it('reads the depth between pictures and waits at the top outside them', () => {
  const moves = { seconds: [-1, 0, 2], depth: [0, .8, .1] };
  expect([-5, -1, -.5, 0, 1, 9].map(time => Math.round(depthAt(moves, time) * 100) / 100)).toEqual([0, 0, .4, .8, .45, .1]);
});
it('leaves the standing still out of the times', () => {
  const { depth, down, up } = squatNumbers(squat('a', '2026-10-03', .8, 2, 1));
  expect(depth).toBe(.8); expect(Math.abs(down - 1.8)).toBeLessThan(.11); expect(Math.abs(up - .9)).toBeLessThan(.11);
});
it('starts with the squat closest to three months before', () => {
  const ones = ['2026-12-30', '2026-10-09', '2026-08-01', '2025-01-01'].map(on => squat(on, on, .8, 1, 1));
  expect(pastOf({ on: '2027-01-06' }, ones)?.id).toBe('2026-10-09');
  expect(pastOf({ on: '2027-01-06' }, [])).toBeUndefined();
});
it('puts the one added last first within a day', () => {
  const ones = [squat('a', '2027-01-06', .8, 1, 1), squat('b', '2027-01-06', .9, 1, 1), squat('old', '2026-01-06', .9, 1, 1)];
  expect(byDay(ones).map(item => item.id)).toEqual(['b', 'a', 'old']);
});
it('says what differs and passes over what a camera could cause', () => {
  const then = squat('a', '2026-10-03', .6, 1, 1, 80);
  expect(differenceText(then, squat('b', '2027-01-06', .9, 2, 1, 100), today)).toBe('20 kg heavier, deeper and slower on the way down than on Oct 3.');
  expect(differenceText(then, squat('b', '2027-01-06', .6, 2, 2, 80), today)).toBe('Slower both ways than on Oct 3.');
  expect(differenceText(then, squat('b', '2027-01-06', .62, 1.1, 1), today)).toBe('About the same as on Oct 3.');
  expect(differenceText(then, squat('b', '2026-10-03', .3, 1, 1, 80), today)).toBe('Shallower than the other one.');
});
it('reads back what it wrote, and refuses anything else', () => {
  const ones = [squat('a', '2026-10-03', .6, 1, 1, 80), squat('b', '2027-01-06', .9, 2, 1)], one = ones[1];
  expect(parseSquats(writeSquats(ones))).toEqual(ones);
  for (const bad of [[one, one], [{ ...one, on: '2027-02-31' }], [{ ...one, id: '' }], [{ ...one, depth: one.depth.slice(1) }], [{ ...one, depth: one.depth.map(() => 2) }],
    [{ ...one, seconds: [...one.seconds].reverse() }], [{ ...one, load: { weight: 5, unit: 'stone' } }], Array.from({ length: MOST_SQUATS + 1 }, (_, i) => ({ ...one, id: `${i}` }))])
    expect(() => parseSquats(JSON.stringify({ version: 1, squats: bad }))).toThrow('could not be read');
  for (const raw of ['', 'null', '[]', '{"version":2,"squats":[]}']) expect(() => parseSquats(raw)).toThrow('could not be read');
});
