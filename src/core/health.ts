/**
 * What the app makes of Apple Health records: checked numbers by day, nights of sleep and cardio sessions.
 * The records come from `ios/App/App/HealthPlugin.swift`, stay in memory and are never saved, backed up or synced.
 *
 * Nothing here judges health. A number is shown as recorded, next to the person's own usual when there are enough days
 * for one. A day without a record stays absent and is never counted as zero.
 */
import { daysBetween } from './liftPlan';
import { weeklyWorkoutCounts } from './weeklyWorkoutCounts';

export type HealthGroup = 'sleep' | 'heart' | 'movement' | 'food' | 'body';
interface Metric {
  readonly label: string; readonly group: HealthGroup; readonly unit: string; readonly decimals: number;
  /** Values outside these cannot be readings of this kind and are left out. They are not healthy ranges. */
  readonly least: number; readonly most: number;
  /** Adds up over a day, so today's is not finished yet. */
  readonly total?: true;
  /** Health stores shares from 0 to 1. */
  readonly share?: true;
}
const METRICS = {
  restingHeartRate: { label: 'Resting heart rate', group: 'heart', unit: 'bpm', decimals: 0, least: 20, most: 250 },
  heartRateVariability: { label: 'Heart rate variability', group: 'heart', unit: 'ms', decimals: 0, least: 1, most: 500 },
  vo2Max: { label: 'Cardio fitness', group: 'heart', unit: 'VO₂ max', decimals: 1, least: 5, most: 100 },
  heartRateRecovery: { label: 'Heart rate recovery', group: 'heart', unit: 'bpm', decimals: 0, least: 1, most: 150 },
  walkingHeartRate: { label: 'Walking heart rate', group: 'heart', unit: 'bpm', decimals: 0, least: 20, most: 250 },
  bloodOxygen: { label: 'Blood oxygen', group: 'heart', unit: '%', decimals: 0, least: 50, most: 100, share: true },
  breathingRate: { label: 'Breaths a minute', group: 'sleep', unit: '', decimals: 1, least: 3, most: 60 },
  wristTemperature: { label: 'Wrist temperature', group: 'sleep', unit: '°C', decimals: 1, least: 20, most: 45 },
  daylight: { label: 'Time in daylight', group: 'sleep', unit: 'min', decimals: 0, least: 0, most: 1440, total: true },
  steps: { label: 'Steps', group: 'movement', unit: '', decimals: 0, least: 0, most: 200_000, total: true },
  walkRunDistance: { label: 'Walking and running', group: 'movement', unit: 'm', decimals: 0, least: 0, most: 400_000, total: true },
  cycleDistance: { label: 'Cycling', group: 'movement', unit: 'm', decimals: 0, least: 0, most: 1_500_000, total: true },
  swimDistance: { label: 'Swimming', group: 'movement', unit: 'm', decimals: 0, least: 0, most: 150_000, total: true },
  exerciseMinutes: { label: 'Exercise', group: 'movement', unit: 'min', decimals: 0, least: 0, most: 1440, total: true },
  activeEnergy: { label: 'Active energy', group: 'movement', unit: 'kcal', decimals: 0, least: 0, most: 20_000, total: true },
  energyEaten: { label: 'Energy eaten', group: 'food', unit: 'kcal', decimals: 0, least: 0, most: 20_000, total: true },
  protein: { label: 'Protein', group: 'food', unit: 'g', decimals: 0, least: 0, most: 1500, total: true },
  carbohydrate: { label: 'Carbs', group: 'food', unit: 'g', decimals: 0, least: 0, most: 3000, total: true },
  fat: { label: 'Fat', group: 'food', unit: 'g', decimals: 0, least: 0, most: 1500, total: true },
  water: { label: 'Water', group: 'food', unit: 'ml', decimals: 0, least: 0, most: 30_000, total: true },
  weight: { label: 'Weight', group: 'body', unit: 'kg', decimals: 1, least: 20, most: 500 },
  bodyFat: { label: 'Body fat', group: 'body', unit: '%', decimals: 1, least: 1, most: 80, share: true },
} as const satisfies Record<string, Metric>;
export type HealthMetric = keyof typeof METRICS;
export const HEALTH_METRICS: Readonly<Record<HealthMetric, Metric>> = METRICS;
export const METRIC_NAMES = Object.keys(METRICS) as HealthMetric[];

/** One day's number; `at` is when that local day began. */
export interface HealthPoint { readonly at: number; readonly value: number }
const STAGES = ['in-bed', 'awake', 'asleep', 'light', 'deep', 'rem'] as const;
type Stage = typeof STAGES[number];
interface Span { readonly start: number; readonly end: number }
interface Sourced extends Span { /** The device or app, as Health names it. */ readonly source: string; readonly app: string }
export interface SleepRecord extends Sourced { readonly stage: Stage }
const CARDIO = { run: 'Run', walk: 'Walk', hike: 'Hike', ride: 'Ride', swim: 'Swim', row: 'Row', elliptical: 'Elliptical', stairs: 'Stairs', 'jump-rope': 'Jump rope', intervals: 'Intervals', mixed: 'Mixed cardio', sport: 'Sport' } as const;
const OTHER_KINDS = ['strength', 'core', 'mobility', 'other'] as const;
export type CardioKind = keyof typeof CARDIO;
export interface HealthWorkout extends Sourced {
  readonly id: string; readonly kind: CardioKind | typeof OTHER_KINDS[number]; readonly seconds: number;
  readonly metres?: number; readonly energy?: number; readonly heartRate?: number;
}
export type CardioSession = HealthWorkout & { readonly kind: CardioKind };
export interface HealthReading {
  /** When the first day read began. */ readonly from: number;
  readonly readAt: number;
  readonly daily: Readonly<Partial<Record<HealthMetric, readonly HealthPoint[]>>>;
  readonly sleep: readonly SleepRecord[];
  readonly mindful: readonly Sourced[];
  readonly workouts: readonly HealthWorkout[];
  /** Kinds of record Health could not give this time, which is not the same as having none. */
  readonly failed: readonly string[];
}

export class HealthReadingError extends Error { override name = 'HealthReadingError'; }
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Checks what came over from the phone. A broken answer is refused; one odd record from some app is only left out. */
export function parseHealthReading(raw: unknown): HealthReading {
  if (!isObject(raw) || !isNumber(raw.from) || !isNumber(raw.readAt) || !isObject(raw.daily)) throw new HealthReadingError('Apple Health gave an answer this app does not know.');
  const rows = (value: unknown): Record<string, unknown>[] => {
    if (!Array.isArray(value)) throw new HealthReadingError('Apple Health gave an answer this app does not know.');
    return value.filter(isObject);
  };
  const { from, readAt } = raw, daily: Partial<Record<HealthMetric, HealthPoint[]>> = {};
  for (const name of METRIC_NAMES) {
    if (raw.daily[name] === undefined) continue;
    const { least, most, share } = HEALTH_METRICS[name];
    const points = rows(raw.daily[name]).flatMap(({ at, value }) => {
      if (!isNumber(at) || !isNumber(value)) return [];
      const shown = share ? value * 100 : value;
      return shown >= least && shown <= most ? [{ at, value: shown }] : [];
    }).sort((a, b) => a.at - b.at);
    if (points.length) daily[name] = points;
  }
  const sourced = (row: Record<string, unknown>): Sourced[] => isNumber(row.start) && isNumber(row.end) && row.end > row.start && row.start <= readAt
    && typeof row.source === 'string' && typeof row.app === 'string' ? [{ start: row.start, end: row.end, source: row.source, app: row.app }] : [];
  const optional = (row: Record<string, unknown>, key: string, most: number) => { const value = row[key]; return isNumber(value) && value > 0 && value <= most ? { [key]: value } : {}; };
  return {
    from, readAt, daily,
    sleep: rows(raw.sleep).flatMap(row => STAGES.includes(row.stage as Stage) ? sourced(row).map(span => ({ ...span, stage: row.stage as Stage })) : []),
    mindful: rows(raw.mindful).flatMap(sourced),
    workouts: rows(raw.workouts).flatMap(row => {
      const { id, kind, seconds } = row;
      if (typeof id !== 'string' || !isNumber(seconds) || seconds <= 0) return [];
      const known = typeof kind === 'string' && (kind in CARDIO || (OTHER_KINDS as readonly string[]).includes(kind)) ? kind as HealthWorkout['kind'] : 'other';
      return sourced(row).map(span => ({ ...span, id, kind: known, seconds, ...optional(row, 'metres', 2_000_000), ...optional(row, 'energy', 50_000), ...optional(row, 'heartRate', 250) }));
    }),
    failed: Array.isArray(raw.failed) ? raw.failed.filter(name => typeof name === 'string') : [],
  };
}

export const hasHealthRecords = (reading: HealthReading) => METRIC_NAMES.some(name => reading.daily[name]) || reading.sleep.length + reading.workouts.length + reading.mindful.length > 0;

const USUAL_DAYS = 28, ENOUGH_DAYS = 7;
/** The middle value of the four weeks before the latest day; absent with fewer than seven recorded days, which would say little. */
export function usual(points: readonly HealthPoint[]): number | undefined {
  const latest = points.at(-1);
  if (!latest) return undefined;
  const values = points.slice(0, -1).filter(point => daysBetween(point.at, latest.at) <= USUAL_DAYS).map(point => point.value).sort((a, b) => a - b);
  if (values.length < ENOUGH_DAYS) return undefined;
  const middle = values.length / 2;
  return values.length % 2 ? values[Math.floor(middle)] : (values[middle - 1] + values[middle]) / 2;
}

const dayOf = (at: number) => { const day = new Date(at); day.setHours(0, 0, 0, 0); return day.getTime(); };
/** Sorted spans without overlap that cover the same moments. */
function union(spans: readonly Span[]): Span[] {
  const merged: { start: number; end: number }[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end); else merged.push({ start: span.start, end: span.end });
  }
  return merged;
}
const length = (spans: readonly Span[]) => spans.reduce((sum, { start, end }) => sum + end - start, 0);
/** How much `spans` add to the moments already `covered`. */
const added = (spans: readonly Span[], covered: readonly Span[]) => length(union([...covered, ...spans])) - length(union(covered));

export interface SleepStages { readonly deep: number; readonly rem: number; readonly light: number; readonly awake: number }
/** Times are in milliseconds. */
export interface Night {
  /** When the day it ended on began. */ readonly at: number;
  /** The main sleep of that day, from falling asleep to waking, or the time in bed when that is all there is. */
  readonly start: number; readonly end: number;
  /** Absent when only time in bed was recorded: an iPhone without a watch does not know when its owner slept. */
  readonly asleep?: number;
  /** When they got up for good, if they slept again soon after the main sleep ended. */ readonly up?: number;
  /** The part of `asleep` outside the main sleep, such as a nap. */ readonly other: number;
  readonly inBed?: number;
  /** Absent when the source does not tell stages apart. */ readonly stages?: SleepStages;
  readonly source: string;
}
/** A longer gap than this starts another sleep. */
const SLEEP_GAP = 2 * 60 * 60 * 1000;

/** Back to sleep sooner than this is the same night in two parts; later is a nap. */
const SAME_NIGHT = 3 * 60 * 60 * 1000;
export const gotUp = (night: Night) => night.up ?? night.end;

/** One sleep as one source recorded it. */
function sleepFrom(records: readonly SleepRecord[]) {
  const of = (...stages: Stage[]) => records.filter(record => stages.includes(record.stage));
  // A named stage wins over plain "asleep" and a moment counts once. Time awake is taken out first.
  const awake = of('awake'), deep = added(of('deep'), awake), rem = added(of('rem'), [...awake, ...of('deep')]), light = added(of('light'), [...awake, ...of('deep', 'rem')]);
  const slept = of('asleep', 'light', 'deep', 'rem'), asleep = added(slept, awake), staged = deep + rem + light > 0;
  const start = Math.min(...slept.map(record => record.start)), end = Math.max(...slept.map(record => record.end));
  const within = union(awake).map(span => ({ start: Math.max(span.start, start), end: Math.min(span.end, end) })).filter(span => span.end > span.start);
  return { asleep, staged, start, end, inBed: of('in-bed'), source: records[0].source,
    // Sleep without a stage next to staged sleep would make the parts fall short of the whole.
    ...(staged && Math.abs(asleep - deep - rem - light) < 60_000 ? { stages: { deep, rem, light, awake: length(within) } } : {}) };
}

/**
 * Sleep by the day it ended on, oldest first. A watch, a phone and a sleep app can all record the same night, so each
 * sleep is taken from one source, never added up: one that knows the stages, then the one that saw the most sleep.
 */
export function nights(reading: Pick<HealthReading, 'sleep' | 'from'>): readonly Night[] {
  const sleeps: SleepRecord[][] = [];
  let until = -Infinity;
  for (const record of [...reading.sleep].sort((a, b) => a.start - b.start)) {
    if (record.start - until > SLEEP_GAP) sleeps.push([]);
    sleeps.at(-1)!.push(record); until = Math.max(until, record.end);
  }
  const days = new Map<number, Night>();
  for (const records of sleeps) {
    const bySource = new Map<string, SleepRecord[]>();
    for (const record of records) { const key = `${record.app}\n${record.source}`; bySource.set(key, [...bySource.get(key) ?? [], record]); }
    const sources = [...bySource.values()].map(sleepFrom);
    const best = sources.filter(source => source.asleep > 0).sort((a, b) => Number(b.staged) - Number(a.staged) || b.asleep - a.asleep || (a.source < b.source ? -1 : 1))[0];
    const bed = best?.inBed.length ? best : sources.filter(source => source.inBed.length).sort((a, b) => length(union(b.inBed)) - length(union(a.inBed)))[0];
    const inBed = bed && { inBed: length(union(bed.inBed)) };
    let night: Night;
    if (best) night = { at: dayOf(best.end), start: best.start, end: best.end, asleep: best.asleep, other: 0, ...inBed, ...(best.stages ? { stages: best.stages } : {}), source: best.source };
    else if (bed) { const spans = union(bed.inBed); night = { at: dayOf(spans.at(-1)!.end), start: spans[0].start, end: spans.at(-1)!.end, other: 0, ...inBed, source: bed.source }; }
    else continue;
    if (night.at < reading.from) continue;
    const before = days.get(night.at);
    if (!before) { days.set(night.at, night); continue; }
    const [main, rest] = (night.asleep ?? 0) > (before.asleep ?? 0) - before.other ? [night, before] : [before, night];
    const other = before.other + (rest === before ? (before.asleep ?? 0) - before.other : night.asleep ?? 0);
    const own = (main.asleep ?? 0) - main.other;
    // Sleeps come in order, so `night` is the later one. Time in bed alone does not say anyone slept.
    const up = night.asleep !== undefined && night.start - gotUp(before) <= SAME_NIGHT ? night.end : main === night ? undefined : before.up;
    days.set(night.at, { ...main, ...(up !== undefined && up !== main.end ? { up } : {}), ...(main.asleep === undefined ? {} : { asleep: own + other }), other });
  }
  return [...days.values()].sort((a, b) => a.at - b.at);
}

const overlap = (a: Span, b: Span) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
const detail = (workout: HealthWorkout) => Number(workout.metres !== undefined) + Number(workout.heartRate !== undefined) + Number(workout.energy !== undefined);

/** Cardio, newest first. A run saved by both a watch and an app such as Strava counts once, as the fuller record. */
export function cardioSessions(reading: Pick<HealthReading, 'workouts'>): readonly CardioSession[] {
  const kept: CardioSession[] = [];
  const cardio = reading.workouts.filter((workout): workout is CardioSession => workout.kind in CARDIO);
  for (const workout of [...cardio].sort((a, b) => detail(b) - detail(a) || b.seconds - a.seconds || (a.id < b.id ? -1 : 1))) {
    const again = kept.some(other => other.app !== workout.app && overlap(other, workout) > Math.min(other.end - other.start, workout.end - workout.start) / 2);
    if (!again) kept.push(workout);
  }
  return kept.sort((a, b) => b.start - a.start);
}
export const cardioName = (kind: CardioKind) => CARDIO[kind];

/** Whole minutes of cardio that began since the week did. */
export function cardioMinutesThisWeek(sessions: readonly CardioSession[], now: number): number {
  const [{ start }] = weeklyWorkoutCounts([], now, 1);
  return Math.round(sessions.filter(session => session.start >= start).reduce((sum, session) => sum + session.seconds, 0) / 60);
}

/** Minutes of mindfulness on the day of `now`; absent when nothing was recorded. */
export function mindfulMinutesToday(reading: Pick<HealthReading, 'mindful'>, now: number): number | undefined {
  const today = reading.mindful.filter(span => dayOf(span.end) === dayOf(now));
  return today.length ? Math.round(length(union(today)) / 60_000) : undefined;
}
