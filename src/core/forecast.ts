import type { BodyEntry } from '@/types/body';
import type { PersonalDetails } from '@/types/training';
import type { WeightUnit, Workout, WorkoutData } from '@/types/workout';
import { bodyTrend } from './bodyLog';

/**
 * Where a lift is likely to be on a date, as a range. It is arithmetic on the person's own log, with these fixed
 * assumptions for what the log cannot say. They are judgments informed by the studies in docs/FORECAST.md, not
 * values fitted to people, so the screen calls every result an estimate and shows how past ones turned out.
 */
export const FORECAST = {
  /** Weeks of log used for the trend. */ window: 16,
  /** Strength gained a week when the log says little, and how far real people stray from that; both as shares. */
  usualGain: .003, usualSpread: .004,
  /** One day's best against another's with nothing changed, and how many workouts that belief is worth. */ dayToDay: .04, dayToDayWeight: 6,
  /** Unplanned life, growing with the square root of the weeks ahead. */ drift: .006,
  /** Gains slow as training adds up: someone with this many weeks behind them or more, up to the cap. */ leastTrained: 16, mostTrained: 156,
  /** Days a week at which usualGain holds. Twice the days gives about 1.4 times the gain. */ usualDays: 3,
  /** Strength holds this many weeks without training, then goes by this share a week, down to the floor. */ holds: 4, loss: .005, floor: .2,
  /** Eight in ten, if the assumptions hold. */ z: 1.28,
  mostReps: 20, fewestWorkouts: 3, fewestDays: 14, staleDays: 120,
} as const;
const DAY = 86_400_000, WEEK = 7 * DAY;

/** The best set of one workout, and what it is worth at the lift's usual number of reps. */
export interface LiftSession { readonly at: number; readonly weight: number; readonly reps: number; /** Natural log of the estimated single. */ readonly strength: number }
export interface ForecastLift {
  readonly key: string; readonly name: string; readonly unit: WeightUnit;
  /** The reps every weight here is for: the middle of the person's recent best sets. */ readonly reps: number;
  /** Oldest first. */ readonly sessions: readonly LiftSession[];
}
/** `days` is training days a week. A break comes first and the days after it. */
export interface Habit { readonly days: number; readonly breakWeeks?: number }
export interface Range { readonly low: number; readonly middle: number; readonly high: number }

/** Epley's estimate of a single from a set of several reps; a lift is always turned back with the same formula. */
const perRep = (reps: number) => reps === 1 ? 1 : 1 + reps / 30;
export const weightFor = (strength: number, reps: number) => Math.exp(strength) / perRep(reps);

/** Loaded lifts with enough recent workouts to say something, the most trained first. */
export function forecastLifts(history: readonly Workout[], now: number): readonly ForecastLift[] {
  const found = new Map<string, { name: string; unit: WeightUnit; sessions: LiftSession[] }>();
  for (const { finishedAt: at, unit, exercises } of history) {
    if (at === null) continue;
    for (const { name, sets, bodyweight } of exercises) {
      // Added and assisted loads leave out the body's own weight, so they do not say how strong a lift is.
      if (bodyweight) continue;
      let best: LiftSession | undefined;
      for (const { kind, reps, weight } of sets) {
        if (kind === 'warmup' || reps === undefined || reps < 1 || reps > FORECAST.mostReps || weight <= 0) continue;
        const strength = Math.log(weight * perRep(reps));
        if (!best || strength > best.strength) best = { at, weight, reps, strength };
      }
      if (!best) continue;
      const key = JSON.stringify([name, unit]), lift = found.get(key) ?? { name, unit, sessions: [] };
      // The same exercise twice in one workout is still one workout.
      const same = lift.sessions.findIndex(session => session.at === at);
      if (same < 0) lift.sessions.push(best); else if (lift.sessions[same].strength < best.strength) lift.sessions[same] = best;
      found.set(key, lift);
    }
  }
  const recent = (lift: ForecastLift) => lift.sessions.filter(session => now - session.at <= FORECAST.window * WEEK).length;
  return [...found].flatMap(([key, { name, unit, sessions }]): ForecastLift[] => {
    sessions.sort((a, b) => a.at - b.at);
    const last = sessions.at(-1)!, used = sessions.filter(session => last.at - session.at <= FORECAST.window * WEEK);
    if (used.length < FORECAST.fewestWorkouts || last.at - used[0].at < FORECAST.fewestDays * DAY || now - last.at > FORECAST.staleDays * DAY) return [];
    const reps = used.slice(-6).map(session => session.reps).sort((a, b) => a - b);
    return [{ key, name, unit, sessions, reps: reps[Math.floor((reps.length - 1) / 2)] }];
  }).sort((a, b) => recent(b) - recent(a) || b.sessions.at(-1)!.at - a.sessions.at(-1)!.at || (a.key < b.key ? -1 : 1));
}

/** Training days a week over the last six weeks, or since the first workout when that is more recent. */
export function recentDays(history: readonly Workout[], now: number): number {
  const done = history.flatMap(workout => workout.finishedAt === null ? [] : [workout.finishedAt]);
  if (!done.length) return 0;
  const weeks = Math.min(6, Math.max(2, (now - Math.min(...done)) / WEEK));
  return new Set(done.filter(at => now - at <= weeks * WEEK).map(at => new Date(at).toDateString())).size / weeks;
}
/** The days a week the person said they want, or has in their plan. */
export const plannedDays = ({ training }: WorkoutData): number | undefined => training?.daysPerWeek ?? training?.plan?.days.length;

interface Trend { readonly level: number; readonly slope: number; readonly noise: number; readonly vLevel: number; readonly vSlope: number; readonly vBoth: number }
/**
 * A straight line through the logs, ending at the last one, that starts from a belief about the slope. A few workouts
 * move it a little; many make the belief irrelevant. Weeks are zero at the last log and negative before it.
 */
function trendOf(points: readonly (readonly [weeks: number, value: number])[], belief: { slope: number; spread: number; noise: number; weight: number }): Trend {
  const fit = (noise: number): Trend => {
    const n = points.length / noise, x = points.reduce((sum, [w]) => sum + w, 0) / noise, y = points.reduce((sum, [, v]) => sum + v, 0) / noise;
    const xx = points.reduce((sum, [w]) => sum + w * w, 0) / noise + 1 / belief.spread ** 2, xy = points.reduce((sum, [w, v]) => sum + w * v, 0) / noise + belief.slope / belief.spread ** 2;
    const size = n * xx - x * x;
    return { level: (xx * y - x * xy) / size, slope: (n * xy - x * y) / size, noise, vLevel: xx / size, vSlope: n / size, vBoth: -x / size };
  };
  const first = fit(belief.noise ** 2), left = points.reduce((sum, [w, v]) => sum + (v - first.level - first.slope * w) ** 2, 0);
  return fit((belief.weight * belief.noise ** 2 + left) / (belief.weight + points.length));
}

/** More days help, each one less than the one before. */
const gainAt = (days: number) => FORECAST.usualGain * Math.sqrt(Math.max(0, days) / FORECAST.usualDays);
const lost = (weeks: number) => Math.min(FORECAST.floor, FORECAST.loss * Math.max(0, weeks - FORECAST.holds));

/** The lift on a date if the person trains like `habit` from `now`, having trained `daysNow` a week until now. */
export function forecastLift({ sessions, reps }: Pick<ForecastLift, 'sessions' | 'reps'>, habit: Habit, daysNow: number, now: number, date: number): Range {
  const last = sessions.at(-1)!, used = sessions.filter(session => last.at - session.at <= FORECAST.window * WEEK);
  const trend = trendOf(used.map(({ at, strength }) => [(at - last.at) / WEEK, strength] as const),
    { slope: FORECAST.usualGain, spread: FORECAST.usualSpread, noise: FORECAST.dayToDay, weight: FORECAST.dayToDayWeight });
  const ahead = Math.max(0, date - now) / WEEK, idle = Math.max(0, now - last.at) / WEEK, rest = habit.days > 0 ? Math.min(ahead, habit.breakWeeks ?? 0) : ahead;
  const trained = Math.min(FORECAST.mostTrained, Math.max(FORECAST.leastTrained, (last.at - sessions[0].at) / WEEK));
  // Weeks of today's pace that the time ahead is worth, since gains slow down.
  const worth = trained * Math.log(1 + (ahead - rest) / trained);
  const change = gainAt(habit.days) - gainAt(daysNow), pace = daysNow > 0 ? trend.slope + change : gainAt(habit.days);
  const middle = trend.level + worth * pace - lost(idle + rest);
  const spread = Math.sqrt(trend.vLevel + 2 * worth * trend.vBoth + worth ** 2 * (trend.vSlope + (change / 2) ** 2) + trend.noise + FORECAST.drift ** 2 * (ahead + idle));
  const at = (z: number) => weightFor(middle + z * spread, reps);
  return { low: at(-FORECAST.z), middle: at(0), high: at(FORECAST.z) };
}

/** The dates to look at: soon, in about a season, and the end of the year, or a year on when that is close. */
export function futureDates(now: number): readonly number[] {
  const today = new Date(now), year = today.getFullYear(), month = today.getMonth();
  // Noon, so a clock change never moves the day.
  const monthEnd = (ahead: number) => new Date(year, month + ahead + 1, 0, 12).getTime();
  const soon = monthEnd(monthEnd(0) - now >= 14 * DAY ? 0 : 1), yearEnd = new Date(year, 11, 31, 12).getTime();
  return [soon, monthEnd(3), yearEnd - now >= 150 * DAY ? yearEnd : monthEnd(12)];
}

/** The jump in weight people make on a lift this heavy. */
export function plateStep(weight: number, unit: WeightUnit): number {
  return unit === 'kg' ? weight < 20 ? .5 : weight < 60 ? 1 : 2.5 : weight < 40 ? 1 : weight < 130 ? 2.5 : 5;
}
/** Whole steps, rounded outward so that rounding never makes an estimate look surer. */
export function roundRange({ low, middle, high }: Range, unit: WeightUnit): Range {
  const step = plateStep(middle, unit), to = (round: (value: number) => number, value: number) => round(value / step) * step;
  return { low: to(Math.floor, low), middle: to(Math.round, middle), high: to(Math.ceil, high) };
}

export interface GoalStep { readonly date: number; readonly weight: number; readonly kind: 'likely' | 'stretch' }
/** Weights that step up over the dates: what is likely first, the top of the range at the end. Steps that add nothing are left out. */
export function goalSteps(lift: ForecastLift, habit: Habit, daysNow: number, now: number): readonly GoalStep[] {
  const dates = futureDates(now), steps: GoalStep[] = [];
  dates.forEach((date, i) => {
    const range = forecastLift(lift, habit, daysNow, now, date), stretch = i === dates.length - 1, step = plateStep(range.middle, lift.unit);
    const weight = Math.floor((stretch ? range.high : range.middle) / step + 1e-9) * step;
    if (weight > (steps.at(-1)?.weight ?? 0)) steps.push({ date, weight, kind: stretch ? 'stretch' : 'likely' });
  });
  return steps;
}

export interface PastForecast { readonly madeAt: number; readonly range: Range; readonly session: LiftSession; /** The set that day, at the lift's usual reps. */ readonly value: number; readonly within: boolean }
const CHECK_WEEKS = 4, CHECKS = 6;
/**
 * What this forecast would have said four weeks before each recent workout, using only what was logged by then. Nothing
 * is stored: a correction to an old workout corrects its check too. Newest first, at most one a week.
 */
export function pastForecasts(history: readonly Workout[], lift: ForecastLift): readonly PastForecast[] {
  const checks: PastForecast[] = [];
  for (const session of [...lift.sessions].reverse()) {
    if (checks.length === CHECKS) break;
    if (checks.length && checks.at(-1)!.session.at - session.at < 6.5 * DAY) continue;
    const madeAt = session.at - CHECK_WEEKS * WEEK, known = history.filter(workout => workout.finishedAt !== null && workout.finishedAt <= madeAt);
    const then = forecastLifts(known, madeAt).find(other => other.key === lift.key);
    if (!then) continue;
    const days = recentDays(known, madeAt), range = forecastLift({ sessions: then.sessions, reps: lift.reps }, { days }, days, madeAt, session.at), shown = roundRange(range, lift.unit);
    const value = weightFor(session.strength, lift.reps);
    // Judged by the range as it is shown, so the words and the numbers never disagree.
    checks.push({ madeAt, range: shown, session, value, within: value >= shown.low - 1e-9 && value <= shown.high + 1e-9 });
  }
  return checks;
}

const WEIGHT_WEEKS = 12;
export interface WeightForecast { readonly date: number; readonly range: Range; readonly unit: WeightUnit }
/**
 * Body weight if the recent trend goes on, at most twelve weeks ahead. Nothing is said to anyone under 18, or when it
 * would show someone becoming underweight, because a number to aim for there can do harm.
 */
export function forecastWeight(entries: readonly BodyEntry[] | undefined, about: PersonalDetails | undefined, now: number, wanted: number): WeightForecast | null {
  if (about?.birthYear !== undefined && new Date(now).getFullYear() - about.birthYear <= 18) return null;
  const { points, unit } = bodyTrend(entries ?? [], 'weight', { start: now - WEIGHT_WEEKS * WEEK, end: now });
  const first = points[0], last = points.at(-1);
  if (points.length < 3 || !first || !last || last.date - first.date < 14 * DAY || now - last.date > 21 * DAY || (unit !== 'kg' && unit !== 'lb')) return null;
  const trend = trendOf(points.map(({ date, value }) => [(date - last.date) / WEEK, Math.log(value)] as const), { slope: 0, spread: .003, noise: .01, weight: 6 });
  const date = Math.min(wanted, now + WEIGHT_WEEKS * WEEK), weeks = Math.max(0, date - last.date) / WEEK, middle = trend.level + trend.slope * weeks;
  const spread = FORECAST.z * Math.sqrt(trend.vLevel + 2 * weeks * trend.vBoth + weeks ** 2 * trend.vSlope + trend.noise + .003 ** 2 * weeks);
  const range = { low: Math.exp(middle - spread), middle: Math.exp(middle), high: Math.exp(middle + spread) };
  if (about?.height !== undefined && trend.slope < 0) {
    const metres = about.height * (about.lengthUnit === 'in' ? .0254 : .01), kilos = range.low * (unit === 'lb' ? .45359237 : 1);
    if (kilos / metres ** 2 < 18.5) return null;
  }
  return { date, range: { low: Math.floor(range.low), middle: Math.round(range.middle), high: Math.ceil(range.high) }, unit };
}
