import type { FrameName } from '@/body3d/bodyView';
import { BODY_LIMITS, shownNumber, type BodyField } from '@/core/bodyNumbers';
import type { WeightUnit } from '@/types/workout';

interface FieldText { label: string; /** How to measure it. */ how: string; frame: FrameName }
export const FIELD_TEXT: Record<BodyField, FieldText> = {
  height: { label: 'Height', how: 'Without shoes.', frame: 'all' },
  weight: { label: 'Weight', how: 'At about the same time of day each time.', frame: 'all' },
  neck: { label: 'Neck', how: 'Just below the Adam’s apple. Keep the tape level and loose.', frame: 'chest' },
  shoulders: { label: 'Shoulders', how: 'All the way round, over the widest part of both shoulders, arms by your sides.', frame: 'shoulders' },
  chest: { label: 'Chest', how: 'Round the fullest part and across your upper back, after a normal breath out.', frame: 'chest' },
  arm: { label: 'Upper arm', how: 'Halfway between shoulder and elbow, with the arm relaxed.', frame: 'arms' },
  waist: { label: 'Waist', how: 'Level with your navel, standing relaxed, after a normal breath out.', frame: 'core' },
  hips: { label: 'Hips', how: 'Round the widest part, feet together.', frame: 'legs' },
  thigh: { label: 'Thigh', how: 'Just below the crease of your buttock, weight on both feet.', frame: 'legs' },
  calf: { label: 'Calf', how: 'Round the widest part, standing.', frame: 'legs' },
};
const tidy = (value: number) => String(Math.round(value * 10) / 10);
export const unitName = (field: BodyField, unit: WeightUnit) => field === 'weight' ? unit : unit === 'kg' ? 'cm' : 'in';
/** The number alone, as it goes in a text field. */
export const numberText = (field: BodyField, value: number, unit: WeightUnit) => tidy(shownNumber(field, value, unit));
/** The number with its unit; a height in feet and inches where those are used. */
export function amountText(field: BodyField, value: number, unit: WeightUnit): string {
  if (field !== 'height' || unit === 'kg') return `${numberText(field, value, unit)} ${unitName(field, unit)}`;
  const inches = Math.round(shownNumber(field, value, unit) * 2) / 2;
  return `${Math.floor(inches / 12)} ft ${tidy(inches % 12)} in`;
}
/** An estimate, in whole numbers so it doesn't look measured. */
export const guessText = (field: BodyField, value: number, unit: WeightUnit) => `${Math.round(shownNumber(field, value, unit))} ${unitName(field, unit)}`;
export const limitText = (field: BodyField, unit: WeightUnit) => `This works from ${guessText(field, BODY_LIMITS[field][0], unit)} to ${guessText(field, BODY_LIMITS[field][1], unit)}.`;
export function sinceStart(first: number, at: number): string {
  const days = Math.round((new Date(at).setHours(12, 0, 0, 0) - new Date(first).setHours(12, 0, 0, 0)) / 86_400_000);
  return !days ? 'The first one saved' : days < 14 ? `${days} ${days === 1 ? 'day' : 'days'} after the first` : `${Math.round(days / 7)} weeks after the first`;
}
export const dayText = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
