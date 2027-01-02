import type { Range } from '@/core/forecast';
import { plainNumber } from '@/core/weightDisplay';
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
/** How one future compares with the other, in whole kilos or pounds. */
export function gapText(now: Range, other: Range, unit: WeightUnit): string {
  const gap = Math.round(Math.abs(other.middle - now.middle));
  if (!gap) return 'About the same as if nothing changes.';
  return `About ${gap} ${unit} ${other.middle > now.middle ? 'ahead' : 'behind'} by then. ${other.low < now.high && now.low < other.high ? 'The ranges overlap, so it could still go either way.' : 'The ranges don’t overlap, so the gap is likely to show.'}`;
}
