/**
 * Sleep debt and the likely course of a day's energy, both estimated from nights of sleep.
 *
 * Debt is plain arithmetic on the last two weeks. The day's curve is the performance rhythm of the SAFTE model (Hursh
 * and others, 2004), a published fatigue model, with its own constants: a reserve that sleep fills and waking hours
 * empty, a 24-hour body clock with a 12-hour half that makes the afternoon dip, and the slow first hours after waking.
 * The model describes an average person, so everything here is shown as an estimate. It measures nothing about health.
 */
import { gotUp, type Night } from './health';
import { daysBetween } from './liftPlan';

const MINUTE = 60_000, HOUR = 60 * MINUTE;
export const SLEEP_DAYS = 14;
/** How much of a debt is left a day later; with it, last night is about 15% of two weeks. */
const KEPT = .87;
const ENOUGH_NIGHTS = 7;
/** With nothing newer than this there is no saying what is owed today. */
const STALE_DAYS = 3;
/** Under this, a day's sleep is more often a watch taken off or a nap than a night. It counts as not recorded. */
const SHORTEST_NIGHT = 3 * HOUR;
/** A longer sleep than that is still a nap when it is under this and at the other end of the day from the person's nights. */
const LONGEST_NAP = 5 * HOUR, FAR_FROM_NIGHT = 6;
/**
 * The review behind "a short night costs some strength" calls 6 hours or less sleep loss (Craven and others, 2022).
 * Someone who needs little sleep has to miss at least an hour of it.
 */
const isShort = (asleep: number | undefined, need: number) => asleep !== undefined && asleep <= Math.min(6 * HOUR, need - HOUR);

/** What a person can set as the sleep they need, in milliseconds. */
export const SLEEP_NEED = { least: 5 * HOUR, most: 11 * HOUR, step: 15 * MINUTE } as const;
/** The middle of the National Sleep Foundation's range: 8 to 10 hours for teenagers, 7 to 9 for adults, 7 to 8 from 65 on. */
export function usualNeed(birthYear: number | undefined, now: number): number {
  const years = birthYear === undefined ? 30 : new Date(now).getFullYear() - birthYear;
  return years < 18 ? 9 * HOUR : years > 65 ? 7.5 * HOUR : 8 * HOUR;
}
export const isSleepNeed = (value: unknown): value is number => typeof value === 'number' && value >= SLEEP_NEED.least && value <= SLEEP_NEED.most;

type Slept = Night & { readonly asleep: number };
/** The nights of the last two weeks that say how long someone slept, oldest first. */
function recent(nights: readonly Night[], now: number): Slept[] {
  const slept = nights.filter((night): night is Slept => night.asleep !== undefined && night.asleep >= SHORTEST_NIGHT && night.at <= now && daysBetween(night.at, now) < SLEEP_DAYS);
  if (!slept.length) return [];
  const usual = middle(slept.map(midSleep)).at, apart = (night: Night) => { const gap = Math.abs(midSleep(night) - usual); return Math.min(gap, 24 - gap); };
  return slept.filter(night => night.asleep >= LONGEST_NAP || apart(night) < FAR_FROM_NIGHT);
}
/** Today's sleep when it is too little to be taken for a night, so that a screen can say it was left out. */
export function leftOut(nights: readonly Night[], now: number): number | undefined {
  const today = nights.find(night => daysBetween(night.at, now) === 0 && night.at <= now);
  return today?.asleep !== undefined && !recent(nights, now).some(night => night.at === today.at) ? today.asleep : undefined;
}

export interface SleepDebt { /** In milliseconds, never below zero. */ readonly owed: number; /** Nights it was worked out from, of the last 14. */ readonly nights: number }
/**
 * Sleep missed against what the person needs. Each night adds its shortfall and a longer one pays some back; what is
 * left fades a little every day, so recent nights count most. A night without a record changes nothing. Absent with
 * fewer than seven recorded nights or none lately.
 */
export function sleepDebt(nights: readonly Night[], need: number, now: number): SleepDebt | undefined {
  const known = recent(nights, now), latest = known.at(-1);
  if (!latest || known.length < ENOUGH_NIGHTS || daysBetween(latest.at, now) >= STALE_DAYS) return undefined;
  let owed = 0, before = known[0].at;
  for (const night of known) {
    owed = Math.max(0, owed * KEPT ** daysBetween(before, night.at) + need - night.asleep);
    before = night.at;
  }
  return { owed: owed * KEPT ** Math.max(0, daysBetween(before, now) - 1), nights: known.length };
}

/** Hours on this device's clock, 0 to 24. */
const clock = (at: number) => { const date = new Date(at); return date.getHours() + date.getMinutes() / 60; };
const midSleep = (night: Night) => clock((night.start + gotUp(night)) / 2);
/** The middle of several times of day, which may sit on both sides of midnight, and how alike they are, 0 to 1. */
function middle(hours: readonly number[]): { at: number; alike: number } {
  const turn = 2 * Math.PI / 24, x = hours.reduce((sum, hour) => sum + Math.cos(hour * turn), 0) / hours.length, y = hours.reduce((sum, hour) => sum + Math.sin(hour * turn), 0) / hours.length;
  return { at: (Math.atan2(y, x) / turn + 24) % 24, alike: Math.hypot(x, y) };
}
/** Bedtimes spread by more than about two and a half hours leave no body clock to follow. */
const ALIKE = .8;

// SAFTE's constants, in its own units: the reserve in minutes' worth, the result as a percentage.
const FULL = 2880, USED = .5, FILL = .00262, FASTEST = 3.4, DROWSE = .55, SWING = 7, SWING_TIRED = 5, GROGGY = 5;
/** The model gives no plain curve for the first two hours; this one is nearly gone after them. */
const GROGGY_HOURS = .66;
/** The model's clock peaks at 18:00 for someone asleep from 23:00 to 7:00, so 15 hours after the middle of their sleep. */
const PEAK_AFTER_MIDSLEEP = 15;
const swing = (hour: number, peak: number) => Math.cos(2 * Math.PI * (hour - peak) / 24) + .5 * Math.cos(4 * Math.PI * (hour - peak - 3) / 24);
/** The reserve on waking, after nights of these lengths that all end at the same hour. */
function reserve(asleep: readonly number[], wake: number, peak: number): number {
  const step = 10;
  let left = FULL;
  for (const ms of asleep) {
    const slept = ms / MINUTE;
    left -= USED * (24 * 60 - slept);
    for (let minute = 0; minute < slept; minute += step) {
      const speed = Math.min(FASTEST, FILL * (FULL - left) - DROWSE * swing(wake - (slept - minute) / 60, peak));
      left = Math.min(FULL, left + Math.max(0, speed) * step);
    }
  }
  return left;
}

export type Phase = 'waking' | 'first' | 'dip' | 'second' | 'down' | 'between';
export interface Stretch { readonly phase: Exclude<Phase, 'between'>; readonly start: number; readonly end: number }
/** `level` is what the model expects; `rested` the same moment for someone with no sleep owed. Both run from about 75 to 100. */
export interface EnergyPoint { readonly at: number; readonly level: number; readonly rested: number }
export interface EnergyDay {
  /** When they woke, and when they would need to be asleep to wake at the same time tomorrow. */
  readonly wake: number; readonly bed: number;
  /** No sleep was recorded for today, so their usual waking time stands in. */ readonly guessed: boolean;
  /** Last night's sleep, when it was recorded. */ readonly slept?: number;
  /** Last night was short enough to cost some strength. */ readonly short: boolean;
  readonly points: readonly EnergyPoint[];
  readonly stretches: readonly Stretch[];
}
const STEP = 10 * MINUTE, AROUND = 75 * MINUTE;
/** Someone up this long after a recorded night is still in that day, also past midnight. */
const LONGEST_DAY = 20 * HOUR;
/** Up this much before the usual time, with no sleep recorded yet, is an early morning and not the end of a long day. */
const EARLY = 3 * HOUR;

/** The day someone is in, from waking to bedtime. Absent without enough nights, or when bedtimes are too mixed. */
export function energyDay(nights: readonly Night[], need: number, now: number): EnergyDay | undefined {
  const known = recent(nights, now).filter(night => gotUp(night) <= now), latest = known.at(-1);
  if (!latest || known.length < ENOUGH_NIGHTS || daysBetween(latest.at, now) >= STALE_DAYS) return undefined;
  const sleep = middle(known.map(midSleep));
  if (sleep.alike < ALIKE) return undefined;
  const guessed = now - gotUp(latest) > LONGEST_DAY, usual = middle(known.map(night => clock(gotUp(night)))).at;
  let wake = gotUp(latest);
  if (guessed) {
    const at = new Date(now); at.setHours(Math.floor(usual), Math.round(usual % 1 * 60), 0, 0);
    if (at.getTime() - now > EARLY) at.setDate(at.getDate() - 1);
    wake = Math.min(at.getTime(), now);
  }
  const peak = sleep.at + PEAK_AFTER_MIDSLEEP, hour = clock(wake), byDay = new Map(known.map(night => [daysBetween(night.at, wake), night.asleep]));
  // A night without a record counts as enough sleep, so a gap never makes the day look worse.
  const slept = Array.from({ length: SLEEP_DAYS }, (_, i) => byDay.get(SLEEP_DAYS - 1 - i) ?? need);
  const enough = reserve(slept.map(() => need), hour, peak), now0 = Math.min(FULL, FULL - enough + reserve(slept, hour, peak));
  const level = (from: number, up: number) => { const left = from - USED * 60 * up;
    return 100 * left / FULL + swing(hour + up, peak) * (SWING + SWING_TIRED * (FULL - left) / FULL) - GROGGY * Math.exp(-up / GROGGY_HOURS); };
  const bed = wake + 24 * HOUR - need, points: EnergyPoint[] = [];
  for (let at = wake; at <= bed; at += STEP) { const up = (at - wake) / HOUR; points.push({ at, level: level(now0, up), rested: level(FULL, up) }); }
  return { wake, bed, guessed, ...(guessed ? {} : { slept: latest.asleep }), short: !guessed && isShort(latest.asleep, need), points, stretches: stretchesOf(points, wake, bed) };
}

function stretchesOf(points: readonly EnergyPoint[], wake: number, bed: number): Stretch[] {
  const turns = (sign: 1 | -1) => points.filter((point, i) => i > 0 && i < points.length - 1 && (point.level - points[i - 1].level) * sign > 0 && (points[i + 1].level - point.level) * sign <= 0);
  const peaks = turns(1), dip = turns(-1).find(low => low.at < bed - 3 * HOUR), first = peaks.find(peak => !dip || peak.at < dip.at), second = dip && peaks.find(peak => peak.at > dip.at);
  const marked = [{ phase: 'waking' as const, start: wake, end: wake + HOUR }, ...([['first', first], ['dip', dip], ['second', second]] as const)
    .flatMap(([phase, point]) => point ? [{ phase, start: point.at - AROUND, end: point.at + AROUND }] : []), { phase: 'down' as const, start: bed - 2 * HOUR, end: bed }];
  // Close neighbours share the time between them, so a moment is only ever in one.
  return marked.map((item, i) => ({ ...item, start: Math.max(item.start, marked[i - 1]?.end ?? item.start), end: Math.min(item.end, bed) })).filter(item => item.end > item.start);
}
export const phaseAt = (day: EnergyDay, at: number): Stretch | undefined => day.stretches.find(item => at >= item.start && at < item.end);

/** Whether the sleep behind today is short enough to offer a lighter workout: a short last night, or a whole night owed. */
export function runningShort(day: EnergyDay | undefined, debt: SleepDebt | undefined, need: number): 'night' | 'debt' | undefined {
  return day?.short ? 'night' : debt && debt.owed >= need ? 'debt' : undefined;
}
/**
 * The peak to train in: the second, when some people lift a little more; after a short night the first, because the
 * strength lost to sleep shows mostly later in the day. Once that one is over, the next. Absent when both are.
 */
export function bestStretch(day: EnergyDay, now: number): Stretch | undefined {
  const left = day.stretches.filter(item => (item.phase === 'first' || item.phase === 'second') && item.end > now + 15 * MINUTE);
  return day.short ? left[0] : left.at(-1);
}
/** 0 in a tired person's low hours and 1 at a rested peak, for the light on the body. */
export const brightness = (level: number) => Math.min(1, Math.max(0, (level - 88) / 9));
export function levelAt(day: EnergyDay, at: number): number {
  const i = Math.round((at - day.wake) / STEP);
  return day.points[Math.max(0, Math.min(day.points.length - 1, i))].level;
}
