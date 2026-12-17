import type { WeightUnit } from '@/types/workout';
import { WorkoutError } from './workouts';

const POUNDS_PER_KILOGRAM = 2.20462262185;
const MINUS = '−';

/** Display-only conversion rounded to the nearest 0.5; converted values are never stored. */
function convert(weight: number, unit: WeightUnit): number {
  const value = unit === 'kg' ? weight * POUNDS_PER_KILOGRAM : weight / POUNDS_PER_KILOGRAM;
  // `|| 0` turns a rounded -0 into 0 so it never prints with a sign.
  return Math.round(value * 2) / 2 || 0;
}
function signed(weight: number, unit: WeightUnit): string {
  return `${weight > 0 ? '+' : weight < 0 ? MINUS : ''}${plainNumber(Math.abs(weight))} ${unit}`;
}

/** Most decimals written in ordinary notation; "0.00000000000000000001 kg" still fits a 360 px phone with Larger text. */
export const MOST_PLAIN_DECIMALS = 20;

/**
 * The shortest text that reads back as `value`. String() switches to exponent notation below 1e-6 and from 1e21
 * ("1e-10"), which reads as a code rather than a logged number, so the value is written in ordinary decimal notation.
 * Past MOST_PLAIN_DECIMALS the zeros alone would run off a phone screen, so such a value keeps scientific notation,
 * written "1E-25" as the body trend axis writes it.
 */
export function plainNumber(value: number): string {
  const text = String(value);
  const match = /^(-?)(\d)(?:\.(\d+))?e([+-])(\d+)$/.exec(text);
  if (!match) return text;
  const [, sign, lead, rest = '', direction, power] = match;
  const exponent = Number(power);
  if (direction === '-' && exponent + rest.length > MOST_PLAIN_DECIMALS) return text.toUpperCase();
  return direction === '-'
    ? `${sign}0.${'0'.repeat(exponent - 1)}${lead}${rest}`
    : `${sign}${lead}${rest}${'0'.repeat(exponent - rest.length)}`;
}

/**
 * Formats a logged load in its saved unit, e.g. "100 kg · 220.5 lb" with `alternate`. For a bodyweight
 * exercise the weight is added load: "Bodyweight", "+20 lb", or "−30 lb assist" for assisted (negative) weight.
 * `inSentence` gives "bodyweight" for text that continues a sentence, e.g. "8 reps at bodyweight.".
 */
export function formatWeight(weight: number, unit: WeightUnit, options: { bodyweight?: boolean; alternate?: boolean; inSentence?: boolean } = {}): string {
  if (!Number.isFinite(weight) || (unit !== 'kg' && unit !== 'lb')) throw new WorkoutError('validation', 'This weight cannot be displayed.');
  const other: WeightUnit = unit === 'kg' ? 'lb' : 'kg';
  if (!options.bodyweight) return `${plainNumber(weight)} ${unit}${options.alternate ? ` · ${convert(weight, unit)} ${other}` : ''}`;
  if (weight === 0) return options.inSentence ? 'bodyweight' : 'Bodyweight';
  const text = `${signed(weight, unit)}${options.alternate ? ` · ${signed(convert(weight, unit), other)}` : ''}`;
  return weight < 0 ? `${text} assist` : text;
}
