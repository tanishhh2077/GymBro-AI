import { cardioName, HEALTH_METRICS, type CardioSession, type HealthMetric, type Night } from '@/core/health';
import { daysBetween } from '@/core/liftPlan';
import type { WeightUnit } from '@/types/workout';
import { shortDate } from '@/home/homeText';

const MINUTE = 60_000, KM = 1000, MILE = 1609.344, POUND = .45359237;
const number = (value: number, decimals: number) => value.toLocaleString(undefined, { maximumFractionDigits: decimals });
/** People who lift in pounds read distance in miles and temperature in Fahrenheit. */
export const distanceText = (metres: number, unit: WeightUnit) => unit === 'lb' ? `${number(metres / MILE, 1)} mi` : `${number(metres / KM, 1)} km`;

/** A day's number the way a person says it: "52 bpm", "9,214", "7.4 km". */
export function metricText(name: HealthMetric, value: number, unit: WeightUnit): string {
  const metric = HEALTH_METRICS[name];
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
/** "Last night" on the morning it ended, then its date. */
export const nightName = (night: Pick<Night, 'at'>, now: number) => daysBetween(night.at, now) === 0 ? 'Last night' : shortDate(night.at);

/** "Run, 5.2 km", or its length when no distance was recorded. */
export const sessionText = (session: CardioSession, unit: WeightUnit) =>
  `${cardioName(session.kind)}, ${session.metres === undefined ? lengthText(session.seconds * 1000) : distanceText(session.metres, unit)}`;
