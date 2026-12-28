import { plainNumber } from '@/core/weightDisplay';
import { BODY_MEASUREMENT_NAMES } from '@/core/workouts';
import type { BodyEntry, BodyMeasurementName } from '@/types/body';
import { weightParts } from './weightText';

/** Visible names of the fixed body measurements, in sentence case. */
export const BODY_MEASUREMENT_LABELS: Record<BodyMeasurementName, string> = {
  neck: 'Neck',
  shoulders: 'Shoulders',
  chest: 'Chest',
  waist: 'Waist',
  hips: 'Hips',
  leftArm: 'Left arm',
  rightArm: 'Right arm',
  leftThigh: 'Left thigh',
  rightThigh: 'Right thigh',
  leftCalf: 'Left calf',
  rightCalf: 'Right calf',
};

/** An entry's local day as the Body log screen heads it ("Dec 1, 2026"), so other screens name the same entry alike. */
export function bodyEntryDate(date: number): string {
  return new Date(date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * An entry's recorded values as the Body log screen writes them ("80 kg", "Waist: 82 cm"). An entry stores only its
 * day, not a time, so these values are what tell two entries from one day apart.
 */
export function bodyEntryValues(entry: BodyEntry): string[] {
  return [...(entry.weight !== undefined && entry.unit ? [weightParts(entry.weight, entry.unit).text] : []),
    ...BODY_MEASUREMENT_NAMES.filter(name => entry.measurements?.[name] !== undefined)
      .map(name => `${BODY_MEASUREMENT_LABELS[name]}: ${plainNumber(entry.measurements![name]!)} ${entry.lengthUnit}`)];
}

/** Enough of a body note to tell two same-day entries apart without one note filling a list. */
const NOTE_PREVIEW = 40;
export function bodyNotePreview(note: string): string {
  const text = note.replace(/\s+/g, ' ').trim();
  if (text.length <= NOTE_PREVIEW) return text;
  const end = text.slice(0, NOTE_PREVIEW + 1).lastIndexOf(' ');
  return `${text.slice(0, end > 0 ? end : NOTE_PREVIEW).replace(/[\s,;:.]+$/, '')}…`;
}
