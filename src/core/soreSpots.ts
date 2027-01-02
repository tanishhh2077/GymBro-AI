import type { Workout } from '@/types/workout';
import { daysBetween } from './liftPlan';
import { CARE_AREAS, loadsArea, type CareArea } from './trainingPlan';
import { plainNumber } from './weightDisplay';

/**
 * Places someone has said are sore, and how that went: a list of dated marks that a physio can read. It records what
 * the person said and what they lifted before. It never says what is wrong or what caused it.
 */
type Side = 'left' | 'right';
export interface SoreSpot { readonly id: string; readonly name: string; readonly area: CareArea; readonly side?: Side; /** The figure's joints to ring. */ readonly joints: readonly string[] }
/** 0 says it got better. Without a level, the person only said that it hurts. */
export type SoreLevel = 0 | 1 | 2 | 3;
export interface SoreMark { readonly spot: string; readonly at: number; readonly level?: SoreLevel }
export const LEVEL_NAMES: Readonly<Record<SoreLevel, string>> = { 0: 'Better', 1: 'Mild', 2: 'Medium', 3: 'Bad' };
export const MOST_MARKS = 300;

const PAIRS: readonly (readonly [CareArea, name: string, joint: string])[] = [['Shoulders', 'shoulder', 'UpperArm'], ['Elbows', 'elbow', 'ForeArm'], ['Wrists', 'wrist', 'Hand'], ['Hips', 'hip', 'Thigh'], ['Knees', 'knee', 'Shin']];
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
/** The places to tap, from the top down. The figure faces the person, so its left is on the right of the screen. */
export const SORE_SPOTS: readonly SoreSpot[] = [
  ...PAIRS.flatMap(([area, name, joint]) => (['left', 'right'] as const).map(side => ({ id: `${side}-${name}`, name: `${capital(side)} ${name}`, area, side, joints: [`${joint}_${side === 'left' ? 'L' : 'R'}`] }))),
  { id: 'lower-back', name: 'Lower back', area: 'Lower back', joints: ['Spine_Lower'] },
];
/** What someone told Mitra without saying which side. */
const EITHER: readonly SoreSpot[] = PAIRS.map(([area, name, joint]) => ({ id: name, name: capital(name), area, joints: [`${joint}_L`, `${joint}_R`] }));
const ALL = new Map([...SORE_SPOTS, ...EITHER].map(spot => [spot.id, spot]));
export const spotOf = (id: string) => ALL.get(id);

/** The spots a sentence means: "my left knee", or both knees when no side is named. */
export function spotsFor(areas: readonly CareArea[], side?: Side): readonly SoreSpot[] {
  return areas.flatMap(area => [...ALL.values()].filter(spot => spot.area === area && (area === 'Lower back' || spot.side === side)));
}

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
/** Adds a mark for each spot. It replaces how bad it was earlier that day, but "better" never hides that it hurt. */
export function withSore(marks: readonly SoreMark[], spots: readonly string[], level: SoreLevel | undefined, at: number): readonly SoreMark[] {
  const added = spots.map(spot => ({ spot, at, ...(level === undefined ? {} : { level }) }));
  return [...marks.filter(mark => !(spots.includes(mark.spot) && sameDay(mark.at, at) && (level !== 0 || mark.level === 0))), ...added].slice(-MOST_MARKS);
}
const latest = (marks: readonly SoreMark[], spot: string) => marks.filter(mark => mark.spot === spot).sort((a, b) => a.at - b.at).at(-1);
/** The spots that still hurt, going by the last thing said about each. */
export function openSpots(marks: readonly SoreMark[] = []): readonly SoreSpot[] {
  return [...ALL.values()].filter(spot => { const last = latest(marks, spot.id); return !!last && last.level !== 0; });
}

const DAYS_BEFORE = 3;
/** Every workout in the three days before that loaded this area, the latest first, and its lifts. A fact beside the mark, not a cause. */
export function liftsBefore(history: readonly Workout[], area: CareArea, at: number): readonly { readonly workout: Workout; readonly lifts: readonly string[] }[] {
  const done = history.filter(workout => workout.finishedAt !== null && workout.finishedAt <= at && daysBetween(workout.finishedAt, at) <= DAYS_BEFORE).sort((a, b) => b.finishedAt! - a.finishedAt!);
  return done.flatMap(workout => {
    const lifts = workout.exercises.filter(item => loadsArea(item.name, [area])).flatMap(item => {
      const sets = item.sets.filter(set => set.kind !== 'warmup'), top = Math.max(0, ...sets.map(set => set.weight));
      return sets.length ? [`${item.name}, ${sets.length} ${sets.length === 1 ? 'set' : 'sets'}${top ? ` up to ${plainNumber(top)} ${workout.unit}` : ''}`] : [];
    });
    return lifts.length ? [{ workout, lifts }] : [];
  });
}

export interface SoreEntry { readonly at: number; readonly level?: SoreLevel; readonly before?: ReturnType<typeof liftsBefore> }
export interface SoreRecord { readonly spot: SoreSpot; readonly open: boolean; /** Newest first. */ readonly entries: readonly SoreEntry[] }
/** Every spot ever marked, the ones that still hurt first, then the latest. */
export function soreRecords(marks: readonly SoreMark[] = [], history: readonly Workout[]): readonly SoreRecord[] {
  const open = openSpots(marks);
  return [...ALL.values()].flatMap(spot => {
    const entries = marks.filter(mark => mark.spot === spot.id).sort((a, b) => b.at - a.at).map(({ at, level }) => {
      const before = level === 0 ? [] : liftsBefore(history, spot.area, at);
      return { at, ...(level === undefined ? {} : { level }), ...(before.length ? { before } : {}) };
    });
    return entries.length ? [{ spot, open: open.includes(spot), entries }] : [];
  }).sort((a, b) => Number(b.open) - Number(a.open) || b.entries[0].at - a.entries[0].at);
}

export const levelText = ({ level }: Pick<SoreEntry, 'level'>) => level === undefined ? 'Hurts' : LEVEL_NAMES[level];
const longDate = (at: number) => new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });
/** "Before it: Leg Day on 3 January: Back squat, 4 sets up to 100 kg". */
export const beforeText = ({ workout, lifts }: NonNullable<SoreEntry['before']>[number], at: number) => {
  const days = daysBetween(workout.finishedAt!, at);
  return `${workout.name} ${days === 0 ? 'the same day' : days === 1 ? 'the day before' : `${days} days before`}: ${lifts.join('; ')}`;
};
/** The history as plain text, to hand to a physio. */
export function physioText(records: readonly SoreRecord[], now: number, appName: string): string {
  return [`Sore spots, as noted in ${appName} up to ${longDate(now)}`, ...CARE_AREAS.flatMap(area => records.filter(record => record.spot.area === area)).map(({ spot, open, entries }) =>
    [`${spot.name} (${open ? 'still sore' : 'better now'})`, ...[...entries].reverse().map(entry => `- ${longDate(entry.at)}: ${levelText(entry)}${entry.before?.map(item => `. ${beforeText(item, entry.at)}`).join('') ?? ''}`)].join('\n')),
    'These are the person’s own notes and logged lifts. Nothing here was measured or diagnosed.'].join('\n\n');
}
