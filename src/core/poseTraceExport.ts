import type { NormalizedLandmark, PoseResult } from '@/types';
import { M1_LIMITS } from './processingLimits';
import { TOTAL_LANDMARKS } from './landmarks';

/**
 * Converts a completed on-device pose result into a `gymbro.pose-trace` v1
 * document, the format the offline tooling in `ml/` reads strictly
 * (`ml/gymbro_ml/features/pose_trace.py`). Anything that reader would reject
 * is refused here with a typed reason, so the app never writes a file that
 * looks valid but cannot be used.
 *
 * Only what the offline features need is exported: frame index, media time
 * and the 33 normalized image landmarks with visibility. World landmarks are
 * left out because they are model estimates, not measurements, and no
 * feature uses them; the delegate, coverage summary and processing timing
 * describe this device's run rather than the observations, and they would
 * only enlarge the file. A frame without a detected pose stays `null`; it is
 * never filled with zeros.
 */

export const POSE_TRACE_FORMAT = 'gymbro.pose-trace';
export const POSE_TRACE_LAYOUT = 'mediapipe-pose-33';
/** Keep in step with the `@mediapipe/tasks-vision` pin in package.json. */
export const POSE_TRACE_SOURCE =
  'GymBro AI app pose export v1 (MediaPipe Tasks Vision 0.10.35, pose_landmarker_full)';
/**
 * The most observations one processed clip can hold under the app's limits
 * (longest accepted clip x requested observations per second), so an export
 * can never grow beyond what processing itself allows.
 */
export const MAX_TRACE_FRAMES = Math.ceil(M1_LIMITS.maxDurationSeconds * M1_LIMITS.targetFps);

export type PoseTraceExportReason =
  | 'invalid-meta' | 'invalid-dimensions' | 'invalid-timing' | 'no-frames'
  | 'too-many-frames' | 'invalid-frame-order' | 'invalid-landmarks';

export class PoseTraceExportError extends Error {
  readonly reason: PoseTraceExportReason;
  constructor(reason: PoseTraceExportReason, message: string) {
    super(message);
    this.name = 'PoseTraceExportError';
    this.reason = reason;
  }
}

export interface TraceMeta { recordingId: string; consentRef: string }

/** [x, y, z, visibility]; x and y are fractions of the image width/height,
 * z is the model's relative depth estimate, visibility is null when unknown. */
export type PoseTraceLandmark = [number, number, number, number | null];
export interface PoseTraceFrame { index: number; time: number; landmarks: PoseTraceLandmark[] | null }
export interface PoseTraceJson {
  format: typeof POSE_TRACE_FORMAT;
  version: 1;
  recordingId: string;
  landmarkLayout: typeof POSE_TRACE_LAYOUT;
  width: number;
  height: number;
  duration: number;
  targetFps: number;
  provenance: { kind: 'consented-private'; source: string; consentRef: string };
  frames: PoseTraceFrame[];
}

const fail = (reason: PoseTraceExportReason, message: string): never => {
  throw new PoseTraceExportError(reason, message);
};
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

function requiredText(value: unknown, name: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) fail('invalid-meta', `The ${name} must be a non-empty label.`);
  return text;
}

function exportLandmark(point: Readonly<NormalizedLandmark> | undefined, where: string): PoseTraceLandmark {
  if (!point || !finite(point.x) || !finite(point.y) || !finite(point.z)) {
    return fail('invalid-landmarks', `${where} needs finite x, y and z values.`);
  }
  // Coordinates slightly outside 0-1 are kept: MediaPipe reports joints just
  // past the frame edge, and the offline features mark them outside the image.
  const { visibility } = point;
  if (visibility === undefined || visibility === null) return [point.x, point.y, point.z, null];
  if (!finite(visibility) || visibility < 0 || visibility > 1) {
    return fail('invalid-landmarks', `${where} has visibility ${String(visibility)}; expected 0 to 1 or none.`);
  }
  return [point.x, point.y, point.z, visibility];
}

/** Check a trace against every rule the offline reader enforces. */
function validateTrace(trace: Readonly<PoseTraceJson>): void {
  if (trace.format !== POSE_TRACE_FORMAT || trace.version !== 1 || trace.landmarkLayout !== POSE_TRACE_LAYOUT) {
    fail('invalid-meta', 'Only gymbro.pose-trace version 1 with the 33-point MediaPipe layout can be written.');
  }
  requiredText(trace.recordingId, 'recording ID');
  if (trace.provenance?.kind !== 'consented-private' || !requiredText(trace.provenance.source, 'source') ||
      !requiredText(trace.provenance.consentRef, 'consent reference')) {
    fail('invalid-meta', 'The export must name its source and the consent record it relies on.');
  }
  if (!Number.isSafeInteger(trace.width) || trace.width <= 0 ||
      !Number.isSafeInteger(trace.height) || trace.height <= 0) {
    fail('invalid-dimensions', 'The video width and height must be positive whole numbers of pixels.');
  }
  if (!positive(trace.duration) || !positive(trace.targetFps)) {
    fail('invalid-timing', 'The video duration and sampling rate must be positive numbers.');
  }
  if (!Array.isArray(trace.frames) || trace.frames.length === 0) {
    fail('no-frames', 'The pose result has no observations to export.');
  }
  if (trace.frames.length > MAX_TRACE_FRAMES) {
    fail('too-many-frames', `The pose result has ${trace.frames.length} observations; at most ${MAX_TRACE_FRAMES} can be exported.`);
  }
  let previous: PoseTraceFrame | null = null;
  for (const frame of trace.frames) {
    if (!Number.isSafeInteger(frame.index) || frame.index < 0 || !finite(frame.time) ||
        frame.time < 0 || frame.time > trace.duration) {
      fail('invalid-frame-order', `Observation ${String(frame.index)} has an invalid index or a time outside the video.`);
    }
    if (previous && (frame.index <= previous.index || frame.time <= previous.time)) {
      fail('invalid-frame-order', `Observation ${frame.index} does not come strictly after observation ${previous.index}.`);
    }
    previous = frame;
    if (frame.landmarks === null) continue;
    if (!Array.isArray(frame.landmarks) || frame.landmarks.length !== TOTAL_LANDMARKS) {
      fail('invalid-landmarks', `Observation ${frame.index} must have ${TOTAL_LANDMARKS} landmarks or none.`);
    }
    frame.landmarks.forEach((p, i) => {
      if (!Array.isArray(p) || p.length !== 4) fail('invalid-landmarks', `Observation ${frame.index} landmark ${i} is malformed.`);
      exportLandmark({ x: p[0], y: p[1], z: p[2], ...(p[3] === null ? {} : { visibility: p[3] }) },
        `Observation ${frame.index} landmark ${i}`);
    });
  }
}

export function poseResultToTrace(pose: Readonly<PoseResult>, meta: TraceMeta): PoseTraceJson {
  const recordingId = requiredText(meta?.recordingId, 'recording ID');
  const consentRef = requiredText(meta?.consentRef, 'consent reference');
  if (!Array.isArray(pose.frames) || pose.frames.length === 0) {
    fail('no-frames', 'The pose result has no observations to export.');
  }
  // Checked before converting so an oversized result is refused without
  // building a large copy first.
  if (pose.frames.length > MAX_TRACE_FRAMES) {
    fail('too-many-frames', `The pose result has ${pose.frames.length} observations; at most ${MAX_TRACE_FRAMES} can be exported.`);
  }
  const trace: PoseTraceJson = {
    format: POSE_TRACE_FORMAT,
    version: 1,
    recordingId,
    landmarkLayout: POSE_TRACE_LAYOUT,
    width: pose.width,
    height: pose.height,
    duration: pose.duration,
    targetFps: pose.fps,
    provenance: { kind: 'consented-private', source: POSE_TRACE_SOURCE, consentRef },
    frames: pose.frames.map((frame) => {
      if (frame.landmarks !== null && (!Array.isArray(frame.landmarks) || frame.landmarks.length !== TOTAL_LANDMARKS)) {
        return fail('invalid-landmarks', `Observation ${String(frame.index)} must have ${TOTAL_LANDMARKS} landmarks or none.`);
      }
      return {
        index: frame.index,
        time: frame.time,
        landmarks: frame.landmarks === null ? null
          : frame.landmarks.map((p, i) => exportLandmark(p, `Observation ${frame.index} landmark ${i}`)),
      };
    }),
  };
  validateTrace(trace);
  return trace;
}

/**
 * Compact JSON with a fixed key order and a final newline, so the same pose
 * result always produces the same bytes. The trace is checked again here so
 * an object edited after conversion cannot be written in an invalid state.
 */
export function traceToText(trace: PoseTraceJson): string {
  validateTrace(trace);
  const ordered = {
    format: trace.format, version: trace.version, recordingId: trace.recordingId,
    landmarkLayout: trace.landmarkLayout, width: trace.width, height: trace.height,
    duration: trace.duration, targetFps: trace.targetFps,
    provenance: {
      kind: trace.provenance.kind, source: trace.provenance.source, consentRef: trace.provenance.consentRef,
    },
    frames: trace.frames.map((f) => ({
      index: f.index, time: f.time,
      landmarks: f.landmarks === null ? null : f.landmarks.map((p) => [p[0], p[1], p[2], p[3]]),
    })),
  };
  return `${JSON.stringify(ordered)}\n`;
}
