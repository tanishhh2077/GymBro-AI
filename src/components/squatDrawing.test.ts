import { expect, it } from 'vitest';
import { kneeAngle, repDepth, squatPose, type Point } from './squatDrawing';

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

it('keeps limb lengths and the bar path fixed through the whole rep', () => {
  const standing = squatPose(0);
  for (let depth = 0; depth <= 1; depth += .05) {
    const pose = squatPose(depth);
    expect(distance(pose.ankle, pose.knee)).toBeCloseTo(distance(standing.ankle, standing.knee));
    expect(distance(pose.knee, pose.hip)).toBeCloseTo(distance(standing.knee, standing.hip));
    expect(distance(pose.hip, pose.shoulder)).toBeCloseTo(distance(standing.hip, standing.shoulder));
    expect(pose.bar.x).toBe(standing.bar.x);
  }
});

it('bends the knee steadily from nearly straight as depth increases', () => {
  const angles = [0, .25, .5, .75, 1].map(depth => kneeAngle(squatPose(depth)));
  expect(angles[0]).toBeCloseTo(168);
  expect(angles[4]).toBeCloseTo(58);
  expect([...angles].sort((a, b) => b - a)).toEqual(angles);
});

it('starts and ends the rep standing and reaches the bottom between', () => {
  expect(repDepth(0)).toBe(0);
  expect(repDepth(.5)).toBe(1);
  expect(repDepth(1)).toBe(0);
});

it('refuses a depth outside the drawing', () => {
  expect(() => squatPose(1.2)).toThrow(RangeError);
  expect(() => squatPose(Number.NaN)).toThrow(RangeError);
});
