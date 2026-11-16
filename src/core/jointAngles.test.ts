// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PoseResult, NormalizedLandmark } from '@/types';
import { JOINT_NAMES, measureJointAngles, measureJoint, jointSegments, nearestJointSample, adjacentJointSample } from './jointAngles';
import type { JointName } from './jointAngles';

type Raw = [number | null, number | null, number, number | null] | null;
const golden = JSON.parse(readFileSync(new URL('../../ml/fixtures/app/body-angles-golden.json', import.meta.url), 'utf8'));
const landmarks = (raw: Raw[] | null) => raw && raw.map(p => p && ({ x: p[0], y: p[1], z: p[2], visibility: p[3] ?? undefined })) as NormalizedLandmark[] | null;
function pose(): PoseResult {
  return { ...golden.trace, fps: golden.trace.targetFps, delegate: 'CPU',
    coverage: { totalFrames: 4, framesWithPose: 3, detectionRate: .75, meanVisibility: .8 },
    frames: golden.trace.frames.map((f: { index: number; time: number; landmarks: Raw[] | null }) => ({ ...f, landmarks: landmarks(f.landmarks), worldLandmarks: null })) };
}

describe('generic joint angles', () => {
  it('matches hand-derived Python shared values and selects the higher median side', () => {
    const series = measureJointAngles(pose());
    expect(series.side).toBe('right');
    series.samples.forEach((s, i) => JOINT_NAMES.forEach((j, k) => {
      const want = golden.expectedValues[i][k];
      if (want === null) expect(s.angles[j].degrees).toBeNull();
      else expect(Math.abs(s.angles[j].degrees! - want)).toBeLessThanOrEqual(1e-9);
    }));
  });
  it.each<{ name: string; joint: JointName; side: 'left' | 'right'; landmarks: Raw[] | null; expected: { degrees: number | null; reason: string | null } }>(golden.directCases)('preserves angle and reason: $name', (c) => {
    const got = measureJoint(landmarks(c.landmarks), c.joint as JointName, c.side, { width: 1000, height: 500 }, .5);
    expect(got.reason).toBe(c.expected.reason);
    if (c.expected.degrees === null) expect(got.degrees).toBeNull();
    else expect(Math.abs(got.degrees! - c.expected.degrees)).toBeLessThanOrEqual(1e-9);
  });
  it('chooses left on ties or no evidence and supports an explicit side', () => {
    const p = pose(); p.frames = p.frames.filter(f => f.landmarks);
    for (const f of p.frames) for (const point of f.landmarks!) point.visibility = .8;
    expect(measureJointAngles(p).side).toBe('left');
    expect(measureJointAngles(pose(), 'left').side).toBe('left');
    p.frames = [{ index: 0, time: 0, landmarks: null, worldLandmarks: null }];
    expect(measureJointAngles(p).side).toBe('left');
  });
  it('leaves gaps, rejects distant queries and navigates only usable observations', () => {
    const series = measureJointAngles(pose());
    expect(jointSegments(series, 'knee').map(s => s.length)).toEqual([1, 1]);
    expect(nearestJointSample(series, .03)?.angles.knee.reason).toBe('no-pose');
    expect(nearestJointSample(series, .2)).toBeNull();
    expect(adjacentJointSample(series, 'knee', 0, 'next')?.time).toBe(.4);
    expect(adjacentJointSample(series, 'knee', .4, 'previous')?.time).toBe(0);
  });
  it('rejects invalid dimensions, cutoff, order and body side', () => {
    expect(() => measureJointAngles({ ...pose(), width: 0 })).toThrow(RangeError);
    expect(() => measureJointAngles(pose(), 'auto', NaN)).toThrow(RangeError);
    expect(() => measureJointAngles(pose(), 'wrong' as 'auto')).toThrow(RangeError);
    const p = pose(); p.frames.reverse();
    expect(() => measureJointAngles(p)).toThrow(RangeError);
  });
});
