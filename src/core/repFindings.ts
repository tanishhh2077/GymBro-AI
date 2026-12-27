import type { NormalizedLandmark, PoseResult } from '@/types';
import type { AnalysisExercise } from './analysisExercises';
import type { JointSide } from './jointAngles';

/**
 * Squat repetitions and depth differences, or an explicit refusal.
 *
 * Any one tracked signal returns wrong totals when that body part is hidden or
 * mistaken. Dips are therefore found in three signals that fail differently (knee
 * angle, hip height above the ankle, shoulder height in the picture), and a movement
 * is a repetition only when at least two show it. The set runs from the first to the
 * last dip that all three show. Steps well away from it that do not look like a squat
 * are ignored, and a movement that could be a missed, split or extra repetition
 * refuses the whole count. Thresholds were set on
 * 170 internet squat clips; they are engineering choices, not standards.
 */
export const REP_FINDINGS_VERSION = 'squat-rep-findings-v3';
export const REP_FINDINGS_PARAMS = {
  // Smoothing half-windows. The median drops single bad frames; the mean settles jitter.
  medianSeconds: .1, meanSeconds: .034,
  // Smallest range worth searching: degrees, then leg lengths for hip and shoulder.
  minRange: { knee: 25, hip: .14, shoulder: .12 },
  // A dip must fall and rise again by this share of the signal's range.
  seedShare: .2,
  // Dip sizes relative to the typical dip: full enough to count, large enough to notice.
  fullDip: .5, weakDip: .3,
  // At the edges of the video a repetition must also start and end this close to standing.
  wholeDip: .75,
  // The same movement in two signals: bottoms this close, and overlapping by half.
  maxBottomGapSeconds: .5, minOverlap: .5,
  // Refusals.
  minVisibility: .5, minSeenShare: .8, maxAnkleAboveKneeShare: .1, maxGapSeconds: 1, clipEdgeSeconds: .6,
  maxStrayShare: .25, maxTwoSignalShare: .34, minShareOfMedianInterval: .5, maxShareOfMedianInterval: 1.6,
  // Partial dips up to three beats from the set count against it: tired lifters rest before a last, shallow repetition.
  edgeIntervalShares: [.6, 3], minSecondsApart: 1.2, maxGapShareOfInterval: .5,
  // Depth is compared only between bottoms where the body keeps its own proportions.
  // Compared blind with the video, smaller differences than these often could not be seen.
  bottomSeconds: .14, minBottomSamples: 3, minBottomShare: .8, maxShapeChange: .12,
  // Leaning into a deeper squat shortens the torso in the picture unless the camera is side-on, and can lengthen the shin.
  // It is accepted only with clearly seen joints, steady shoulder and hip widths, still feet, and a torso that gets
  // longer once the tracker's own depth estimate is included: that estimate overstates real leans (by half or more in the
  // clips checked), while a body slid onto the hands or knees shows no lean at all.
  lean: { minShoulderPerTorso: .5, torso: [-.5, .12], shin: [-.12, .25], minTorsoWithDepth: .25, minVisibility: .8, maxWidthChange: .2, maxStanceChange: .1 },
  maxBottomJitter: .12,
  minRepsToCompare: 5, minCleanReps: 4, maxStandoutShare: 1 / 3,
  legPerShin: 2.05,
  minStandout: { hip: .12, thigh: .07, shoulder: .08, kneeDegrees: 10 },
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
type Point = readonly [number, number];
const SIGNALS = ['knee', 'hip', 'shoulder'] as const;
type SignalName = typeof SIGNALS[number];
const NEEDED = [11, 12, 23, 24, 25, 26, 27, 28] as const;
const LEG = { left: [23, 25, 27], right: [24, 26, 28] } as const;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
const present = (values: Signal) => values.filter((v): v is number => v !== null);

interface LegShape { thigh: number; shin: number; knee: number; hipAboveAnkle: number; hipAboveKnee: number }
/** One frame in pixels, with y pointing down the picture. */
interface Body { left: LegShape; right: LegShape; torso: number; torsoWithDepth: number; shoulderY: number; shoulderAboveAnkle: number; shoulderWidth: number; hipWidth: number; stance: number; leastVisible: number }

function bodyAt(landmarks: readonly NormalizedLandmark[] | null, width: number, height: number): Body | null {
  if (!landmarks || NEEDED.some(i => !Number.isFinite(landmarks[i]?.x) || !Number.isFinite(landmarks[i]?.y))) return null;
  const at = (i: number): Point => [landmarks[i].x * width, landmarks[i].y * height];
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const length = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const leg = (side: JointSide): LegShape => {
    const [h, k, a] = LEG[side].map(at);
    const thigh = length(h, k), shin = length(k, a);
    const cosine = ((h[0] - k[0]) * (a[0] - k[0]) + (h[1] - k[1]) * (a[1] - k[1])) / (thigh * shin);
    return { thigh, shin, knee: Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI, hipAboveAnkle: a[1] - h[1], hipAboveKnee: k[1] - h[1] };
  };
  const left = leg('left'), right = leg('right');
  // Two joints on one spot leave no angle to measure.
  if (!Number.isFinite(left.knee) || !Number.isFinite(right.knee)) return null;
  const shoulders = mid(at(11), at(12)), torso = length(shoulders, mid(at(23), at(24)));
  // Landmark depth uses roughly the same scale as x.
  const torsoDepth = (landmarks[11].z + landmarks[12].z - landmarks[23].z - landmarks[24].z) / 2 * width;
  return { left, right, torso, torsoWithDepth: Math.hypot(torso, torsoDepth), shoulderY: shoulders[1], shoulderAboveAnkle: mid(at(27), at(28))[1] - shoulders[1],
    shoulderWidth: length(at(11), at(12)), hipWidth: length(at(23), at(24)), stance: length(at(27), at(28)),
    leastVisible: Math.min(...NEEDED.map(i => landmarks[i].visibility ?? 0)) };
}

function smooth(values: Signal, secondsPerSample: number): Signal {
  const near = (from: Signal, i: number, seconds: number) => {
    const reach = Math.max(1, Math.round(seconds / secondsPerSample));
    return present(from.slice(Math.max(0, i - reach), i + reach + 1));
  };
  const medians = values.map((_, i) => { const v = near(values, i, P.medianSeconds); return v.length ? median(v) : null; });
  return medians.map((_, i) => { const v = near(medians, i, P.meanSeconds); return v.length ? v.reduce((a, b) => a + b) / v.length : null; });
}

export interface Dip extends Rep {
  /** Fall from the preceding high to the bottom, as a share of the signal's typical dip. */
  size: number;
  low: number;
  /** Climb from the bottom to the next high, on the same scale. */
  rise: number;
}
/** Falls and rises of at least `seedShare` of the range. Null when the signal barely moves. */
export function findDips(times: readonly number[], values: Signal, minRange: number): { dips: Dip[]; cutOff: boolean } | null {
  const sorted = present(values).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const range = sorted[Math.floor(sorted.length * .98)] - sorted[Math.floor(sorted.length * .02)];
  if (range < minRange) return null;
  const step = P.seedShare * range, dips: Dip[] = [];
  let high = -Infinity, highTime = 0, low = Infinity, lowTime = 0, falling = false;
  values.forEach((value, i) => {
    if (value === null) return;
    const t = times[i];
    if (!falling) {
      if (value > high) { high = value; highTime = t; }
      if (dips.length) dips[dips.length - 1].rise = high - dips[dips.length - 1].low;
      if (high - value >= step) { falling = true; low = value; lowTime = t; }
      return;
    }
    if (value < low) { low = value; lowTime = t; }
    if (value - low >= step) {
      dips.push({ start: highTime, bottom: lowTime, end: 0, size: high - low, rise: value - low, low });
      falling = false; high = value; highTime = t;
    }
  });
  if (!dips.length) return null;
  // Setup movements are usually small, so the larger half says what a typical dip is.
  const sizes = dips.map(d => d.size).sort((a, b) => b - a), typical = median(sizes.slice(0, Math.ceil(sizes.length / 2)));
  // Low at either end: the video began or stopped partway through a repetition.
  const standing = median(dips.map(d => d.low + d.size)), ends = present(values);
  const cutOff = [ends[0], ends[ends.length - 1]].some(v => standing - v >= P.fullDip * typical);
  return { cutOff, dips: dips.map((d, i) => ({ ...d, end: dips[i + 1]?.start ?? times[times.length - 1], size: d.size / typical, rise: d.rise / typical })) };
}

type Movement = Partial<Record<SignalName, Dip>> & { bottom: number };
const shownBy = (m: Movement, atLeast: number) => SIGNALS.filter(name => m[name] && m[name].size >= atLeast).length;

/** Groups dips from different signals that are the same movement. */
function groupDips(found: Record<SignalName, Dip[]>): Movement[] {
  const all = SIGNALS.flatMap(name => found[name].filter(d => d.size >= P.weakDip).map(dip => ({ name, dip }))).sort((a, b) => a.dip.bottom - b.dip.bottom);
  const groups: Movement[] = [];
  const overlaps = (a: Dip, b: Dip) => Math.min(a.end, b.end) - Math.max(a.start, b.start) > P.minOverlap * Math.min(a.end - a.start, b.end - b.start);
  for (const { name, dip } of all) {
    const group = groups.find(g => !g[name] && Math.abs(g.bottom - dip.bottom) < P.maxBottomGapSeconds && SIGNALS.some(other => g[other] && overlaps(g[other], dip)));
    if (!group) { groups.push({ [name]: dip, bottom: dip.bottom }); continue; }
    group[name] = dip;
    group.bottom = median(SIGNALS.flatMap(other => group[other] ? [group[other].bottom] : []));
  }
  return groups.sort((a, b) => a.bottom - b.bottom);
}

/** A movement the video starts or ends in the middle of. */
function isCutOff(m: Movement, first: number, last: number): boolean {
  const dips = SIGNALS.flatMap(name => m[name] ? [m[name]] : []);
  return (m.bottom - first <= P.clipEdgeSeconds && median(dips.map(d => d.size)) < P.wholeDip) || (last - m.bottom <= P.clipEdgeSeconds && median(dips.map(d => d.rise)) < P.wholeDip);
}

/** The set without its setup, or why it cannot be counted. */
function findSet(movements: readonly Movement[]): Movement[] | NotCountedReason {
  const sure = movements.filter(m => shownBy(m, P.fullDip) === SIGNALS.length);
  if (!sure.length) return 'signals-disagree';
  const from = sure[0].bottom, to = sure[sure.length - 1].bottom;
  const inside = movements.filter(m => m.bottom >= from && m.bottom <= to);
  const set = inside.filter(m => shownBy(m, 0) > 1), stray = inside.length - set.length;
  if (stray > P.maxStrayShare * sure.length) return 'signals-disagree';
  if (set.some(m => shownBy(m, P.fullDip) < 2)) return 'unclear-reps';
  if (set.length - sure.length > P.maxTwoSignalShare * set.length) return 'signals-disagree';

  const outside = movements.filter(m => m.bottom < from || m.bottom > to);
  // With one sure repetition there is no beat to judge anything else by.
  if (set.length === 1 && outside.some(m => shownBy(m, 0) > 1 || shownBy(m, P.fullDip) > 0)) return 'unclear-reps';
  const intervals = set.slice(1).map((m, i) => m.bottom - set[i].bottom);
  if (intervals.length) {
    const usual = median(intervals), long = P.maxShareOfMedianInterval * usual;
    // One squat split in two by a tracking blip. A short set has no reliable beat, so it needs a plain limit.
    if (Math.min(...intervals) < (intervals.length > 2 ? P.minShareOfMedianInterval * usual : P.minSecondsApart)) return 'unclear-reps';
    // A squat-sized movement set apart from the rest may be the walkout or the rerack.
    if (intervals.length > 2 && Math.max(intervals[0], intervals[intervals.length - 1]) > long) return 'unclear-reps';
    // A pause with any dip in it, or a partial one near the set, may be a repetition that was much shallower or half lost.
    if (intervals.some((gap, i) => gap > long && inside.some(m => !set.includes(m) && m.bottom > set[i].bottom && m.bottom < set[i + 1].bottom))) return 'unclear-reps';
    const [near, far] = P.edgeIntervalShares;
    const partial = outside.filter(m => shownBy(m, P.fullDip) > 0 || (m.shoulder && shownBy(m, 0) > 1));
    if (partial.some(m => [from - m.bottom, m.bottom - to].some(gap => gap > near * usual && gap < far * usual))) return 'signals-disagree';
  }
  // Farther away, a dip the shoulders share is still squat-sized. One in the knees and hips alone is a step or a lean into the bar.
  if (outside.some(m => (m.shoulder?.size ?? 0) >= P.fullDip && shownBy(m, P.fullDip) >= 2)) return 'unclear-reps';
  return set;
}

interface Depth { hip: number; thigh: number; shoulder: number; knee: number; torso: number; torsoWithDepth: number; shin: number; shoulderWidth: number; hipWidth: number; stance: number; leastVisible: number }
/** Body position around one bottom, or null when the tracking there cannot support a depth. */
function depthAt(bodies: readonly (Body | null)[], times: readonly number[], bottom: number, side: JointSide, leg: number): Depth | null {
  const window = bodies.filter((_, i) => Math.abs(times[i] - bottom) <= P.bottomSeconds + 1e-6), seen = window.filter((b): b is Body => b !== null);
  if (seen.length < P.minBottomSamples || seen.length < P.minBottomShare * window.length) return null;
  const heights = seen.map(b => b[side].hipAboveAnkle / leg);
  if (Math.max(...heights) - Math.min(...heights) >= P.maxBottomJitter) return null;
  const middle = (read: (b: Body) => number) => median(seen.map(read));
  return { hip: median(heights), thigh: middle(b => b[side].hipAboveKnee) / leg, shoulder: middle(b => b.shoulderAboveAnkle) / leg,
    knee: middle(b => (b.left.knee + b.right.knee) / 2), torso: middle(b => b.torso), torsoWithDepth: middle(b => b.torsoWithDepth), shin: middle(b => b[side].shin),
    shoulderWidth: middle(b => b.shoulderWidth), hipWidth: middle(b => b.hipWidth), stance: middle(b => b.stance), leastVisible: middle(b => b.leastVisible) };
}

function findStandouts(depths: readonly (Depth | null)[]): RepStandout[] {
  if (depths.length < P.minRepsToCompare) return [];
  const measured = depths.filter((d): d is Depth => d !== null);
  if (measured.length < P.minCleanReps) return [];
  // The tracker sometimes folds the body onto the hands or a bystander; that changes its proportions.
  const torso = median(measured.map(d => d.torso)), shin = median(measured.map(d => d.shin));
  const keepsShape = (d: Depth) => Math.abs(d.torso / torso - 1) < P.maxShapeChange && Math.abs(d.shin / shin - 1) < P.maxShapeChange;
  const clean = measured.filter(keepsShape);
  if (clean.length < P.minCleanReps) return [];
  const usual = (name: keyof Depth) => median(clean.map(d => d[name]));
  const typical = { hip: usual('hip'), thigh: usual('thigh'), shoulder: usual('shoulder'), knee: usual('knee') };
  const L = P.lean, facesCamera = usual('shoulderWidth') >= L.minShoulderPerTorso * usual('torso');
  const change = (d: Depth, name: keyof Depth) => d[name] / usual(name) - 1;
  const within = (value: number, [low, high]: readonly [number, number]) => value > low && value < high;
  const leansDeeper = (d: Depth) => d.hip < typical.hip && facesCamera && d.leastVisible >= L.minVisibility &&
    within(change(d, 'torso'), L.torso) && change(d, 'torsoWithDepth') > L.minTorsoWithDepth && within(change(d, 'shin'), L.shin) &&
    Math.abs(change(d, 'shoulderWidth')) < L.maxWidthChange && Math.abs(change(d, 'hipWidth')) < L.maxWidthChange &&
    Math.abs(change(d, 'stance')) < L.maxStanceChange;
  const standouts = depths.flatMap((d, i): RepStandout[] => {
    if (!d) return [];
    const hip = d.hip - typical.hip, up = Math.sign(hip);
    if (!keepsShape(d) && !leansDeeper(d)) return [];
    if (up * hip < P.minStandout.hip || up * (d.thigh - typical.thigh) < P.minStandout.thigh ||
        up * (d.shoulder - typical.shoulder) < P.minStandout.shoulder || up * (d.knee - typical.knee) < P.minStandout.kneeDegrees) return [];
    return [{ rep: i + 1, direction: up > 0 ? 'shallower' : 'deeper', kneeDegreesFromMedian: d.knee - typical.knee, hipLegShareFromMedian: hip }];
  });
  // When many repetitions differ there is no usual depth to compare with.
  return standouts.length <= depths.length * P.maxStandoutShare ? standouts : [];
}

export function findSquatReps(pose: Readonly<PoseResult>): RepFindings {
  const refuse = (reason: NotCountedReason): RepFindings => ({ status: 'not-counted', version: REP_FINDINGS_VERSION, reason });
  const { frames, width, height } = pose, times = frames.map(f => f.time);
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width + height) || times.some((t, i) => !Number.isFinite(t) || (i > 0 && t <= times[i - 1]))) return refuse('invalid-pose');
  const bodies = frames.map(f => bodyAt(f.landmarks, width, height));
  const seen = bodies.flatMap((b, i) => b ? [i] : []);
  if (seen.length < 3) return refuse('legs-hidden');

  const visibility = (side: JointSide) => bodies.map((b, i) => b ? Math.min(...LEG[side].map(j => frames[i].landmarks![j].visibility ?? 0)) : 0);
  const visible = { left: visibility('left'), right: visibility('right') };
  const share = (side: JointSide) => visible[side].filter(v => v >= P.minVisibility).length / frames.length;
  if (Math.max(share('left'), share('right')) < P.minSeenShare) return refuse('legs-hidden');
  const side: JointSide = median(visible.right) > median(visible.left) ? 'right' : 'left';
  // With the feet out of frame the model can invent a confident ankle above the knee.
  const folded = seen.filter(i => frames[i].landmarks![LEG[side][2]].y <= frames[i].landmarks![LEG[side][1]].y);
  if (folded.length / seen.length > P.maxAnkleAboveKneeShare) return refuse('legs-implausible');

  const leg = Math.max(...(['left', 'right'] as const).map(s => median(seen.map(i => bodies[i]![s].thigh + bodies[i]![s].shin))));
  const spacing = median(times.slice(1).map((t, i) => t - times[i]));
  const signal = (read: (b: Body) => number) => smooth(bodies.map(b => b && read(b)), spacing);
  const signals: Record<SignalName, Signal> = {
    knee: signal(b => (b.left.knee + b.right.knee) / 2),
    hip: signal(b => (b.left.hipAboveAnkle + b.right.hipAboveAnkle) / 2 / leg),
    shoulder: signal(b => -b.shoulderY / leg),
  };
  const found = { knee: findDips(times, signals.knee, P.minRange.knee), hip: findDips(times, signals.hip, P.minRange.hip), shoulder: findDips(times, signals.shoulder, P.minRange.shoulder) };
  if (!found.knee || !found.hip || !found.shoulder) return refuse('no-full-reps');

  const first = times[0], last = times[times.length - 1];
  const all = groupDips({ knee: found.knee.dips, hip: found.hip.dips, shoulder: found.shoulder.dips });
  const movements = all.filter(m => !isCutOff(m, first, last));
  const set = findSet(movements);
  if (typeof set === 'string') return refuse(set);
  const reps = set.map((m): Rep => {
    const dips = SIGNALS.flatMap(name => m[name] ? [m[name]] : []);
    return { start: median(dips.map(d => d.start)), bottom: m.bottom, end: median(dips.map(d => d.end)) };
  });
  // Time without tracking inside the set could hide a whole repetition from all three signals at once.
  const usual = median(set.slice(1).map((m, i) => m.bottom - set[i].bottom).concat(set.length > 1 ? [] : [Infinity]));
  const missed = (from: number, to: number) => to - from > P.maxGapSeconds || (to - from > P.maxGapShareOfInterval * usual &&
    set.some((m, i) => i > 0 && set[i - 1].bottom <= from && m.bottom >= to && m.bottom - set[i - 1].bottom > P.maxShareOfMedianInterval * usual));
  const marks = [first, ...seen.map(i => times[i]), last];
  if (marks.some((t, i) => i > 0 && missed(marks[i - 1], t) && t > reps[0].start && marks[i - 1] < reps[reps.length - 1].end)) return refuse('tracking-gap');

  return { status: 'counted', version: REP_FINDINGS_VERSION, side, reps, cutOffAtClipEdge: movements.length < all.length || SIGNALS.filter(name => found[name]?.cutOff).length >= 2,
    standouts: findStandouts(set.map(m => depthAt(bodies, times, (m.hip ?? m).bottom, side, P.legPerShin * median(seen.map(i => Math.max(bodies[i]!.left.shin, bodies[i]!.right.shin)))))) };
}
