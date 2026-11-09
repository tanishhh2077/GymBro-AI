// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark, PoseFrame, PoseResult } from '@/types';
import {
  MAX_TRACE_FRAMES, POSE_TRACE_SOURCE, PoseTraceExportError, poseResultToTrace, traceToText,
  type PoseTraceJson,
} from './poseTraceExport';

// Cross-runtime proof: the text below must equal the committed golden byte for
// byte, and ml/tests/features/test_app_pose_trace.py checks that the strict
// Python reader accepts that same file and extracts the expected masks.
// To regenerate after an intended format change, run
//   GYMBRO_WRITE_TRACE_GOLDEN=1 npx vitest run src/core/poseTraceExport.test.ts
// then review the diff and rerun the Python test.
const GOLDEN = new URL('../../ml/fixtures/app/pose-trace-golden.json', import.meta.url);
// Synthetic test values: no person, no consent record. The exporter always
// labels output consented-private, so these IDs say plainly that this is a fixture.
const META = { recordingId: 'synthetic-app-golden-1', consentRef: 'synthetic-fixture-no-real-consent' };
const W = 1280;
const H = 720;

const px = (x: number, y: number, visibility?: number): NormalizedLandmark =>
  ({ x: x / W, y: y / H, z: -0.125, ...(visibility === undefined ? {} : { visibility }) });

/** 33 landmarks: filler at the image centre, the subject's left arm forming a
 * 90 degree pixel angle and the right arm barely visible. */
function landmarks(overrides: Record<number, NormalizedLandmark> = {}): NormalizedLandmark[] {
  const base: Record<number, NormalizedLandmark> = {
    11: px(550, 270, 0.9), 13: px(640, 360, 0.9), 15: px(730, 270, 0.9),
    12: px(850, 270, 0.2), 14: px(940, 360, 0.2), 16: px(1030, 270, 0.2),
    ...overrides,
  };
  return Array.from({ length: 33 }, (_, i) => base[i] ?? { x: 0.5, y: 0.5, z: 0, visibility: 0.9 });
}

const frame = (index: number, time: number, lm: NormalizedLandmark[] | null): PoseFrame =>
  ({ index, time, landmarks: lm, worldLandmarks: null });

function goldenPose(): PoseResult {
  return {
    width: W, height: H, duration: 0.2, fps: 30, delegate: 'GPU',
    coverage: { totalFrames: 4, framesWithPose: 3, detectionRate: 0.75, meanVisibility: 0.8 },
    frames: [
      frame(0, 0, landmarks()),
      frame(1, 1 / 30, null),
      frame(2, 2 / 30, landmarks({ 13: px(640, 360) })), // elbow visibility unknown
      frame(3, 0.1, landmarks({ 15: px(1296, 270, 0.9) })), // wrist x = 1.0125, just outside
    ],
  };
}

function expectReason(run: () => unknown, reason: string) {
  try {
    run();
  } catch (err) {
    expect(err).toBeInstanceOf(PoseTraceExportError);
    expect((err as PoseTraceExportError).reason).toBe(reason);
    return;
  }
  throw new Error(`expected PoseTraceExportError ${reason}`);
}

describe('poseResultToTrace', () => {
  it('matches the committed golden byte for byte', () => {
    const text = traceToText(poseResultToTrace(goldenPose(), META));
    if (process.env.GYMBRO_WRITE_TRACE_GOLDEN === '1') writeFileSync(GOLDEN, text, 'utf8');
    expect(text).toBe(readFileSync(GOLDEN, 'utf8'));
  });

  it('keeps observations, null poses and unknown visibility without adding run details', () => {
    const trace = poseResultToTrace(goldenPose(), { recordingId: '  synthetic-app-golden-1 ', consentRef: META.consentRef });
    expect(trace.recordingId).toBe('synthetic-app-golden-1');
    expect(trace.provenance).toEqual({ kind: 'consented-private', source: POSE_TRACE_SOURCE, consentRef: META.consentRef });
    expect([trace.width, trace.height, trace.duration, trace.targetFps]).toEqual([1280, 720, 0.2, 30]);
    expect(trace.frames.map((f) => [f.index, f.time])).toEqual([[0, 0], [1, 1 / 30], [2, 2 / 30], [3, 0.1]]);
    expect(trace.frames[1].landmarks).toBeNull();
    expect(trace.frames[2].landmarks?.[13]).toEqual([0.5, 0.5, -0.125, null]);
    expect(trace.frames[3].landmarks?.[15][0]).toBe(1.0125);
    const text = traceToText(trace);
    for (const absent of ['worldLandmarks', 'delegate', 'coverage', 'processingMs']) expect(text).not.toContain(absent);
  });

  it('names the pinned MediaPipe package version in the source', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as
      { dependencies: Record<string, string> };
    expect(POSE_TRACE_SOURCE).toContain(`MediaPipe Tasks Vision ${pkg.dependencies['@mediapipe/tasks-vision']}`);
  });

  it('is deterministic', () => {
    expect(traceToText(poseResultToTrace(goldenPose(), META))).toBe(traceToText(poseResultToTrace(goldenPose(), META)));
  });

  it.each([
    ['blank recording ID', { recordingId: '  ', consentRef: 'c' }],
    ['blank consent reference', { recordingId: 'r', consentRef: '' }],
  ])('refuses a %s', (_name, meta) => {
    expectReason(() => poseResultToTrace(goldenPose(), meta), 'invalid-meta');
  });

  const cases: [string, (p: PoseResult) => void, string][] = [
    ['fractional width', (p) => { p.width = 1280.5; }, 'invalid-dimensions'],
    ['zero height', (p) => { p.height = 0; }, 'invalid-dimensions'],
    ['zero duration', (p) => { p.duration = 0; }, 'invalid-timing'],
    ['non-finite fps', (p) => { p.fps = Number.POSITIVE_INFINITY; }, 'invalid-timing'],
    ['no frames', (p) => { p.frames = []; }, 'no-frames'],
    ['17 landmarks', (p) => { p.frames[0].landmarks = landmarks().slice(0, 17); }, 'invalid-landmarks'],
    ['NaN coordinate', (p) => { landmarksOf(p, 0)[11].x = Number.NaN; }, 'invalid-landmarks'],
    ['infinite depth', (p) => { landmarksOf(p, 0)[11].z = Number.NEGATIVE_INFINITY; }, 'invalid-landmarks'],
    ['visibility above 1', (p) => { landmarksOf(p, 0)[11].visibility = 1.2; }, 'invalid-landmarks'],
    ['negative visibility', (p) => { landmarksOf(p, 0)[11].visibility = -0.1; }, 'invalid-landmarks'],
    ['repeated index', (p) => { p.frames[1].index = 0; }, 'invalid-frame-order'],
    ['repeated time', (p) => { p.frames[2].time = 1 / 30; }, 'invalid-frame-order'],
    ['negative time', (p) => { p.frames[0].time = -0.01; }, 'invalid-frame-order'],
    ['time after the end', (p) => { p.frames[3].time = 0.25; }, 'invalid-frame-order'],
    ['fractional index', (p) => { p.frames[0].index = 0.5; }, 'invalid-frame-order'],
  ];
  it.each(cases)('refuses %s', (_name, mutate, reason) => {
    const pose = goldenPose();
    mutate(pose);
    expectReason(() => poseResultToTrace(pose, META), reason);
  });

  it('refuses more observations than processing can produce', () => {
    const pose = goldenPose();
    pose.duration = 120;
    pose.frames = Array.from({ length: MAX_TRACE_FRAMES + 1 }, (_, i) => frame(i, i / 30, null));
    expect(MAX_TRACE_FRAMES).toBe(1800); // 60 s x 30 observations per second
    expectReason(() => poseResultToTrace(pose, META), 'too-many-frames');
    pose.frames = pose.frames.slice(0, MAX_TRACE_FRAMES);
    expect(poseResultToTrace(pose, META).frames).toHaveLength(MAX_TRACE_FRAMES);
  });

  it('refuses to write a trace edited into an invalid state', () => {
    const trace: PoseTraceJson = poseResultToTrace(goldenPose(), META);
    trace.frames[2].landmarks![0][3] = 2;
    expectReason(() => traceToText(trace), 'invalid-landmarks');
    const unconsented = poseResultToTrace(goldenPose(), META);
    unconsented.provenance.consentRef = ' ';
    expectReason(() => traceToText(unconsented), 'invalid-meta');
  });
});

function landmarksOf(pose: PoseResult, i: number): NormalizedLandmark[] {
  const lm = pose.frames[i].landmarks;
  if (!lm) throw new Error('frame has no pose');
  return lm;
}
