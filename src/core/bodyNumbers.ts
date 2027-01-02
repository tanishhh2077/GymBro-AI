import type { Measures, Tape } from '@/body3d/reshape/tapes';
import type { BodyEntry, BodyEntryInput, BodyMeasurementName, LengthUnit } from '@/types/body';
import type { PersonalDetails } from '@/types/training';
import type { WeightUnit, WorkoutData } from '@/types/workout';

// What Build your body reads from and writes to the body log. The figure works in centimetres and kilograms; what is saved
// keeps the units it was typed in.
/** What can be typed. Forearms are always estimated, because the body log has no place for them. */
export const BODY_FIELDS = ['height', 'weight', 'neck', 'shoulders', 'chest', 'arm', 'waist', 'hips', 'thigh', 'calf'] as const;
export type BodyField = typeof BODY_FIELDS[number];
export type BodyNumbers = Partial<Record<BodyField, number>>;
/** The smallest and largest number each field takes, in centimetres or kilograms. */
export const BODY_LIMITS: Record<BodyField, readonly [number, number]> = {
  height: [140, 210], weight: [35, 200], neck: [25, 62], shoulders: [75, 170], chest: [60, 170], arm: [18, 60], waist: [50, 180], hips: [65, 180], thigh: [32, 100], calf: [22, 62],
};
const INCH = 2.54, POUND = .45359237, DAY = 86_400_000;
/** A tape from longer ago says little about today's body. */
const KEEPS_FOR = 180 * DAY;
type Side = 'left' | 'right';
const SIDED = { arm: { left: 'leftArm', right: 'rightArm' }, thigh: { left: 'leftThigh', right: 'rightThigh' }, calf: { left: 'leftCalf', right: 'rightCalf' } } as const;
const sided = (field: BodyField): field is keyof typeof SIDED => field in SIDED;

export const fits = (field: BodyField, value: number) => value >= BODY_LIMITS[field][0] && value <= BODY_LIMITS[field][1];
/** From centimetres or kilograms to the unit on screen and back. `unit` also decides the lengths: kg with cm, lb with inches. */
export const shownNumber = (field: BodyField, value: number, unit: WeightUnit) => unit === 'kg' ? value : field === 'weight' ? value / POUND : value / INCH;
export const storedNumber = (field: BodyField, shown: number, unit: WeightUnit) => unit === 'kg' ? shown : field === 'weight' ? shown * POUND : shown * INCH;
const centimetres = (value: number, unit: LengthUnit | undefined) => unit === 'in' ? value * INCH : value;
const kilograms = (value: number, unit: WeightUnit | undefined) => unit === 'lb' ? value * POUND : value;
const tenth = (value: number) => Math.round(value * 10) / 10;

/** Which arm, thigh and calf the log follows: the side measured last, and the right one where neither was. */
export function sidesIn(entries: readonly BodyEntry[]): Record<keyof typeof SIDED, Side> {
  const side = (field: keyof typeof SIDED): Side => {
    const last = latestFirst(entries).find(entry => entry.measurements?.[SIDED[field].left] !== undefined || entry.measurements?.[SIDED[field].right] !== undefined);
    return last && last.measurements?.[SIDED[field].right] === undefined ? 'left' : 'right';
  };
  return { arm: side('arm'), thigh: side('thigh'), calf: side('calf') };
}
const latestFirst = (entries: readonly BodyEntry[]) => entries.map((entry, i) => ({ entry, i })).sort((a, b) => b.entry.date - a.entry.date || b.i - a.i).map(({ entry }) => entry);
const nameFor = (field: Exclude<BodyField, 'height' | 'weight'>, sides: ReturnType<typeof sidesIn>): BodyMeasurementName => sided(field) ? SIDED[field][sides[field]] : field;

/** The newest number for each field at a moment. Numbers outside what the figure can show are left out. */
export function bodyNumbers(data: Pick<WorkoutData, 'about' | 'bodyLog'>, at: number): BodyNumbers {
  const { about } = data, sides = sidesIn(data.bodyLog ?? []), past = latestFirst(data.bodyLog ?? []).filter(entry => entry.date <= at), out: BodyNumbers = {};
  for (const field of BODY_FIELDS) {
    let value: number | undefined;
    if (field === 'height') value = about?.height === undefined ? undefined : centimetres(about.height, about.lengthUnit);
    else if (field === 'weight') {
      const entry = past.find(e => e.weight !== undefined);
      value = entry ? kilograms(entry.weight!, entry.unit) : about?.weight === undefined ? undefined : kilograms(about.weight, about.unit);
    } else {
      const name = nameFor(field, sides), entry = past.find(e => e.measurements?.[name] !== undefined);
      if (entry && at - entry.date <= KEEPS_FOR) value = centimetres(entry.measurements![name]!, entry.lengthUnit);
    }
    if (value !== undefined && fits(field, value)) out[field] = value;
  }
  return out;
}

/** The numbers as the figure takes them, once height and weight are known. */
export function measuresFrom({ height, weight, ...tapes }: BodyNumbers): Measures | null {
  return height && weight ? { height, weight, ...tapes satisfies Partial<Record<Tape, number>> } : null;
}

const dayOf = (at: number) => new Date(at).setHours(0, 0, 0, 0);
/** The body on each day something about it was logged, oldest first. */
export function bodyDays(data: Pick<WorkoutData, 'about' | 'bodyLog'>): Array<{ date: number; numbers: BodyNumbers; measures: Measures }> {
  const last = new Map<number, number>();
  for (const { date, weight, measurements } of data.bodyLog ?? []) if (weight !== undefined || measurements) last.set(dayOf(date), Math.max(date, last.get(dayOf(date)) ?? 0));
  return [...last.values()].sort((a, b) => a - b).flatMap(date => {
    const numbers = bodyNumbers(data, date), measures = measuresFrom(numbers);
    return measures ? [{ date, numbers, measures }] : [];
  });
}

/**
 * What saving today's changed numbers writes. Only the changed ones are recorded: an older number is not a new
 * measurement. They join today's entry when its other numbers use the same units, so a day keeps one entry.
 */
export function bodySave(data: Pick<WorkoutData, 'about' | 'bodyLog'>, changed: BodyNumbers, unit: WeightUnit, now: number): { about?: PersonalDetails; entry?: { id?: string; input: BodyEntryInput } } {
  const { height, weight, ...tapes } = changed, lengthUnit: LengthUnit = unit === 'kg' ? 'cm' : 'in', sides = sidesIn(data.bodyLog ?? []);
  const shown = (field: BodyField, value: number) => tenth(shownNumber(field, value, unit));
  const measured = Object.fromEntries((Object.keys(tapes) as Array<keyof typeof tapes>).filter(field => tapes[field] !== undefined).map(field => [nameFor(field, sides), shown(field, tapes[field]!)]));
  const about = height === undefined ? undefined : { ...data.about, height: shown('height', height), lengthUnit };
  if (weight === undefined && !Object.keys(measured).length) return about ? { about } : {};
  const today = latestFirst(data.bodyLog ?? []).find(entry => dayOf(entry.date) === dayOf(now));
  const joins = !!today && (!today.measurements || !Object.keys(measured).length || today.lengthUnit === lengthUnit);
  const old = joins ? today : undefined, measurements = { ...old?.measurements, ...measured }, heavy = weight !== undefined ? { weight: shown('weight', weight), unit } : old?.weight !== undefined ? { weight: old.weight, unit: old.unit } : {};
  const input: BodyEntryInput = { date: old?.date ?? now, ...heavy, ...(Object.keys(measurements).length ? { measurements, lengthUnit: Object.keys(measured).length ? lengthUnit : old?.lengthUnit } : {}), ...(old?.note !== undefined ? { note: old.note } : {}) };
  return { ...(about ? { about } : {}), entry: { ...(old ? { id: old.id } : {}), input } };
}

/** Whether someone's shape may be drawn: 18 or over by their birth year, or by their own word in Build your body. */
export const shapeAllowed = (birthYear: number | undefined, said: boolean, now: number) => ageGate(birthYear, now) !== 'under' && (said || (birthYear !== undefined && new Date(now).getFullYear() - birthYear > 18));

/** Build your body is for people 18 and over. Only a birth year is known, so the year someone turns 18 still counts as unknown. */
export function ageGate(birthYear: number | undefined, now: number): 'under' | 'ask' {
  return birthYear !== undefined && new Date(now).getFullYear() - birthYear < 18 ? 'under' : 'ask';
}
