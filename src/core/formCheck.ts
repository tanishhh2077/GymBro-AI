import type { NormalizedLandmark, PoseResult } from '@/types';
import { findLift } from './liftFindings';
import type { Rep } from './repFindings';

/**
 * A squat as the 3D figure replays it: how deep, moment by moment. It holds no picture, body position or file name.
 * Depth is 0 standing and 1 at the figure's own deepest pose.
 */
export interface SquatTrace { readonly version: 1; readonly seconds: readonly number[]; readonly depth: readonly number[]; readonly reps: readonly Rep[] }

/** The exercises the app can name from body tracking alone. */
export type RecognizedExercise = 'back-squat' | 'deadlift' | 'bench-press';

const P = {
  minVisibility: .5, minSeenShare: .6, minFrames: 15,
  /** Degrees the torso leans from upright: lying on a bench, and bent over at the bottom of a deadlift. */
  lying: 60, lyingShare: .8, bentOver: 35, upright: 45,
  /** Hips drop at least this share of a leg, or the lift is not a squat or a deadlift. */
  minHipDrop: .18,
  /** Hands this close to the shoulders hold a bar on the back or a weight at the chest, in torso lengths. */
  handsAtShoulders: .55,
  /** Elbows this straight are hanging arms. */
  hangingElbow: 145,
  /** Bar travel on a bench, in torso lengths. */
  minPressTravel: .25,
  /** The elbows travel too, unlike in a triceps extension, in torso lengths. */
  minElbowTravel: .15,
  /** At the bottom of a lunge the feet are this far apart, or one knee this much lower than the other, in leg lengths. */
  maxStep: .6, maxKneeGap: .2,
} as const;
/** The figure's hips sink this far, as a share of their standing height above the ankles, at its deepest pose. */
const FIGURE_DROP = .55;
const SMOOTH_SECONDS = .1;
/** Hips back at this share of standing height end the last rep. */
const STOOD_UP = .97;

type Point = readonly [x: number, y: number];
const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function at(values: readonly number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
}
function bend(a: Point, b: Point, c: Point): number {
  const cosine = ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (apart(a, b) * apart(c, b));
  return Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
}

interface Shape { lean: number; torso: number; leg: number; hips: number; step: number; kneeGap: number; handDrop: number; elbowDrop: number; elbow: number }
/** One frame as a few distances in pixels, or null when a joint it needs is hidden. Arms come from the clearer side. */
function shapeOf(marks: readonly NormalizedLandmark[] | null, width: number, height: number): Shape | null {
  if (!marks) return null;
  const seen = (i: number) => marks[i]?.visibility ?? 0, place = (i: number): Point => [marks[i].x * width, marks[i].y * height];
  const arm = Math.min(seen(13), seen(15)) >= Math.min(seen(14), seen(16)) ? [11, 13, 15] : [12, 14, 16];
  const leg = Math.min(seen(25), seen(27)) >= Math.min(seen(26), seen(28)) ? [23, 25, 27] : [24, 26, 28];
  if ([...arm, ...leg].some(i => !(seen(i) >= P.minVisibility))) return null;
  const shoulders = middle(place(11), place(12)), hips = middle(place(23), place(24)), torso = apart(shoulders, hips);
  const [hip, knee, ankle] = leg.map(place), [shoulder, elbow, wrist] = arm.map(place);
  const shape = { lean: Math.atan2(Math.abs(shoulders[0] - hips[0]), hips[1] - shoulders[1]) * 180 / Math.PI, torso, leg: apart(hip, knee) + apart(knee, ankle),
    hips: ankle[1] - hip[1], step: apart(place(27), place(28)), kneeGap: Math.abs(place(25)[1] - place(26)[1]),
    handDrop: wrist[1] - shoulder[1], elbowDrop: elbow[1] - shoulder[1], elbow: bend(shoulder, elbow, wrist) };
  return torso > 0 && Object.values(shape).every(Number.isFinite) ? shape : null;
}

/**
 * Names a squat, a deadlift or a bench press from where the torso, hips and hands go, or null when it is unsure. These
 * are broad families: a front squat reads as a squat, and a Romanian deadlift as a deadlift, so people can change it.
 */
export function recognizeExercise(pose: Readonly<PoseResult>): RecognizedExercise | null {
  // Plates and benches often hide the feet. A set that could be counted without them names the lift too.
  return nameFromWholeBody(pose) ?? (['bench-press', 'deadlift'] as const).find(lift => findLift(pose, lift).status === 'counted') ?? null;
}
function nameFromWholeBody(pose: Readonly<PoseResult>): RecognizedExercise | null {
  const shapes = pose.frames.flatMap(f => shapeOf(f.landmarks, pose.width, pose.height) ?? []);
  if (shapes.length < P.minFrames || shapes.length < P.minSeenShare * pose.frames.length) return null;
  const torso = at(shapes.map(s => s.torso), .5), leg = at(shapes.map(s => s.leg), .9), hands = shapes.map(s => s.handDrop / torso);
  if (shapes.filter(s => s.lean >= P.lying).length >= P.lyingShare * shapes.length) {
    // On a push-up the hands stay below the shoulders; on a bench they move above them.
    const travel = (values: readonly number[]) => at(values, .95) - at(values, .05);
    return at(hands, .5) < 0 && travel(hands) >= P.minPressTravel && travel(shapes.map(s => s.elbowDrop / torso)) >= P.minElbowTravel ? 'bench-press' : null;
  }
  const heights = shapes.map(s => s.hips), low = at(heights, .15), drop = at(heights, .9) - low;
  if (drop < P.minHipDrop * leg) return null;
  const bottom = shapes.filter(s => s.hips <= low + .1 * drop), top = shapes.filter(s => s.hips >= low + .9 * drop);
  if (at(top.map(s => s.lean), .5) > P.upright) return null;
  if (at(bottom.map(s => s.step), .5) > P.maxStep * leg || at(bottom.map(s => s.kneeGap), .5) > P.maxKneeGap * leg) return null;
  if (shapes.filter(s => Math.abs(s.handDrop) <= P.handsAtShoulders * torso).length >= P.lyingShare * shapes.length) return 'back-squat';
  const hanging = at(shapes.map(s => s.elbow), .25) >= P.hangingElbow && at(hands, .1) > P.handsAtShoulders;
  return hanging && at(bottom.map(s => s.lean), .5) >= P.bentOver ? 'deadlift' : null;
}

/** The depth of a counted squat set. Short moments without tracking are joined by a straight line; longer ones refuse the count. */
export function squatTrace(pose: Readonly<PoseResult>, reps: readonly Rep[]): SquatTrace | null {
  if (!reps.length) return null;
  const from = reps[0].start, to = reps[reps.length - 1].end;
  const samples = pose.frames.flatMap(({ time, landmarks: l }) => {
    if (!l || time < from || time > to) return [];
    const height = ((l[27].y + l[28].y) - (l[23].y + l[24].y)) / 2;
    return Number.isFinite(height) ? [{ time, height }] : [];
  });
  // Standing height is taken afresh before each rep: a lifter who moves looks larger or smaller, not higher or lower.
  const standing = reps.map((rep, i) => {
    const before = samples.filter(s => s.time >= (i ? reps[i - 1].bottom : from) && s.time <= rep.bottom).map(s => s.height);
    return before.length ? at(before, .95) : 0;
  });
  if (standing.some(height => !(height > 0))) return null;
  // The set is over once the last rep is back up; what follows may be a walk to the rack or the phone.
  const last = reps.length - 1, over = samples.findIndex(s => s.time > reps[last].bottom && s.height >= STOOD_UP * standing[last]);
  const kept = over < 0 ? samples : samples.slice(0, over + 1);
  if (kept.length < 3) return null;
  const depth = kept.map(({ time }) => {
    const near = kept.filter(s => Math.abs(s.time - time) <= SMOOTH_SECONDS).map(s => s.height), rep = reps.findIndex(r => time <= r.bottom);
    return Math.max(0, Math.min(1, (1 - at(near, .5) / standing[rep < 0 ? last : rep]) / FIGURE_DROP));
  });
  return { version: 1, seconds: kept.map(s => s.time), depth, reps };
}

/** How deep the squat is at a moment of the video; standing before the first rep and after the last. */
export function depthAtTime({ seconds, depth }: SquatTrace, time: number): number {
  const last = seconds.length - 1;
  if (time < seconds[0] || time > seconds[last]) return 0;
  let low = 0, high = last;
  while (high - low > 1) { const mid = (low + high) >> 1; if (seconds[mid] <= time) low = mid; else high = mid; }
  const gap = seconds[high] - seconds[low];
  return gap > 0 ? depth[low] + (depth[high] - depth[low]) * (time - seconds[low]) / gap : depth[low];
}
