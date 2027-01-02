import type { Growth, Tape } from '@/body3d/reshape/tapes';
import type { Workout } from '@/types/workout';
import { FORECAST, type Habit } from './forecast';
import { lightsFor } from './liftPlan';

/**
 * How much larger the trained parts of a body are likely to be on a date. Like the forecast of a lift, these are fixed
 * assumptions informed by the studies in docs/FORECAST.md, not values fitted to people.
 */
export const BODY_FORECAST = {
  /** What ten weeks at three days a week add to each tape for someone new to lifting, as a share. */
  tenWeeks: { arm: .035, forearm: .015, chest: .02, shoulders: .015, neck: .005, thigh: .02, hips: .01, calf: .01 } satisfies Partial<Record<Tape, number>>,
  /** Sets how soon gains slow down, in weeks. */ slows: 16,
  /** After the weeks that size holds without training, it goes this many times slower than it first came. */ fades: .25,
  /** People differ far more than averages do: the same training can give this share of the average or this many times it. */ least: .3, most: 1.5,
  /** Weeks of log that show which muscles someone trains. */ recent: 6,
} as const;
const WEEK = 7 * 86_400_000;
type Grown = keyof typeof BODY_FORECAST.tenWeeks;
/** The muscle numbers that make each tape read more. */
const MUSCLES: Record<Grown, readonly number[]> = { arm: [8], forearm: [6, 8], chest: [5, 6], shoulders: [5, 6, 7], neck: [6, 7], thigh: [1, 3], hips: [2], calf: [4] };
const TAPES = Object.keys(MUSCLES) as Grown[];

/** Weeks at the pace of a beginner that the time up to `weeks` of training is worth. */
const worth = (weeks: number) => BODY_FORECAST.slows * Math.log(1 + weeks / BODY_FORECAST.slows);

/** What each tape reads on a date against today, as a factor, if the person trains like `habit`. Only muscles trained lately change; nothing is said about fat. */
export function bodyGrowth(history: readonly Workout[], habit: Habit, now: number, date: number): Growth {
  const done = history.filter((workout): workout is Workout & { finishedAt: number } => workout.finishedAt !== null && workout.finishedAt <= now);
  if (!done.length) return {};
  const last = Math.max(...done.map(workout => workout.finishedAt)), first = done.reduce((least, { finishedAt }) => Math.min(least, finishedAt), last);
  const muscles = new Set(done.filter(workout => last - workout.finishedAt <= BODY_FORECAST.recent * WEEK)
    .flatMap(workout => workout.exercises.filter(({ sets }) => sets.some(set => set.kind !== 'warmup')).flatMap(({ name }) => lightsFor(name))));
  const trained = Math.max(FORECAST.leastTrained, (last - first) / WEEK), idle = (now - last) / WEEK, ahead = Math.max(0, date - now) / WEEK;
  const rest = habit.days > 0 ? Math.min(ahead, habit.breakWeeks ?? 0) : ahead;
  const gained = (worth(trained + ahead - rest) - worth(trained)) * Math.sqrt(Math.max(0, habit.days) / FORECAST.usualDays);
  // Only what goes from today on: what an earlier break took is already in today's body.
  const gone = (weeks: number) => Math.max(0, weeks - FORECAST.holds) * BODY_FORECAST.fades;
  const change = (gained - Math.min(worth(trained), gone(idle + rest) - gone(idle))) / worth(10);
  return Object.fromEntries(TAPES.filter(tape => MUSCLES[tape].some(muscle => muscles.has(muscle))).map(tape => [tape, 1 + BODY_FORECAST.tenWeeks[tape] * change]));
}

const MOST_TIMES = 5, MOST_DRAWN = .15;
/**
 * How many times larger the difference between two bodies can be drawn to make it visible: a whole number up to five, and
 * never so many that a tape would differ by more than a seventh or so. 1 when there is nothing to enlarge or it shows by itself.
 */
export function timesLarger(from: Growth, to: Growth): number {
  const most = Math.max(0, ...TAPES.map(tape => Math.abs((to[tape] ?? 1) - (from[tape] ?? 1))));
  return most < .002 ? 1 : Math.max(1, Math.min(MOST_TIMES, Math.floor(MOST_DRAWN / most)));
}
/** `to` with its difference from `from` enlarged. For a picture that says so, never for a number. */
export const enlarged = (from: Growth, to: Growth, times: number): Growth =>
  Object.fromEntries(TAPES.filter(tape => to[tape] !== undefined).map(tape => [tape, (from[tape] ?? 1) + ((to[tape] ?? 1) - (from[tape] ?? 1)) * times]));

/** The tape that says most about a lift, by the first muscle it trains. */
const TELLS: Partial<Record<number, Grown>> = { 1: 'thigh', 2: 'hips', 3: 'thigh', 4: 'calf', 5: 'chest', 6: 'chest', 7: 'shoulders', 8: 'arm' };
export const tapeFor = (lift: string): Grown | undefined => TELLS[lightsFor(lift)[0]];
