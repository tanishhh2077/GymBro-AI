import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark, PoseResult } from '@/types';
import { findLift, liftDepthAt, type Lift, type LiftFindings } from './liftFindings';

type Joints = Record<number, readonly [number, number]>;
const both = (i: number, p: readonly [number, number]): Joints => ({ [i]: p, [i + 1]: p });
/** Made-up body positions, 30 a second, with the jitter real tracking has. */
function video(seconds: number, body: (time: number) => Joints, hidden: (time: number) => boolean = () => false): PoseResult {
  let seed = 7;
  const jitter = () => { seed = seed * 16807 % 2147483647; return (seed / 2147483647 - .5) * .008; };
  const frames = Array.from({ length: Math.round(seconds * 30) }, (_, index) => {
    const time = index / 30, landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .2 }));
    for (const [i, [x, y]] of Object.entries(body(time))) landmarks[Number(i)] = { x: x + jitter(), y: y + jitter(), z: 0, visibility: .95 };
    return { index, time, landmarks: hidden(time) ? null : landmarks, worldLandmarks: null };
  });
  return { frames, width: 1000, height: 1000, fps: 30, duration: seconds, delegate: 'CPU',
    coverage: { totalFrames: frames.length, framesWithPose: frames.length, detectionRate: 1, meanVisibility: .9 } };
}
/** Joins [seconds, how far down] points with smooth moves. */
const path = (...points: Array<readonly [at: number, down: number]>) => (t: number) => {
  const next = points.findIndex(([at]) => at > t);
  if (next < 0) return points[points.length - 1][1];
  if (next === 0) return points[0][1];
  const [a, from] = points[next - 1], [b, to] = points[next], k = (t - a) / (b - a);
  return from + (to - from) * k * k * (3 - 2 * k);
};
type Path = (t: number) => number;
/** 0 standing with the weight, 1 with it on the floor. */
function deadlift(down: number, hands: 'hanging' | 'chest' = 'hanging'): Joints {
  const hip = [.5 + .08 * down, .5 + .12 * down] as const, tilt = (4 + 62 * down) * Math.PI / 180;
  const shoulder = [hip[0] - .25 * Math.sin(tilt), hip[1] - .25 * Math.cos(tilt)] as const, drop = hands === 'hanging' ? .24 : .04;
  return { ...both(11, shoulder), ...both(13, [shoulder[0], shoulder[1] + drop / 2]), ...both(15, [shoulder[0], shoulder[1] + drop]), ...both(23, hip), ...both(25, [.5 - .07 * down, .7]), ...both(27, [.5, .9]) };
}
/** 0 with straight arms, 1 with the bar on the chest. */
const bench = (down: number): Joints => ({ ...both(11, [.3, .6]), ...both(23, [.55, .6]), ...both(25, [.7, .5]), ...both(27, [.72, .75]),
  ...both(13, [.3 + .06 * down, .48 + .15 * down]), ...both(15, [.3 + .02 * down, .35 + .18 * down]) });
const standing = () => ({ ...both(11, [.3, .3] as const), ...both(23, [.3, .55] as const), ...both(13, [.3, .42] as const), ...both(15, [.3, .5] as const), ...both(25, [.3, .7] as const), ...both(27, [.3, .9] as const) });

/** `reps` from low to high and back, two seconds each way and one at either end. */
const pulls = (reps: number): Path => path([0, 1], ...Array.from({ length: reps }, (_, i) => [[1 + i * 4, 1], [2 + i * 4, 0], [3 + i * 4, 0], [4 + i * 4, 1]] as Array<[number, number]>).flat());
const presses = (reps: number): Path => path([0, 0], ...Array.from({ length: reps }, (_, i) => [[1 + i * 3, 0], [2 + i * 3, 1], [3 + i * 3, 0]] as Array<[number, number]>).flat());
const check = (lift: Lift, seconds: number, down: Path) => findLift(video(seconds, t => (lift === 'deadlift' ? deadlift : bench)(down(t))), lift);
function counted(found: LiftFindings) { if (found.status !== 'counted') throw new Error(`Refused: ${found.reason}`); return found; }
const refused = (found: LiftFindings) => found.status === 'not-counted' ? found.reason : `counted ${found.reps.length}`;

describe('counting deadlifts', () => {
  it('counts each time the weight comes up and goes back down', () => {
    for (const reps of [1, 3, 8]) expect(counted(check('deadlift', reps * 4 + 1, pulls(reps))).reps).toHaveLength(reps);
    const found = counted(check('deadlift', 13, pulls(3)));
    expect(found).toMatchObject({ movementLeftOut: false, stoodUpAgain: false, takeaways: [] });
    found.reps.forEach((rep, i) => expect(rep.bottom).toBeCloseTo(1.2 + i * 4, 0));
  });
  it('never counts the bend down to the bar', () => {
    const walkUp: Path = t => t < 3 ? path([0, 0], [1, 0], [2.5, 1])(t) : pulls(3)(t - 3);
    expect(counted(check('deadlift', 16, walkUp)).reps).toHaveLength(3);
  });
  it('asks about a last stand it cannot explain instead of counting it', () => {
    const walkOff: Path = t => t < 13 ? pulls(3)(t) : path([13, 1], [14, 0], [16, 0])(t);
    expect(counted(check('deadlift', 16, walkOff))).toMatchObject({ reps: { length: 3 }, stoodUpAgain: true });
    expect(refused(check('deadlift', 4, path([0, 1], [1, 1], [2, 0], [4, 0])))).toBe('bar-unknown');
  });
  it('cannot tell a stand without the weight before the last rep from a rep', () => {
    // A known limit of one camera, said under How this works: down to the bar, up without it, then three pulls.
    const standFirst: Path = t => t < 3 ? path([0, 0], [1, 0], [2.5, 1])(t) : pulls(4)(t - 3);
    expect(counted(check('deadlift', 20, standFirst)).reps).toHaveLength(4);
  });
  it('refuses a squat, rows and someone who never bends', () => {
    expect(refused(findLift(video(13, t => deadlift(pulls(3)(t), 'chest')), 'deadlift'))).toBe('not-standing');
    expect(refused(check('deadlift', 13, t => .45 + .55 * pulls(3)(t)))).toBe('not-standing');
    expect(refused(check('deadlift', 13, () => 0))).toBe('no-full-reps');
  });
});

describe('counting bench presses', () => {
  it('counts each time the bar comes down and goes back up', () => {
    for (const reps of [1, 4, 8]) expect(counted(check('bench-press', reps * 3 + 1, presses(reps))).reps).toHaveLength(reps);
  });
  it('counts from an angle, where the elbow seems to straighten at the bottom too', () => {
    const through = (d: number, [a, b, c]: readonly number[]) => a * (1 - d) * (1 - 2 * d) + b * 4 * d * (1 - d) + c * d * (2 * d - 1);
    const angled = (d: number): Joints => ({ ...bench(d), ...both(13, [through(d, [.3, .38, .36]), through(d, [.48, .56, .6])]), ...both(15, [through(d, [.3, .3, .42]), through(d, [.35, .45, .56])]) });
    expect(counted(findLift(video(13, t => angled(presses(4)(t))), 'bench-press')).reps).toHaveLength(4);
  });
  it('leaves out lifting the bar off the rack, and the one sitting up at the end', () => {
    const body = (t: number) => t < 2 ? bench(path([0, 1], [.5, 1], [1.5, 0])(t)) : t < 12 ? bench(presses(3)(t - 2)) : standing();
    expect(counted(findLift(video(13, body), 'bench-press')).reps).toHaveLength(3);
  });
  it.each([[.25, 'counted 4'], [.5, 'unclear-reps']] as const)('with one rep only %s as deep as the others answers %s', (deep, answer) => {
    // A known limit: the shallowest rep is lost among small movements, without a note.
    const found = check('bench-press', 16, t => t > 7 && t < 10 ? deep * presses(5)(t) : presses(5)(t));
    expect(refused(found)).toBe(answer);
    if (found.status === 'counted') expect(found.movementLeftOut).toBe(false);
  });
  it('refuses when it follows a spotter, or hands that stay below the shoulders', () => {
    expect(refused(findLift(video(13, standing), 'bench-press'))).toBe('not-lying');
    const pushUp = (t: number): Joints => { const b = bench(presses(4)(t)); return { ...b, ...both(13, [.3, 1.2 - b[13][1]]), ...both(15, [.3, 1.2 - b[15][1]]) }; };
    expect(findLift(video(13, pushUp), 'bench-press').status).toBe('not-counted');
  });
});

describe('both lifts', () => {
  it.each(['deadlift', 'bench-press'] as const)('refuses a %s with the lifter lost for a while, or hidden', lift => {
    const down = lift === 'deadlift' ? pulls(4) : presses(5), body = (t: number) => (lift === 'deadlift' ? deadlift : bench)(down(t));
    expect(refused(findLift(video(17, body, t => t > 6 && t < 8.2), lift))).toBe('tracking-gap');
    expect(refused(findLift(video(17, body, t => t > 5), lift))).toBe('body-hidden');
    const broken = video(17, body); broken.frames[4].time = NaN;
    expect(refused(findLift(broken, lift))).toBe('invalid-pose');
  });
  it('refuses when a rep in the middle is too small to be sure of', () => {
    expect(refused(check('deadlift', 13, t => t > 5 && t < 8 ? 1 - .45 * (1 - pulls(3)(t)) : pulls(3)(t)))).toBe('unclear-reps');
  });
  it('names a rep that took much longer, with its time', () => {
    const slow: Path = path([0, 0], [1, 0], [2, 1], [3, 0], [4, 0], [5, 1], [6, 0], [7, 0], [8, 1], [11, 0], [12, 0]);
    const { takeaways } = counted(check('bench-press', 12, slow));
    expect(takeaways).toMatchObject([{ kind: 'slower', rep: 3 }]);
    expect(takeaways[0].kind === 'slower' && takeaways[0].seconds / takeaways[0].usual).toBeCloseTo(3, 0);
    // A little slower is normal, and is not named.
    expect(counted(check('bench-press', 12, path([0, 0], [1, 0], [2, 1], [3, 0], [4, 0], [5, 1], [6, 0], [7, 0], [8, 1], [9.3, 0], [12, 0]))).takeaways).toEqual([]);
  });
  it('names a rep that stopped short, but not one the video cuts off', () => {
    const short: Path = path([0, 0], [1, 0], [2, 1], [3, 0], [4, 1], [5, .36], [6, 1], [7, 0], [8, 1], [9, 0], [10, 0]);
    expect(counted(check('bench-press', 10, short)).takeaways).toEqual([{ kind: 'short', rep: 2 }]);
    expect(counted(check('bench-press', 8.66, path([0, 0], [1, 0], [2, 1], [3, 0], [4, 1], [5, 0], [6, 1], [7, 0], [8, 1], [9, 0]))).takeaways).toEqual([]);
  });
  it('follows the bar, resting on the floor or at arm\u2019s length around the set', () => {
    const pull = counted(check('deadlift', 13, pulls(3))).trace, press = counted(check('bench-press', 10, presses(3))).trace;
    expect([0, 20].map(t => liftDepthAt(pull, t))).toEqual([1, 1]);
    expect([0, 20].map(t => liftDepthAt(press, t))).toEqual([0, 0]);
    expect(liftDepthAt(pull, 2.5)).toBeLessThan(.06); expect(liftDepthAt(pull, 5)).toBeGreaterThan(.94);
    expect(liftDepthAt(press, 2)).toBeGreaterThan(.85); expect(liftDepthAt(press, 1.5)).toBeCloseTo(.5, 0);
    // The figure never jumps into or out of the set.
    for (const trace of [pull, press]) for (const end of [0, trace.depth.length - 1]) expect(Math.abs(trace.depth[end] - trace.rest)).toBeLessThan(.09);
  });
});
