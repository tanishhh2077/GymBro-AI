import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark, PoseResult } from '@/types';
import { depthAtTime, recognizeExercise, squatTrace } from './formCheck';
import { findSquatReps } from './repFindings';

type Joints = Record<number, readonly [number, number]>;
const both = (i: number, p: readonly [number, number]): Joints => ({ [i]: p, [i + 1]: p });
function video(seconds: number, body: (time: number) => Joints, visibility = .95): PoseResult {
  const frames = Array.from({ length: seconds * 30 }, (_, index) => {
    const landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .2 }));
    for (const [i, [x, y]] of Object.entries(body(index / 30))) landmarks[Number(i)] = { x, y, z: 0, visibility };
    return { index, time: index / 30, landmarks, worldLandmarks: null };
  });
  return { frames, width: 1000, height: 1000, fps: 30, duration: seconds, delegate: 'CPU',
    coverage: { totalFrames: frames.length, framesWithPose: frames.length, detectionRate: 1, meanVisibility: .9 } };
}
/** 0 standing, 1 at the bottom, one repetition every two seconds. */
const beat = (t: number, deep = 1) => deep * (t < 1 || t > 11 ? 0 : (1 - Math.cos((t - 1) * Math.PI)) / 2);
function lower(down: number, lean: number): Joints {
  const knee = [.5 - .17 * down, .7] as const, hip = [.5 + .05 * down, .5 + .19 * down] as const;
  const tilt = lean * Math.PI / 180;
  return { ...both(11, [hip[0] - .25 * Math.sin(tilt), hip[1] - .25 * Math.cos(tilt)]), ...both(23, hip), ...both(25, knee), ...both(27, [.5, .9]) };
}
const hands = (joints: Joints, dx: number, dy: number): Joints => {
  const [x, y] = joints[11];
  return { ...joints, ...both(13, [x + dx / 2, y + dy / 2]), ...both(15, [x + dx, y + dy]) };
};
const squat = (t: number, deep = 1) => hands(lower(beat(t, deep), 30 * beat(t, deep)), .03, .04);
const deadlift = (t: number) => hands(lower(beat(t), 10 + 50 * beat(t)), 0, .24);
const bench = (t: number): Joints => ({ ...both(11, [.3, .6]), ...both(23, [.55, .6]), ...both(25, [.7, .5]), ...both(27, [.72, .75]),
  ...both(13, [.3, .5 + .08 * beat(t)]), ...both(15, [.3, .38 + .15 * beat(t)]) });

describe('naming the exercise', () => {
  it('names a squat, a deadlift and a bench press', () => {
    expect(recognizeExercise(video(12, t => squat(t)))).toBe('back-squat');
    expect(recognizeExercise(video(12, deadlift))).toBe('deadlift');
    expect(recognizeExercise(video(12, bench))).toBe('bench-press');
  });
  it('names a deadlift whose feet are behind the plates', () => {
    const pose = video(12, deadlift);
    for (const { landmarks } of pose.frames) for (const i of [27, 28]) landmarks![i] = { ...landmarks![i], visibility: .1 };
    expect(recognizeExercise(pose)).toBe('deadlift');
  });
  it('does not call it a squat when the torso never comes up', () => {
    expect(recognizeExercise(video(12, t => hands(lower(beat(t), 60), .03, .04)))).toBeNull();
  });
  it('stays silent when it cannot tell', () => {
    const standing = () => squat(0), pushUp = (t: number) => ({ ...bench(t), ...both(13, [.3, .7] as const), ...both(15, [.3, .8 + .1 * beat(t)] as const) });
    // Feet together between reps; from the front only the back knee shows the step.
    const lunge = (t: number) => ({ ...squat(t), 28: [.5 + .4 * beat(t), .9] as const });
    const frontLunge = (t: number) => ({ ...squat(t), 26: [.5, .7 + .16 * beat(t)] as const });
    const extension = (t: number) => ({ ...bench(t), ...both(13, [.3, .48] as const) });
    const carried = (t: number) => hands(lower(beat(t), 0), 0, .24);
    for (const body of [standing, pushUp, lunge, frontLunge, extension, carried]) expect(recognizeExercise(video(12, body))).toBeNull();
    expect(recognizeExercise(video(12, t => squat(t), .3))).toBeNull();
    expect(recognizeExercise({ ...video(1, standing), frames: [] })).toBeNull();
  });
});

describe('the squat the figure replays', () => {
  function trace(pose: PoseResult) {
    const found = findSquatReps(pose);
    if (found.status !== 'counted') throw new Error(found.reason);
    return squatTrace(pose, found.reps)!;
  }
  it('follows the video down and up', () => {
    const made = trace(video(12, t => squat(t)));
    expect(made.reps).toHaveLength(5);
    expect(depthAtTime(made, 0)).toBe(0);
    expect(depthAtTime(made, 2)).toBeGreaterThan(.8);
    expect(depthAtTime(made, 3)).toBeLessThan(.1);
    expect(depthAtTime(made, 20)).toBe(0);
    expect(made.depth.every(d => d >= 0 && d <= 1)).toBe(true);
  });
  it('shows a higher rep as higher', () => {
    const made = trace(video(12, t => squat(t, t > 5 && t < 7 ? .6 : 1)));
    expect(depthAtTime(made, 6)).toBeLessThan(depthAtTime(made, 4) - .2);
  });
  it('stands up between reps when the lifter walks nearer after the set', () => {
    const near = (t: number): Joints => {
      const size = t < 11.5 ? 1 : 1.4;
      return Object.fromEntries(Object.entries(squat(t)).map(([i, [x, y]]) => [i, [.5 + (x - .5) * size, .9 + (y - .9) * size] as const]));
    };
    const made = trace(video(15, near));
    expect(depthAtTime(made, 5)).toBeLessThan(.05);
    expect(depthAtTime(made, 14)).toBe(0);
  });
  it('keeps nothing but times and depths', () => {
    expect(Object.keys(trace(video(12, t => squat(t)))).sort()).toEqual(['depth', 'reps', 'seconds', 'version']);
  });
  it('has nothing to replay without a rep', () => expect(squatTrace(video(2, () => squat(0)), [])).toBeNull());
});
