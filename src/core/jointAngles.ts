import type { NormalizedLandmark, PoseResult } from '@/types';
import type { ElbowMeasurement, ElbowSide, ElbowPoint } from './elbowAngles';
import { angleAt } from './math';

export const JOINT_NAMES = ['elbow', 'shoulder', 'hip', 'knee', 'ankle'] as const;
export type JointName = typeof JOINT_NAMES[number];
export type JointSide = ElbowSide;
export type JointMeasurement = ElbowMeasurement;
export const JOINT_TRIPLES = {
  left: { elbow: [11, 13, 15], shoulder: [13, 11, 23], hip: [11, 23, 25], knee: [23, 25, 27], ankle: [25, 27, 31] },
  right: { elbow: [12, 14, 16], shoulder: [14, 12, 24], hip: [12, 24, 26], knee: [24, 26, 28], ankle: [26, 28, 32] },
} as const;
const SIDE_INDICES = { left: [11, 13, 15, 23, 25, 27, 31], right: [12, 14, 16, 24, 26, 28, 32] };
export interface JointSample {
  frameIndex: number;
  time: number;
  angles: Record<JointName, JointMeasurement>;
}
export interface JointSeries {
  version: 'body-angles-2d-v1';
  coordinateSystem: 'image-pixels';
  unit: 'degrees';
  side: JointSide;
  sideSelection: 'auto:max-median-visibility' | 'explicit';
  sideScores: Record<JointSide, number | null>;
  minVisibility: number;
  width: number;
  height: number;
  duration: number;
  targetFps: number;
  samples: JointSample[];
}
const roundoff = (a: number, b: number) => 4 * Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b));
function validateDimensions(width: number, height: number, cutoff: number) {
  if (!Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0 ||
      !Number.isFinite(cutoff) || cutoff < 0 || cutoff > 1) throw new RangeError('Invalid pose dimensions or visibility cutoff.');
}

/** Same checks, order and pixel geometry as elbowAngles.ts. z is never used. */
export function measureJoint(landmarks: readonly NormalizedLandmark[] | null, joint: JointName, side: JointSide,
  dimensions: Pick<PoseResult, 'width' | 'height'>, cutoff = .5): JointMeasurement {
  validateDimensions(dimensions.width, dimensions.height, cutoff);
  if (!JOINT_NAMES.includes(joint) || (side !== 'left' && side !== 'right')) throw new RangeError('Unknown joint or body side.');
  if (!landmarks) return { degrees: null, reason: 'no-pose' };
  const points = JOINT_TRIPLES[side][joint].map(i => landmarks[i]);
  for (const point of points) {
    if (!point) return { degrees: null, reason: 'missing-joint' };
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return { degrees: null, reason: 'invalid-coordinate' };
    if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return { degrees: null, reason: 'outside-image' };
    if (typeof point.visibility !== 'number' || !Number.isFinite(point.visibility) || point.visibility < 0 || point.visibility > 1)
      return { degrees: null, reason: 'unknown-visibility' };
    if (point.visibility < cutoff) return { degrees: null, reason: 'low-visibility' };
  }
  const pixels = points.map(p => ({ x: p.x * dimensions.width, y: p.y * dimensions.height, z: 0 }));
  const degrees = angleAt(pixels[0], pixels[1], pixels[2]);
  return Number.isFinite(degrees) ? { degrees, reason: null } : { degrees: null, reason: 'degenerate-geometry' };
}
function sideScore(pose: Readonly<PoseResult>, side: JointSide): number | null {
  const values: number[] = [];
  for (const frame of pose.frames) for (const index of SIDE_INDICES[side]) {
    const v = frame.landmarks?.[index]?.visibility;
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1) values.push(v);
  }
  values.sort((a, b) => a - b);
  if (!values.length) return null;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

/** One clip-wide side, selected exactly like Python body_angles.py. */
export function measureJointAngles(pose: Readonly<PoseResult>, side: JointSide | 'auto' = 'auto', minVisibility = .5): JointSeries {
  validateDimensions(pose.width, pose.height, minVisibility);
  if (!['auto', 'left', 'right'].includes(side) || !Number.isFinite(pose.duration) || pose.duration <= 0 ||
      !Number.isFinite(pose.fps) || pose.fps <= 0 || !Number.isFinite(2 / pose.fps) || !Array.isArray(pose.frames))
    throw new RangeError('Invalid pose duration, sampling target or body side.');
  const sideScores = { left: sideScore(pose, 'left'), right: sideScore(pose, 'right') };
  const chosen = side === 'auto' ? (sideScores.right !== null && (sideScores.left === null || sideScores.right > sideScores.left) ? 'right' : 'left') : side;
  let previousTime = -1; let previousIndex = -1;
  const samples = pose.frames.map(frame => {
    if (!Number.isFinite(frame.time) || frame.time < 0 || frame.time > pose.duration || frame.time <= previousTime ||
        !Number.isSafeInteger(frame.index) || frame.index <= previousIndex) throw new RangeError('Pose observations require ordered, unique media times and observation indices.');
    previousTime = frame.time; previousIndex = frame.index;
    return { frameIndex: frame.index, time: frame.time,
      angles: Object.fromEntries(JOINT_NAMES.map(j => [j, measureJoint(frame.landmarks, j, chosen, pose, minVisibility)])) as Record<JointName, JointMeasurement> };
  });
  return { version: 'body-angles-2d-v1', coordinateSystem: 'image-pixels', unit: 'degrees', side: chosen,
    sideSelection: side === 'auto' ? 'auto:max-median-visibility' : 'explicit', sideScores, minVisibility,
    width: pose.width, height: pose.height, duration: pose.duration, targetFps: pose.fps, samples };
}
function lowerBound(samples: readonly JointSample[], time: number): number {
  let lo = 0; let hi = samples.length;
  while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (samples[mid].time < time) lo = mid + 1; else hi = mid; }
  return lo;
}
const validQuery = (s: JointSeries, t: number) => Number.isFinite(t) && t >= 0 && t <= s.duration;
export function nearestJointSample(series: JointSeries, time: number): JointSample | null {
  if (!validQuery(series, time)) return null;
  const i = lowerBound(series.samples, time), before = series.samples[i - 1], after = series.samples[i];
  const sample = before && (!after || time - before.time <= after.time - time + roundoff(time, after.time)) ? before : after;
  return sample && Math.abs(time - sample.time) <= 1 / series.targetFps + roundoff(time, sample.time) ? sample : null;
}
export function adjacentJointSample(series: JointSeries, joint: JointName, time: number, direction: 'previous' | 'next'): JointSample | null {
  if (!validQuery(series, time)) return null;
  const step = direction === 'next' ? 1 : -1;
  for (let i = lowerBound(series.samples, time) - (step === -1 ? 1 : 0); i >= 0 && i < series.samples.length; i += step) {
    const s = series.samples[i];
    if ((s.time - time) * step > roundoff(time, s.time) && s.angles[joint].degrees !== null) return s;
  }
  return null;
}
/** Raw observations only; missing samples and long time gaps break the line. */
export function jointSegments(series: JointSeries, joint: JointName): ElbowPoint[][] {
  const segments: ElbowPoint[][] = []; let current: ElbowPoint[] | null = null;
  for (const s of series.samples) {
    const degrees = s.angles[joint].degrees;
    if (degrees === null) { current = null; continue; }
    const last = current?.[current.length - 1];
    if (!current || (last && s.time - last.time > 2 / series.targetFps + roundoff(s.time, last.time))) { current = []; segments.push(current); }
    current.push({ time: s.time, degrees });
  }
  return segments;
}
