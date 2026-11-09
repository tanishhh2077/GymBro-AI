// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark, PoseResult } from '@/types';
import { measureElbows, type ElbowMeasurement, type ElbowSide } from './elbowAngles';

// Training-serving parity: the offline Python features (ml/gymbro_ml/features)
// must compute the same elbow measurement as the app. Both test suites read this
// one hand-derived fixture, so a change on either side that alters a reason or
// an angle fails here or in ml/tests/features/test_golden.py.
type RawLandmark = [number | null, number | null, number, number | null];
interface Expected { degrees: number | null; reason: string | null; note: string }
interface Golden {
  format: string;
  version: number;
  minVisibility: number;
  trace: {
    width: number; height: number; duration: number; targetFps: number;
    frames: { index: number; time: number; landmarks: RawLandmark[] | null }[];
  };
  expected: { index: number; left: Expected; right: Expected }[];
  directCases: { name: string; side: ElbowSide; landmarks: RawLandmark[]; expected: Expected }[];
  directWidth: number;
  directHeight: number;
}

const golden = JSON.parse(readFileSync(
  new URL('../../ml/fixtures/golden/elbow-parity-v1.json', import.meta.url), 'utf8')) as Golden;
const TOLERANCE = 1e-9;

// JSON null visibility becomes an absent property, as MediaPipe leaves it; a
// null coordinate is passed through so the app's own finiteness check sees it.
function toLandmarks(raw: RawLandmark[]): NormalizedLandmark[] {
  return raw.map(([x, y, z, visibility]) => ({
    x: x as number, y: y as number, z,
    ...(visibility === null ? {} : { visibility }),
  }));
}

function pose(frames: PoseResult['frames'], width: number, height: number,
  duration: number, fps: number): PoseResult {
  return {
    frames, fps, duration, width, height, delegate: 'CPU',
    coverage: { totalFrames: frames.length, framesWithPose: 0, detectionRate: 0, meanVisibility: 0 },
  };
}

function expectMatch(got: ElbowMeasurement, want: Expected) {
  expect(got.reason, want.note).toBe(want.reason);
  if (want.degrees === null) expect(got.degrees, want.note).toBeNull();
  else expect(Math.abs((got.degrees ?? Number.NaN) - want.degrees), want.note).toBeLessThanOrEqual(TOLERANCE);
}

describe('elbow parity golden shared with ml/', () => {
  it('reads the expected fixture version', () => {
    expect([golden.format, golden.version]).toEqual(['gymbro.golden.elbow-parity', 1]);
    expect(golden.trace.width).not.toBe(golden.trace.height);
  });

  it('reproduces every per-frame reason and angle', () => {
    const { trace } = golden;
    const series = measureElbows(pose(
      trace.frames.map((f) => ({
        index: f.index, time: f.time,
        landmarks: f.landmarks && toLandmarks(f.landmarks), worldLandmarks: null,
      })),
      trace.width, trace.height, trace.duration, trace.targetFps,
    ), golden.minVisibility);
    expect(series.samples).toHaveLength(golden.expected.length);
    series.samples.forEach((sample, i) => {
      const want = golden.expected[i];
      expect(sample.frameIndex).toBe(want.index);
      expectMatch(sample.left, want.left);
      expectMatch(sample.right, want.right);
    });
  });

  it.each(golden.directCases.map((c) => [c.name, c] as const))('matches direct case: %s', (_name, c) => {
    const series = measureElbows(pose(
      [{ index: 0, time: 0, landmarks: toLandmarks(c.landmarks), worldLandmarks: null }],
      golden.directWidth, golden.directHeight, 1, 30,
    ), golden.minVisibility);
    expectMatch(series.samples[0][c.side], c.expected);
  });
});
