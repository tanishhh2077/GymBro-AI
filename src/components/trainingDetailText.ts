import type { WeightUnit, WorkoutSet } from '@/types/workout';
import { formatWeight } from '@/core/weightDisplay';

/** A count with its noun in the matching number: "1 rep", "8 reps", "1 exercise". */
export function countOf(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Seconds as a person says them: "45 sec", "1 min", "1 min 30 sec". */
export function durationText(seconds: number): string {
  const minutes = Math.floor(seconds / 60), rest = seconds % 60;
  return [minutes ? `${minutes} min` : '', rest || !minutes ? `${rest} sec` : ''].filter(Boolean).join(' ');
}
/** What one set counted: "8 reps", or "1 min 30 sec" for a set held for time. */
export function setAmount(set: WorkoutSet): string {
  return set.reps === undefined ? durationText(set.seconds) : countOf(set.reps, 'rep');
}

/** No-break spaces keep a short value such as "10 reps" or "109 kg" on one line; Larger text otherwise stranded the unit. */
export function unbroken(text: string): string {
  return text.replace(/ /g, '\u00a0');
}

/**
 * The text of `new Date(time).toLocaleString()` with a no-break space joining AM or PM to the time: Larger text on a
 * 320 px phone otherwise ended a line with "8:34:46" and started the next with "PM.". formatToParts only finds the day
 * period, because its spaces can differ from toLocaleString's (V8 gives U+202F there and a plain space here).
 */
export function localDateTime(time: number): string {
  const text = new Date(time).toLocaleString();
  const parts = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).formatToParts(time);
  const period = parts.find(part => part.type === 'dayPeriod')?.value;
  const at = period ? text.lastIndexOf(period) : -1;
  if (!period || at < 0) return text;
  // "8:34:46 PM" joins the space before the period; a period written first, as in Korean "오후 8:34:46", the one after.
  return at + period.length === text.length
    ? `${text.slice(0, at).replace(/\s+$/, '\u00a0')}${period}`
    : `${text.slice(0, at)}${period}${text.slice(at + period.length).replace(/^\s+/, '\u00a0')}`;
}

export const BODYWEIGHT_HELP = 'Use 0 for bodyweight only, a negative number for assistance.';
export const RPE_HELP = 'Rate of perceived exertion, 1 to 10 in steps of 0.5. Leave blank for none. It never changes records or volume.';

/**
 * Saved-unit text plus the converted unit, e.g. ["60 kg", "132.5 lb"], or ["−20 kg assist", "−44 lb assist"].
 * `inSentence` gives "bodyweight" mid-line, as in the set line "8 reps × bodyweight".
 */
export function weightParts(weight: number, unit: WeightUnit, bodyweight = false,
  { inSentence = false }: { inSentence?: boolean } = {}): [string, string | null] {
  const main = formatWeight(weight, unit, { bodyweight, inSentence });
  // formatWeight puts the converted value after " · "; "Bodyweight" alone has no second unit.
  const alternate = formatWeight(weight, unit, { bodyweight, alternate: true }).split(' · ')[1] ?? null;
  return [main, alternate];
}

/** Visible names for each superset in order of appearance: "Superset A", "Superset B", ... */
export function supersetNames(exercises: readonly { readonly superset?: string }[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const { superset } of exercises) {
    if (superset === undefined || names.has(superset)) continue;
    const index = names.size;
    names.set(superset, `Superset ${index < 26 ? String.fromCharCode(65 + index) : index + 1}`);
  }
  return names;
}

/** Splits an ordered list into blocks: a whole superset, or one ungrouped exercise. */
export function exerciseBlocks<T extends { readonly superset?: string }>(exercises: readonly T[]) {
  const blocks: { group?: string; start: number; items: T[] }[] = [];
  exercises.forEach((exercise, index) => {
    const last = blocks[blocks.length - 1];
    if (exercise.superset !== undefined && last?.group === exercise.superset) last.items.push(exercise);
    else blocks.push({ group: exercise.superset, start: index, items: [exercise] });
  });
  return blocks;
}
