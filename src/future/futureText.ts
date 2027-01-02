import { plateStep, type Range } from '@/core/forecast';
import { plainNumber } from '@/core/weightDisplay';
import { shownNumber } from '@/core/bodyNumbers';
import { BODY_FORECAST } from '@/core/futureBody';
import type { WeightUnit } from '@/types/workout';

const number = (value: number) => plainNumber(Math.round(value * 100) / 100);
export const rangeText = ({ low, high }: Range, unit: WeightUnit) => `${number(low)} to ${number(high)} ${unit}`;
export const rangeNumbers = ({ low, high }: Range) => `${number(low)}–${number(high)}`;
export const weightText = (value: number, unit: WeightUnit) => `${number(value)} ${unit}`;
export const repsText = (reps: number) => reps === 1 ? '1 rep' : `${reps} reps`;
/** Half days are as fine as a habit gets. */
export function daysText(days: number): string {
  if (days <= 0) return 'No training lately';
  const near = Math.max(.5, Math.round(days * 2) / 2);
  return near === 1 ? '1 day a week' : `${plainNumber(near)} days a week`;
}
/** How one future compares with the other, in whole kilos or pounds. Where a choice hardly matters, it says what does. */
export function gapText(now: Range, other: Range, unit: WeightUnit, /** The same date after stopping today. */ stopped: Range): string {
  const gap = Math.round(Math.abs(other.middle - now.middle)), step = plateStep(now.middle, unit), kept = Math.round((now.middle - stopped.middle) / step) * step;
  if (gap < step) return `About the same as if nothing changes.${kept > 0 ? ` Stopping for good would probably cost you about ${number(kept)} ${unit} by then.` : ''}`;
  return `About ${gap} ${unit} ${other.middle > now.middle ? 'ahead' : 'behind'} by then. ${other.low < now.high && now.low < other.high ? 'The ranges overlap, so it could still go either way.' : 'The ranges don’t overlap, so the gap is likely to show.'}`;
}
const ROUND = { arm: 'upper arm', forearm: 'forearm', chest: 'chest', shoulders: 'shoulders', neck: 'neck', thigh: 'thigh', hips: 'hips', calf: 'calf' } as const;
/** How much more the second body measures than the first at one place, given in centimetres, as a range because people respond so differently. */
export function bodyText(wider: number, tape: keyof typeof ROUND, unit: WeightUnit): string {
  const step = unit === 'kg' ? .5 : .25, gap = Math.abs(shownNumber('chest', wider, unit));
  if (gap < step / 2) return 'Your body would look almost the same either way.';
  const high = Math.ceil(gap * BODY_FORECAST.most / step - 1e-9) * step, low = Math.floor(gap * BODY_FORECAST.least / step + 1e-9) * step;
  return `Round the ${ROUND[tape]}, your body is likely ${low ? `${number(low)} to ${number(high)}` : `up to ${number(high)}`}\u00a0${unit === 'kg' ? 'cm' : 'in'} ${wider > 0 ? 'larger' : 'smaller'} than if nothing changes.${Math.abs(wider) < 3 ? ' A change that small is hard to see.' : ''}`;
}
