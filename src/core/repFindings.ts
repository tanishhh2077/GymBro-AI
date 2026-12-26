import type { NormalizedLandmark, PoseResult } from '@/types';
import type { AnalysisExercise } from './analysisExercises';
import { measureJointAngles, type JointSide } from './jointAngles';

/**
 * Squat repetitions and depth differences, or an explicit refusal.
 *
 * The rule detector follows `relative-state-machine` v2 (ml/). On its own it
 * returns wrong totals when the legs are hidden, so it runs on two signals that
 * fail differently, the knee angle and the height of the hip above the ankle, and
 * a total is given only when both find the same repetitions. Thresholds were set
 * on 70 internet squat clips; they are engineering choices, not standards.
 */
export const REP_FINDINGS_VERSION = 'squat-rep-findings-v1';
export const REP_FINDINGS_PARAMS = {
  // From ml/configs/baselines/relative-state-machine-v2.json, except bottom (.3 there) and
  // ascend (.4 there): one deep repetition stretches the range, and the original values then
  // skip every clearly shallower one, in both signals at once. Its separate descend level is
  // gone, so a dip that never became a repetition is noticed instead of skipped.
  lowPercentile: 5, highPercentile: 95, minObservedSamples: 8, minKneeRange: 25,
  top: .75, bottom: .5, ascend: .6,
  maxGapSeconds: .5, minRepSeconds: .4, maxRepSeconds: 15,
  // Hip height is in leg lengths; this is the knee's 25 of 180 degrees as a share.
  minHipRange: 25 / 180,
  // Refusals.
  minSeenShare: .9, maxAnkleAboveKneeShare: .1, clipEdgeSeconds: .25, minOverlap: .5,
  // A repetition much shorter than the set's median was one squat split by a tracking blip:
  // that one lasted .33 of the median, and the shortest real one in the other 27 counted clips .70.
  minShareOfMedianSeconds: .5,
  // A repetition is pointed out only when both signals differ from the set's median by this much.
  // Re-measuring the same squats moved the knee angle by up to about 7 degrees, and at 15 degrees
  // and .12 two of five differences could not be seen in the video.
  minStandoutDegrees: 20, minStandoutLegShare: .15, minRepsToCompare: 5, maxStandoutShare: 1 / 3, maxAnkleMoveLegShare: .2,
} as const;
const P = REP_FINDINGS_PARAMS;

export interface Rep { start: number; bottom: number; end: number }
export interface RepStandout {
  /** 1-based position in the counted repetitions. */
  rep: number;
  direction: 'shallower' | 'deeper';
  kneeDegreesFromMedian: number;
  hipLegShareFromMedian: number;
}
export type NotCountedReason = 'legs-hidden' | 'legs-implausible' | 'tracking-gap' | 'no-full-reps' | 'unclear-reps' | 'signals-disagree' | 'invalid-pose';
export type RepFindings =
  | { status: 'counted'; version: typeof REP_FINDINGS_VERSION; side: JointSide; reps: Rep[]; cutOffAtClipEdge: boolean; standouts: RepStandout[] }
  | { status: 'not-counted'; version: typeof REP_FINDINGS_VERSION; reason: NotCountedReason };

/** Back squat is the only exercise with any real-footage check so far. */
export const supportsRepFindings = (exercise: Pick<AnalysisExercise, 'id'>) => exercise.id === 'back-squat';

type Signal = readonly (number | null)[];
const LEG = { left: [23, 25, 27], right: [24, 26, 28] } as const;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
const percentile = (sorted: readonly number[], percent: number) => sorted[Math.max(1, Math.ceil(percent / 100 * sorted.length)) - 1];

interface RepSearch {
  reps: Rep[];
  /** Movements that are neither a repetition nor noise: too shallow, too long, or not back to standing. */
  unclear: number;
  /** The signal began or ended partway through a repetition. */
  cutOff: boolean;
}
/**
 * Hysteresis cycles on the signal rescaled to its own range (1 standing, 0 lowest).
 * Null when there is too little signal or movement to look for repetitions.
 */
export function detectReps(times: readonly number[], values: Signal, minRange: number): RepSearch | null {
  const observed = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (observed.length < P.minObservedSamples) return null;
  const low = percentile(observed, P.lowPercentile), high = percentile(observed, P.highPercentile);
  if (high - low < minRange) return null;

  const reps: Rep[] = [];
  let unclear = 0, cutOff = false;
  let state = 'unknown' as 'unknown' | 'top' | 'descending' | 'bottom' | 'ascending';
  let start = 0, bottomTime = 0, bottomValue = 0, last: number | null = null;
  for (const [i, value] of values.entries()) {
    // Missing samples only matter through the time they leave unobserved.
    if (value === null) continue;
    const t = times[i], x = (value - low) / (high - low);
    if (last !== null && t - last > P.maxGapSeconds) state = 'unknown';
    last = t;
    if (state === 'unknown') {
      if (x >= P.top) { state = 'top'; start = t; }
      else if (x <= P.bottom && !reps.length) cutOff = true;
      continue;
    }
    // One sample can cross several thresholds in a fast repetition.
    if (state === 'top') {
      if (x >= P.top) start = t;
      else { state = 'descending'; bottomTime = t; bottomValue = x; }
    }
    if (state === 'descending') {
      if (x < bottomValue) { bottomTime = t; bottomValue = x; }
      if (x >= P.top) {
        // Shorter dips than any repetition are tracking noise.
        if (t - start >= P.minRepSeconds) unclear++;
        state = 'top'; start = t;
      }
      else if (x <= P.bottom) state = 'bottom';
    }
    // Back down without standing up: one repetition with a bounce, or two run together.
    if (state === 'ascending' && x <= P.bottom) { state = 'bottom'; unclear++; }
    if (state === 'bottom') {
      if (x < bottomValue) { bottomTime = t; bottomValue = x; }
      if (x >= P.ascend) state = 'ascending';
    }
    if (state === 'ascending' && x >= P.top) {
      if (t - start > P.maxRepSeconds) unclear++;
      else if (t - start >= P.minRepSeconds) reps.push({ start, bottom: bottomTime, end: t });
      state = 'top'; start = t;
    }
  }
  return { reps, unclear, cutOff: cutOff || state === 'bottom' || state === 'ascending' };
}

const usable = (p: NormalizedLandmark | undefined): p is NormalizedLandmark => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
  p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && typeof p.visibility === 'number' && p.visibility >= .5;

interface LegPosition { hipHeight: number; ankleX: number; ankleY: number }
/** Hip height above the ankle and ankle position, in this clip's median leg lengths. */
function legPositions(pose: Readonly<PoseResult>, side: JointSide): (LegPosition | null)[] {
  const [hip, knee, ankle] = LEG[side];
  const raw = pose.frames.map(({ landmarks }) => {
    const h = landmarks?.[hip], k = landmarks?.[knee], a = landmarks?.[ankle];
    if (!usable(h) || !usable(k) || !usable(a)) return null;
    const part = (p: NormalizedLandmark) => Math.hypot((p.x - k.x) * pose.width, (p.y - k.y) * pose.height);
    return { hipHeight: (a.y - h.y) * pose.height, ankleX: a.x * pose.width, ankleY: a.y * pose.height, leg: part(h) + part(a) };
  });
  const legs = raw.flatMap(r => r ? [r.leg] : []);
  const leg = legs.length ? median(legs) : 0;
  return raw.map(r => r && leg > 0 ? { hipHeight: r.hipHeight / leg, ankleX: r.ankleX / leg, ankleY: r.ankleY / leg } : null);
}

function pairReps(knee: readonly Rep[], hip: readonly Rep[]) {
  const same = (a: Rep, b: Rep) => Math.min(a.end, b.end) - Math.max(a.start, b.start) >= P.minOverlap * Math.min(a.end - a.start, b.end - b.start);
  const pairs = knee.flatMap(k => {
    const matches = hip.filter(h => same(k, h));
    return matches.length === 1 && knee.filter(other => same(other, matches[0])).length === 1 ? [{ knee: k, hip: matches[0] }] : [];
  });
  return { pairs, unmatched: [...knee.filter(k => !pairs.some(p => p.knee === k)), ...hip.filter(h => !pairs.some(p => p.hip === h))] };
}

/** Lowest three-sample median inside a repetition, so one bad frame cannot set its depth. */
function lowest(times: readonly number[], values: Signal, rep: Rep): number {
  let result = Infinity;
  values.forEach((value, i) => {
    if (value === null || times[i] < rep.start || times[i] > rep.end) return;
    result = Math.min(result, median(values.slice(Math.max(0, i - 1), i + 2).filter((v): v is number => v !== null)));
  });
  return result;
}

/** Feet stay planted in a squat, so an ankle that jumps is a tracking error and that rep's depth is not evidence. */
function tracksPlantedFoot(times: readonly number[], legs: readonly (LegPosition | null)[], rep: Rep): boolean {
  const during = legs.filter((l, i): l is LegPosition => l !== null && times[i] >= rep.start && times[i] <= rep.end);
  const x = median(during.map(l => l.ankleX)), y = median(during.map(l => l.ankleY));
  return during.every(l => Math.hypot(l.ankleX - x, l.ankleY - y) <= P.maxAnkleMoveLegShare);
}

function findStandouts(times: readonly number[], knee: Signal, legs: readonly (LegPosition | null)[], pairs: readonly { knee: Rep; hip: Rep }[]): RepStandout[] {
  if (pairs.length < P.minRepsToCompare) return [];
  const hip = legs.map(l => l && l.hipHeight);
  const kneeDepths = pairs.map(p => lowest(times, knee, p.knee)), hipDepths = pairs.map(p => lowest(times, hip, p.hip));
  const kneeMedian = median(kneeDepths), hipMedian = median(hipDepths);
  const standouts = pairs.flatMap((p, i): RepStandout[] => {
    const degrees = kneeDepths[i] - kneeMedian, share = hipDepths[i] - hipMedian;
    if (Math.sign(degrees) !== Math.sign(share) || Math.abs(degrees) < P.minStandoutDegrees || Math.abs(share) < P.minStandoutLegShare ||
        !tracksPlantedFoot(times, legs, p.knee)) return [];
    return [{ rep: i + 1, direction: degrees > 0 ? 'shallower' : 'deeper', kneeDegreesFromMedian: degrees, hipLegShareFromMedian: share }];
  });
  // When many repetitions differ there is no usual depth to compare with.
  return standouts.length <= pairs.length * P.maxStandoutShare ? standouts : [];
}

export function findSquatReps(pose: Readonly<PoseResult>): RepFindings {
  const refuse = (reason: NotCountedReason): RepFindings => ({ status: 'not-counted', version: REP_FINDINGS_VERSION, reason });
  let series: ReturnType<typeof measureJointAngles>;
  try { series = measureJointAngles(pose); } catch { return refuse('invalid-pose'); }
  const times = series.samples.map(s => s.time), knee = series.samples.map(s => s.angles.knee.degrees);
  const seen = knee.flatMap((v, i) => v === null ? [] : [i]);
  if (!seen.length || seen.length / knee.length < P.minSeenShare) return refuse('legs-hidden');

  // With the feet out of frame the model can invent a confident ankle above the knee.
  const [, kneeIndex, ankleIndex] = LEG[series.side];
  const folded = seen.filter(i => pose.frames[i].landmarks![ankleIndex].y <= pose.frames[i].landmarks![kneeIndex].y);
  if (folded.length / seen.length > P.maxAnkleAboveKneeShare) return refuse('legs-implausible');

  // The detector restarts after a gap this long, which can lose a whole repetition.
  const first = times[0], last = times[times.length - 1];
  const marks = [first, ...seen.map(i => times[i]), last];
  if (marks.some((t, i) => i > 0 && t - marks[i - 1] > P.maxGapSeconds)) return refuse('tracking-gap');

  const legs = legPositions(pose, series.side);
  const byKnee = detectReps(times, knee, P.minKneeRange);
  if (!byKnee) return refuse('no-full-reps');
  const byHip = detectReps(times, legs.map(l => l && l.hipHeight), P.minHipRange) ?? { reps: [], unclear: 0, cutOff: false };
  const { pairs, unmatched } = pairReps(byKnee.reps, byHip.reps);
  if (byKnee.unclear || byHip.unclear) return refuse('unclear-reps');
  const cutOff = unmatched.filter(r => r.start - first <= P.clipEdgeSeconds || last - r.end <= P.clipEdgeSeconds);
  if (cutOff.length < unmatched.length) return refuse('signals-disagree');
  if (!pairs.length) return refuse('no-full-reps');
  const seconds = pairs.map(p => p.knee.end - p.knee.start);
  if (Math.min(...seconds) < P.minShareOfMedianSeconds * median(seconds)) return refuse('unclear-reps');
  return { status: 'counted', version: REP_FINDINGS_VERSION, side: series.side, reps: pairs.map(p => p.knee),
    cutOffAtClipEdge: cutOff.length > 0 || byKnee.cutOff || byHip.cutOff, standouts: findStandouts(times, knee, legs, pairs) };
}
