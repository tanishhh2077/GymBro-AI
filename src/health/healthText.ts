import { cardioName, HEALTH_METRICS, type CardioSession, type HealthMetric, type Night } from '@/core/health';
import { daysBetween } from '@/core/liftPlan';
import type { Phase } from '@/core/sleepEnergy';
import type { WeightUnit } from '@/types/workout';
import { shortDate } from '@/home/homeText';
import type { SleepDay } from './useSleepDay';

const MINUTE = 60_000, KM = 1000, MILE = 1609.344, POUND = .45359237;
const number = (value: number, decimals: number) => value.toLocaleString(undefined, { maximumFractionDigits: decimals });
/** People who lift in pounds read distance in miles and temperature in Fahrenheit. */
export const distanceText = (metres: number, unit: WeightUnit) => unit === 'lb' ? `${number(metres / MILE, 1)} mi` : `${number(metres / KM, 1)} km`;

/** Pools are measured in yards or metres, and so are the swimming goals. */
const swimText = (metres: number, unit: WeightUnit) => `${number(Math.round(metres / (unit === 'lb' ? .9144 : 1) / 10) * 10, 0)} ${unit === 'lb' ? 'yards' : 'm'}`;

/** A day's number the way a person says it: "52 bpm", "9,214", "7.4 km". */
export function metricText(name: HealthMetric, value: number, unit: WeightUnit): string {
  const metric = HEALTH_METRICS[name];
  if (name === 'swimDistance') return swimText(value, unit);
  if (metric.unit === 'm') return distanceText(value, unit);
  if (name === 'weight') return `${number(unit === 'lb' ? value / POUND : value, 1)} ${unit}`;
  if (name === 'wristTemperature') return unit === 'lb' ? `${number(value * 1.8 + 32, 1)} °F` : `${number(value, 1)} °C`;
  if (name === 'water' && value >= 1000) return `${number(value / 1000, 1)} l`;
  if (name === 'vo2Max') return number(value, 1);
  return `${number(value, metric.decimals)}${metric.unit === '%' ? '%' : metric.unit && ` ${metric.unit}`}`;
}

/** "2 below your usual", from the numbers as they are shown; empty when there is no usual yet. */
export function usualText(value: number, middle: number | undefined, decimals: number): string {
  if (middle === undefined) return '';
  const gap = Number(value.toFixed(decimals)) - Number(middle.toFixed(decimals));
  return Math.abs(gap) < .5 * 10 ** -decimals ? 'the same as your usual' : `${number(Math.abs(gap), decimals)} ${gap > 0 ? 'above' : 'below'} your usual`;
}

/** "7 h 12 min", "45 min", or "7 h 12" where there is little room. */
export function lengthText(ms: number, short = false): string {
  const minutes = Math.round(ms / MINUTE), hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest}${short ? '' : ' min'}` : `${hours} h`;
}
export const timeText = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const QUARTER = 15 * MINUTE;
/** An estimate has no business with minutes, so its times are to the quarter hour. */
export const aboutText = (at: number) => timeText(Math.round(at / QUARTER) * QUARTER);
/** "5:45 – 8:15 PM", likewise. */
export function rangeText(start: number, end: number): string {
  const round = (at: number) => new Date(Math.round(at / QUARTER) * QUARTER), from = round(start), to = round(end);
  // Across midnight the browser would add both dates.
  if (from.toDateString() !== to.toDateString()) return `${aboutText(start)} – ${aboutText(end)}`;
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).formatRange(from, to);
}
export const PHASE_NAMES: Record<Exclude<Phase, 'between'>, string> = { waking: 'Waking up', first: 'First peak', dip: 'Dip', second: 'Second peak', down: 'Winding down' };
/** Where someone is in their day: "First peak until 11 AM", or what the line does next. */
export function nowText({ day, now }: SleepDay): string {
  if (!day) return 'Last two weeks';
  if (now >= day.bed) return 'Past the time to be asleep';
  const here = day.stretches.find(item => now >= item.start && now < item.end);
  if (here) return `${PHASE_NAMES[here.phase]} until ${aboutText(here.end)}`;
  const next = day.stretches.find(item => item.start > now);
  return next ? `${PHASE_NAMES[next.phase]} from ${aboutText(next.start)}` : 'Today';
}
/** Why a lighter workout is offered. */
export const shortSleepText = ({ short, day }: SleepDay) => `${short === 'night' ? `You slept ${lengthText(day!.slept!)}.` : 'You are more than a night’s sleep behind.'} Many people lift a little less on short sleep and tire sooner.`;
/** The same on Home's one line. */
export const shortSleepNote = ({ short, day }: SleepDay) => `${short === 'night' ? `Slept ${lengthText(day!.slept!)}` : 'Behind on sleep'}, so go lighter if you like`;
export const LIGHTER_NOTE = { night: 'One set fewer of each after a short night', debt: 'One set fewer of each while you catch up on sleep' } as const;

/** "Last night" on the morning it ended, then its date. */
export const nightName = (night: Pick<Night, 'at'>, now: number) => daysBetween(night.at, now) === 0 ? 'Last night' : shortDate(night.at);

/** "Run, 5.2 km", or its length when no distance was recorded. */
export const sessionText = (session: CardioSession, unit: WeightUnit) =>
  `${cardioName(session.kind)}, ${session.metres === undefined ? lengthText(session.seconds * 1000) : session.kind === 'swim' ? swimText(session.metres, unit) : distanceText(session.metres, unit)}`;
