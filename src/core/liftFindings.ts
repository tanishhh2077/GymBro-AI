import type { NormalizedLandmark, PoseResult } from '@/types';
import type { AnalysisExercise } from './analysisExercises';
import type { JointSide } from './jointAngles';
import type { Rep } from './repFindings';

/**
 * Deadlift and bench press repetitions, or an explicit refusal.
 *
 * Both lifts are read as climbs from a low point to a high one: the pull from the floor, the press from the chest. As
 * with the squat, each climb is looked for in three signals that fail differently, and the set is refused when they
 * tell different stories. Two things a camera cannot settle are said instead of guessed: whether the bar was in the
 * hands the last time a lifter stood up, and who is being followed when a spotter stands over the bench.
 * Thresholds were set on a small group of internet clips; they are engineering choices, not standards.
 */
export const LIFT_FINDINGS_VERSION = 'lift-findings-v1';
export const LIFT_FINDINGS_PARAMS = {
  // Smoothing half-windows. The median drops short tracking blips; the mean settles jitter.
  medianSeconds: .17, meanSeconds: .067,
  // Smallest range worth searching, in torso lengths, arm lengths or degrees.
  minRange: { deadlift: { body: .3, hands: .3, bend: 30 }, bench: { body: .12, hands: .25, bend: 30 } },
  // A climb must rise and fall again by this share of the signal's range.
  seedShare: .25,
  // Climb sizes relative to the typical climb: full enough to count, large enough to notice.
  fullClimb: .6, weakClimb: .3, notedClimb: .5,
  // The same climb in two signals passes halfway within this time.
  maxTurnGapSeconds: .7,
  maxTwoSignalShare: .34, maxStrayShare: .25,
  // Refusals.
  minVisibility: .5, minSeenShare: .8, maxGapSeconds: 1, minSecondsApart: .8, minShareOfMedianInterval: .45, maxShareOfMedianInterval: 2.2,
  // Degrees the torso leans from upright: on a flat or incline bench, and standing at the top of a deadlift.
  lying: 50, minLyingShare: .9, standing: 20, bentOver: 30,
  // At the top of a deadlift the hands hang this far below the shoulders, in torso lengths; on a bench they reach this far above, in arm lengths.
  hanging: .6, reaching: .45,
  // A climb is timed between these shares of its height, where the start and the lockout are not blurred by a pause.
  timed: [.2, .8], minSlowRatio: 1.6, minSlowSeconds: .5, maxTimingSpread: 1.5,
  minRepsToCompare: 3, settledSeconds: .3,
  // A climb that ends this much lower than the usual one in the hands and in the joint.
  shortHands: .2, shortBend: 20,
} as const;
const P = LIFT_FINDINGS_PARAMS;

export type Lift = 'deadlift' | 'bench-press';
export type LiftNotCountedReason = 'body-hidden' | 'not-lying' | 'not-standing' | 'tracking-gap' | 'no-full-reps' | 'bar-unknown' | 'unclear-reps' | 'signals-disagree' | 'invalid-pose';
/** `rep` counts from 1. `seconds` and `usual` time the climb from a fifth to four fifths of its height. */
export type LiftTakeaway = { kind: 'slower'; rep: number; seconds: number; usual: number } | { kind: 'short'; rep: number };
/** How far down the bar is, moment by moment: 0 locked out, 1 on the floor or the chest. `rest` holds before and after the set. */
export interface LiftTrace { readonly seconds: readonly number[]; readonly depth: readonly number[]; readonly rest: number }
export type LiftFindings =
  // `stoodUpAgain`: after the last counted deadlift the lifter stood up once more and the bar was not seen going back down.
  | { status: 'counted'; version: typeof LIFT_FINDINGS_VERSION; lift: Lift; side: JointSide; reps: Rep[]; movementLeftOut: boolean; stoodUpAgain: boolean; takeaways: LiftTakeaway[]; trace: LiftTrace }
  | { status: 'not-counted'; version: typeof LIFT_FINDINGS_VERSION; lift: Lift; reason: LiftNotCountedReason };

/** How far down the bar is at a moment of the video; at rest before the first rep and after the last. */
export function liftDepthAt({ seconds, depth, rest }: LiftTrace, time: number): number {
  const after = seconds.findIndex(s => s >= time);
  if (after < 0 || (after === 0 && seconds[0] > time)) return rest;
  if (after === 0) return depth[0];
  return depth[after - 1] + (depth[after] - depth[after - 1]) * (time - seconds[after - 1]) / (seconds[after] - seconds[after - 1]);
}

export const liftFor = (exercise: Pick<AnalysisExercise, 'id'>): Lift | null => exercise.id === 'deadlift' || exercise.id === 'bench-press' ? exercise.id : null;

type Signal = readonly (number | null)[];
type Point = readonly [number, number];
const SIGNALS = ['body', 'hands', 'bend'] as const;
type SignalName = typeof SIGNALS[number];
const ARM = { left: [11, 13, 15], right: [12, 14, 16] } as const;
const HIP = { left: [11, 23, 25], right: [12, 24, 26] } as const;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
const present = (values: Signal) => values.filter((v): v is number => v !== null);
const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const length = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function bendAt(a: Point, b: Point, c: Point): number {
  const cosine = ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (length(a, b) * length(c, b));
  return Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
}

/** One frame in pixels, heights pointing up. */
interface Body { lean: number; torso: number; arm: number; shoulders: number; elbow: number; wrist: number; hands: number; hang: number; elbowBend: number; hipBend: number }
function bodyAt(landmarks: readonly NormalizedLandmark[] | null, width: number, height: number, side: JointSide): Body | null {
  if (!landmarks) return null;
  const at = (i: number): Point => [landmarks[i]?.x * width, landmarks[i]?.y * height];
  const shoulders = middle(at(11), at(12)), hips = middle(at(23), at(24)), [shoulder, elbow, wrist] = ARM[side].map(at), [top, hip, knee] = HIP[side].map(at);
  const body = {
    lean: Math.atan2(Math.abs(shoulders[0] - hips[0]), hips[1] - shoulders[1]) * 180 / Math.PI, torso: length(shoulders, hips), arm: length(shoulder, elbow) + length(elbow, wrist),
    shoulders: -shoulders[1], elbow: shoulder[1] - elbow[1], wrist: shoulder[1] - wrist[1], hands: -middle(at(15), at(16))[1], hang: middle(at(15), at(16))[1] - shoulders[1],
    elbowBend: bendAt(shoulder, elbow, wrist), hipBend: bendAt(top, hip, knee),
  };
  return Object.values(body).every(Number.isFinite) ? body : null;
}

function smooth(values: Signal, secondsPerSample: number): Signal {
  const near = (from: Signal, i: number, seconds: number) => {
    const reach = Math.max(1, Math.round(seconds / secondsPerSample));
    return present(from.slice(Math.max(0, i - reach), i + reach + 1));
  };
  const medians = values.map((_, i) => { const v = near(values, i, P.medianSeconds); return v.length ? median(v) : null; });
  return medians.map((_, i) => { const v = near(medians, i, P.meanSeconds); return v.length ? v.reduce((a, b) => a + b) / v.length : null; });
}

interface Climb {
  /** Last moment near the low point, first moment near the high one, and halfway between. */
  start: number; end: number; turn: number;
  low: number; high: number;
  /** Shares of the typical climb: the climb itself, the fall before it and the fall after it. */
  size: number; before: number; after: number;
  /** Seconds between the timed shares of the height. */
  seconds: number;
}
/** Every climb from a low point to a high one that turns by at least a share of the signal's range. */
export function findClimbs(times: readonly number[], values: Signal, minRange: number): Climb[] {
  const seen = values.flatMap((value, i) => value === null ? [] : [{ t: times[i], value }]);
  const sorted = seen.map(s => s.value).sort((a, b) => a - b);
  if (!sorted.length) return [];
  const range = sorted[Math.floor(sorted.length * .98)] - sorted[Math.floor(sorted.length * .02)], step = P.seedShare * range;
  if (range < minRange) return [];
  // Turning points: alternating lows and highs, the ends of the video included.
  const turns: { at: number; high: boolean }[] = [];
  let low = 0, high = 0, going = 0;
  seen.forEach(({ value }, i) => {
    if (value > seen[high].value) high = i;
    if (value < seen[low].value) low = i;
    if (going >= 0 && seen[high].value - value >= step) { turns.push({ at: high, high: true }); going = -1; low = i; high = i; }
    else if (going <= 0 && value - seen[low].value >= step) { turns.push({ at: low, high: false }); going = 1; high = i; low = i; }
  });
  if (!turns.length) return [];
  turns.push(going > 0 ? { at: high, high: true } : { at: low, high: false });
  const value = (k: number) => seen[turns[k].at].value;
  const climbs = turns.flatMap((turn, k) => {
    if (turn.high || k === turns.length - 1) return [];
    const from = value(k), rise = value(k + 1) - from;
    const last = (share: number) => { for (let i = turns[k + 1].at; i > turn.at; i--) if (seen[i].value < from + share * rise) return seen[i].t; return seen[turn.at].t; };
    const halfway = last(.5), first = (share: number) => seen.slice(turn.at, turns[k + 1].at + 1).find(s => s.t > halfway && s.value >= from + share * rise)?.t ?? seen[turns[k + 1].at].t;
    const begin = (share: number) => { for (let i = turns[k + 1].at; i >= turn.at; i--) if (seen[i].t <= halfway && seen[i].value <= from + share * rise) return seen[i].t; return seen[turn.at].t; };
    return [{ start: begin(.1), end: first(.9), turn: halfway, low: from, high: from + rise, size: rise, seconds: first(P.timed[1]) - begin(P.timed[0]),
      before: k > 0 ? value(k - 1) - from : 0, after: k + 2 < turns.length ? value(k + 1) - value(k + 2) : 0 }];
  });
  if (!climbs.length) return [];
  const sizes = climbs.map(c => c.size).sort((a, b) => b - a), typical = median(sizes.slice(0, Math.ceil(sizes.length / 2)));
  return climbs.map(c => ({ ...c, size: c.size / typical, before: c.before / typical, after: c.after / typical }));
}

type Movement = Partial<Record<SignalName, Climb>> & { turn: number };
const shownBy = (m: Movement, atLeast: number) => SIGNALS.filter(name => m[name] && m[name].size >= atLeast).length;
const climbsOf = (m: Movement) => SIGNALS.flatMap(name => m[name] ? [m[name]] : []);
const typicalOf = (m: Movement, read: (c: Climb) => number) => median(climbsOf(m).map(read));

/** Groups climbs from different signals that are the same movement. */
function groupClimbs(found: Record<SignalName, Climb[]>): Movement[] {
  const groups: Movement[] = [];
  for (const { name, climb } of SIGNALS.flatMap(name => found[name].filter(c => c.size >= P.weakClimb).map(climb => ({ name, climb }))).sort((a, b) => a.climb.turn - b.climb.turn)) {
    const group = groups.filter(g => !g[name] && Math.abs(g.turn - climb.turn) < P.maxTurnGapSeconds).sort((a, b) => Math.abs(a.turn - climb.turn) - Math.abs(b.turn - climb.turn))[0];
    if (!group) { groups.push({ [name]: climb, turn: climb.turn }); continue; }
    group[name] = climb;
    group.turn = typicalOf(group, c => c.turn);
  }
  return groups.sort((a, b) => a.turn - b.turn);
}

/** The climbs that make up the set, or why they cannot be told apart. */
function findSet(movements: readonly Movement[], forgiven?: SignalName): Movement[] | LiftNotCountedReason {
  const sure = movements.filter(m => shownBy(m, P.fullClimb) === SIGNALS.length);
  if (!sure.length) return movements.length ? 'signals-disagree' : 'no-full-reps';
  const inside = movements.filter(m => m.turn >= sure[0].turn && m.turn <= sure[sure.length - 1].turn);
  const set = inside.filter(m => shownBy(m, 0) > 1), stray = inside.filter(m => !set.includes(m) && !(forgiven && m[forgiven]) && shownBy(m, P.fullClimb));
  if (stray.length > P.maxStrayShare * sure.length || set.length - sure.length > P.maxTwoSignalShare * set.length) return 'signals-disagree';
  if (set.some(m => shownBy(m, P.fullClimb) < 2)) return 'unclear-reps';
  const gaps = set.slice(1).map((m, i) => m.turn - set[i].turn);
  if (gaps.length && Math.min(...gaps) < Math.max(P.minSecondsApart, gaps.length > 2 ? P.minShareOfMedianInterval * median(gaps) : 0)) return 'unclear-reps';
  return set;
}

function findTakeaways(whole: readonly Movement[], until: number): LiftTakeaway[] {
  // A last rep that the video stops in the middle of is neither short nor fast.
  const set = whole.filter((m, i) => i < whole.length - 1 || until - typicalOf(m, c => c.end) >= P.settledSeconds);
  if (set.length < P.minRepsToCompare) return [];
  const short = set.flatMap((m, i): LiftTakeaway[] => {
    // Until the bar goes back down, the video may have stopped in the middle of the climb.
    if (!m.hands || !m.bend || typicalOf(m, c => c.after) < P.weakClimb) return [];
    const others = set.filter(o => o !== m && o.hands && o.bend), usual = median(others.map(o => o.hands!.high)), height = median(others.map(o => o.hands!.high - o.hands!.low));
    return others.length >= P.minRepsToCompare - 1 && usual - m.hands.high >= P.shortHands * height && median(others.map(o => o.bend!.high)) - m.bend.high >= P.shortBend ? [{ kind: 'short', rep: i + 1 }] : [];
  });
  if (short.length) return short.length <= set.length / 3 ? short : [];
  // The slowest climb against the usual one, in every signal that shows it, so one jumpy joint cannot make a rep slow.
  const pace = set.map(m => typicalOf(m, c => c.seconds)), slowest = pace.indexOf(Math.max(...pace)), usual = median(pace.filter((_, i) => i !== slowest));
  const each = climbsOf(set[slowest]).map(c => c.seconds);
  const agreed = each.length === SIGNALS.length && Math.max(...each) <= P.maxTimingSpread * Math.min(...each) && Math.min(...each) >= P.minSlowRatio * usual;
  return agreed && pace[slowest] - usual >= P.minSlowSeconds ? [{ kind: 'slower', rep: slowest + 1, seconds: pace[slowest], usual }] : [];
}

export function findLift(pose: Readonly<PoseResult>, lift: Lift): LiftFindings {
  const refuse = (reason: LiftNotCountedReason): LiftFindings => ({ status: 'not-counted', version: LIFT_FINDINGS_VERSION, lift, reason });
  const { frames, width, height } = pose, times = frames.map(f => f.time), bench = lift === 'bench-press';
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width + height) || times.some((t, i) => !Number.isFinite(t) || (i > 0 && t <= times[i - 1]))) return refuse('invalid-pose');
  if (frames.length < 3) return refuse('body-hidden');

  const needed = bench ? ARM : HIP;
  const visibility = (side: JointSide) => frames.map(f => f.landmarks ? Math.min(...needed[side].map(i => f.landmarks![i]?.visibility ?? 0)) : 0);
  const visible = { left: visibility('left'), right: visibility('right') };
  const share = (side: JointSide) => visible[side].filter(v => v >= P.minVisibility).length / frames.length;
  const side: JointSide = share('right') > share('left') || (share('right') === share('left') && median(visible.right) > median(visible.left)) ? 'right' : 'left';
  const bodies = frames.map(f => bodyAt(f.landmarks, width, height, side)), seen = bodies.flatMap(b => b ?? []);
  if (seen.length < 3 || seen.length < P.minSeenShare * frames.length) return refuse('body-hidden');
  // A standing spotter is easier to follow than someone on a bench, and the app then reads the spotter.
  if (bench && median(seen.map(b => b.lean)) < P.lying) return refuse('not-lying');
  if (share(side) < P.minSeenShare) return refuse('body-hidden');

  const spacing = median(times.slice(1).map((t, i) => t - times[i])), scale = bench ? median(seen.map(b => b.arm)) : median(seen.map(b => b.torso));
  const signal = (read: (b: Body) => number) => smooth(bodies.map(b => b && read(b)), spacing);
  const signals: Record<SignalName, Signal> = bench
    ? { body: signal(b => b.elbow / scale), hands: signal(b => b.wrist / scale), bend: signal(b => b.elbowBend) }
    : { body: signal(b => b.shoulders / scale), hands: signal(b => b.hands / scale), bend: signal(b => b.hipBend) };
  const least = P.minRange[bench ? 'bench' : 'deadlift'];
  const found = { body: findClimbs(times, signals.body, least.body), hands: findClimbs(times, signals.hands, least.hands), bend: findClimbs(times, signals.bend, least.bend) };
  if (SIGNALS.some(name => !found[name].length)) return refuse('no-full-reps');

  const shape = (from: number, to: number, read: (b: Body) => number) => {
    const values = bodies.flatMap((b, i) => b && times[i] >= from && times[i] <= to ? [read(b)] : []);
    return values.length ? median(values) : NaN;
  };
  const startOf = (m: Movement) => typicalOf(m, c => c.start), endOf = (m: Movement) => typicalOf(m, c => c.end);
  const atTop = (m: Movement, read: (b: Body) => number) => shape(endOf(m), endOf(m) + .3, read), atBottom = (m: Movement, read: (b: Body) => number) => shape(startOf(m) - .2, startOf(m), read);
  const first = times[0], last = times[times.length - 1], all = groupClimbs(found);
  // A press starts with the bar coming down. Without that it is the bar leaving the rack, or a rep the video joined halfway.
  // After the last one the lifter sits up, which moves the arms too.
  const candidates = bench ? all.filter(m => !(m === all[0] && typicalOf(m, c => c.before) < P.fullClimb) && atTop(m, b => b.lean) >= P.lying) : all;
  // Seen at an angle, a pressing elbow seems to straighten and bend twice a rep. No press leaves the hands where they were, so the angle alone is no sign of one.
  const chosen = findSet(candidates, bench ? 'bend' : undefined);
  if (typeof chosen === 'string') return refuse(chosen);
  // The first or last movement may be a setup, or a rep the video cut in half. Anything else this large outside the set is a rep that was half lost.
  if (all.slice(1, -1).some(m => candidates.includes(m) && !chosen.includes(m) && shownBy(m, P.notedClimb) > 1)) return refuse('unclear-reps');
  // A pull is over when the bar goes back down. Standing up after that looks the same with and without it.
  const lowered = (m: Movement) => typicalOf(m, c => c.after) >= P.fullClimb, stoodUpAgain = !bench && !lowered(chosen[chosen.length - 1]);
  const set = stoodUpAgain ? chosen.slice(0, -1) : chosen;
  if (!set.length) return refuse('bar-unknown');

  if (bench) {
    const during = bodies.flatMap((b, i) => b && times[i] >= startOf(set[0]) && times[i] <= endOf(set[set.length - 1]) ? [b.lean] : []);
    if (during.filter(lean => lean >= P.lying).length < P.minLyingShare * during.length) return refuse('not-lying');
    if (!set.every(m => atTop(m, b => b.wrist / scale) >= P.reaching)) return refuse('signals-disagree');
  } else if (median(set.map(m => atTop(m, b => b.hang / scale))) < P.hanging || !set.every(m => atTop(m, b => b.lean) <= P.standing && atBottom(m, b => b.lean) >= P.bentOver)) return refuse('not-standing');

  const begin = startOf(set[0]), finish = endOf(set[set.length - 1]), marks = [first, ...times.filter((_, i) => bodies[i]), last];
  if (marks.some((t, i) => i > 0 && t - marks[i - 1] > P.maxGapSeconds && t > begin && marks[i - 1] < finish)) return refuse('tracking-gap');

  const reps = set.map((m, i): Rep => ({ start: i ? startOf(m) : bench ? Math.max(first, begin - .5) : begin, bottom: startOf(m), end: i + 1 < set.length ? startOf(set[i + 1]) : endOf(m) }));
  const counted = new Set(chosen);
  const movementLeftOut = all.some(m => !counted.has(m) && shownBy(m, 0) > 1);
  return { status: 'counted', version: LIFT_FINDINGS_VERSION, lift, side, reps, movementLeftOut, stoodUpAgain, takeaways: findTakeaways(set, last), trace: traceOf(times, signals.hands, set, bench, startOf, endOf) };
}

/** How far down the bar is through the set, from the height of the hands. */
function traceOf(times: readonly number[], hands: Signal, set: readonly Movement[], bench: boolean, startOf: (m: Movement) => number, endOf: (m: Movement) => number): LiftTrace {
  const shown = set.flatMap(m => m.hands ?? []), low = median(shown.map(c => c.low)), high = median(shown.map(c => c.high));
  const all = times.flatMap((time, i) => { const h = hands[i]; return h === null ? [] : [{ time, depth: Math.max(0, Math.min(1, (high - h) / (high - low))) }]; });
  const begin = startOf(set[0]), finish = endOf(set[set.length - 1]), rest = bench ? 0 : 1, settled = (depth: number) => Math.abs(depth - rest) < .08;
  // The set is joined at the last resting moment before it and left at the first one after it, so the figure never jumps.
  let from = all.findIndex(s => s.time >= begin), to = all.findIndex(s => s.time >= finish);
  while (from > 0 && !settled(all[from].depth)) from--;
  while (to < all.length - 1 && !settled(all[to].depth)) to++;
  const kept = all.slice(from, to + 1);
  return { seconds: kept.map(s => s.time), depth: kept.map(s => s.depth), rest };
}
