import { formatWeight } from '@/core/weightDisplay';
import type { WeightUnit } from '@/types/workout';

/**
 * The saved-unit text and, separately, the display-only converted value (null for plain bodyweight).
 * `inSentence` gives "bodyweight" for text that continues a sentence, e.g. "8 reps at bodyweight".
 */
export function weightParts(weight: number, unit: WeightUnit, bodyweight = false,
  { inSentence = false }: { inSentence?: boolean } = {}): { text: string; alternate: string | null } {
  const text = formatWeight(weight, unit, { bodyweight, inSentence });
  const full = formatWeight(weight, unit, { bodyweight, alternate: true });
  // "−30 lb · −13.5 kg assist": the primary text already says "assist".
  const alternate = full.split(' · ')[1]?.replace(/ assist$/, '') ?? null;
  return { text, alternate };
}

/**
 * One exact progress or goal group, e.g. "Pull-up (lb, bodyweight)". `spelling` numbers a name that looks
 * like another saved name (see nameSpellings), e.g. "Bench press (kg, spelling 2)".
 */
export function groupLabel(group: { name: string; unit: WeightUnit; bodyweight?: boolean }, spelling?: number): string {
  return `${group.name} (${group.unit}${group.bodyweight ? ', bodyweight' : ''}${spelling ? `, spelling ${spelling}` : ''})`;
}
