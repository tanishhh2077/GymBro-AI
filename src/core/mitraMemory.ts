import { daysBetween } from './liftPlan';
import { MOST_MARKS, spotOf, type SoreMark } from './soreSpots';
import type { Workout } from '@/types/workout';

/** 0 is Sunday, as in `Date.getDay`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export interface MitraNote { readonly id: string; readonly text: string; readonly at: number }
/** One workout put on a date. It ends when the workout is done, or a week after the date. */
export interface MitraMove { readonly day: string; /** A local date, "2027-01-08". */ readonly on: string; readonly at: number }
export interface MitraToday { readonly on: string; readonly easier?: true; readonly shorter?: true; /** What the person said, as the end of "because …". */ readonly why: string }
/** Something that gets in the way of training for a while, and how to train until it is over. */
export const LIFE_KINDS = ['exams', 'travel', 'fasting', 'period', 'other'] as const;
export const LIFE_TRAINING = ['shorter', 'lighter', 'anywhere', 'rest'] as const;
export type LifeKind = typeof LIFE_KINDS[number];
export type LifeTraining = typeof LIFE_TRAINING[number];
export interface MitraLife { readonly kind: LifeKind; readonly from: string; /** The last day it counts. */ readonly until: string; readonly train: LifeTraining }
/** What someone trains for, which decides the goals Mitra sets (`goalPath.ts`). */
export const GOAL_PATHS = ['lift', 'athlete', 'run', 'swim', 'yoga', 'trainer', 'desk'] as const;
export type GoalPathId = typeof GOAL_PATHS[number];
export interface MitraPath { readonly id: GoalPathId; /** Metres they said they can run or swim, used only while nothing is recorded. */ readonly from?: number }
/**
 * What Mitra was told. It stays on this device, out of backups and sync, because people tell a coach private things.
 * Sore areas, the goal and unwanted exercises are not here: they already have a place in the library.
 */
export interface MitraMemory {
  readonly notes: readonly MitraNote[];
  readonly daysOff: readonly Weekday[];
  readonly datesOff: readonly string[];
  readonly moves: readonly MitraMove[];
  readonly today?: MitraToday;
  readonly life?: MitraLife;
  /** Where it hurt, when and how badly (`soreSpots.ts`). */ readonly sore?: readonly SoreMark[];
  readonly path?: MitraPath;
}
export const NO_MEMORY: MitraMemory = { notes: [], daysOff: [], datesOff: [], moves: [] };
export const LONGEST_NOTE = 300, MOST_NOTES = 50;
const KEPT_AFTER = 7;

export const dateKey = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const dateOf = (key: string) => { const [year, month, day] = key.split('-').map(Number); return new Date(year, month - 1, day).getTime(); };
/** The date some days from now. Calendar days, since a day is not always 24 hours. */
export const dayAhead = (now: number, days: number) => { const d = new Date(now); return dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime()); };
export const weekdayName = (day: Weekday) => new Date(2023, 0, 1 + day).toLocaleDateString('en', { weekday: 'long' });
/** "today", "tomorrow", "on Friday" or, further away, "on Fri, Jan 15". */
export function whenText(key: string, now: number): string {
  const at = dateOf(key), days = at < now ? 0 : daysBetween(now, at);
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : `on ${new Date(at).toLocaleDateString('en', days < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' })}`;
}

export class MitraMemoryError extends Error { override name = 'MitraMemoryError'; }
const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && dateKey(dateOf(value)) === value;
const isText = (value: unknown, most: number): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= most;
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Checks what was saved. Anything unexpected is refused rather than half read. */
export function parseMitraMemory(raw: string): MitraMemory {
  const fail = () => new MitraMemoryError('What Mitra saved could not be read.');
  let value: Record<string, unknown>;
  try { value = JSON.parse(raw) as Record<string, unknown>; } catch { throw fail(); }
  if (typeof value !== 'object' || value === null || value.version !== 1) throw fail();
  const list = <T>(items: unknown, most: number, check: (item: T) => boolean): readonly T[] => {
    if (!Array.isArray(items) || items.length > most || !items.every(item => check(item as T))) throw fail();
    return items as T[];
  };
  const { today } = value as { today?: MitraToday };
  if (today !== undefined && !(today && isDate(today.on) && isText(today.why, LONGEST_NOTE) && [undefined, true].includes(today.easier) && [undefined, true].includes(today.shorter))) throw fail();
  const { life, sore, path } = value as { life?: MitraLife; sore?: unknown; path?: MitraPath };
  if (life !== undefined && !(life && LIFE_KINDS.includes(life.kind) && LIFE_TRAINING.includes(life.train) && isDate(life.from) && isDate(life.until))) throw fail();
  if (path !== undefined && !(path && GOAL_PATHS.includes(path.id) && (path.from === undefined || (isTime(path.from) && path.from >= 0 && path.from <= 100_000)))) throw fail();
  return {
    notes: list<MitraNote>(value.notes, MOST_NOTES, note => !!note && isText(note.id, 100) && isText(note.text, LONGEST_NOTE) && isTime(note.at)),
    daysOff: list<Weekday>(value.daysOff, 7, day => Number.isInteger(day) && day >= 0 && day <= 6),
    datesOff: list<string>(value.datesOff, 60, isDate),
    moves: list<MitraMove>(value.moves, 20, move => !!move && isText(move.day, 200) && isDate(move.on) && isTime(move.at)),
    ...(today ? { today } : {}), ...(life ? { life } : {}), ...(path ? { path } : {}),
    ...(sore === undefined ? {} : { sore: list<SoreMark>(sore, MOST_MARKS, mark => !!mark && typeof mark.spot === 'string' && !!spotOf(mark.spot) && isTime(mark.at) && [undefined, 0, 1, 2, 3].includes(mark.level)) }),
  };
}
export const writeMitraMemory = (memory: MitraMemory) => JSON.stringify({ version: 1, ...memory });

/** Takes out what time or a finished workout has settled. */
export function current(memory: MitraMemory, history: readonly Workout[], now: number): MitraMemory {
  const { today, life, ...rest } = memory, date = dateKey(now), oldest = dayAhead(now, -KEPT_AFTER);
  return { ...rest, datesOff: memory.datesOff.filter(off => off >= date),
    moves: memory.moves.filter(move => move.on >= oldest && !history.some(workout => workout.name === move.day && (workout.finishedAt ?? 0) > move.at)),
    ...(today?.on === date ? { today } : {}), ...(life && life.until >= date ? { life } : {}) };
}

export function withNote(memory: MitraMemory, text: string, id: string, at: number): MitraMemory {
  const said = text.trim().replace(/\s+/g, ' ').slice(0, LONGEST_NOTE), others = memory.notes.filter(note => note.text.toLowerCase() !== said.toLowerCase());
  return said ? { ...memory, notes: [...others, { id, text: said, at }].slice(-MOST_NOTES) } : memory;
}
export const withoutNote = (memory: MitraMemory, id: string): MitraMemory => ({ ...memory, notes: memory.notes.filter(note => note.id !== id) });
export const withMove = (memory: MitraMemory, day: string, on: string, at: number): MitraMemory => ({ ...memory, moves: [...memory.moves.filter(move => move.day !== day), { day, on, at }].slice(-20) });
export const withoutMove = (memory: MitraMemory, day: string): MitraMemory => ({ ...memory, moves: memory.moves.filter(move => move.day !== day) });
export const withDayOff = (memory: MitraMemory, day: Weekday, off: boolean): MitraMemory => ({ ...memory, daysOff: ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).filter(other => other === day ? off : memory.daysOff.includes(other)) });
export const withDateOff = (memory: MitraMemory, date: string, off: boolean): MitraMemory => ({ ...memory, datesOff: [...memory.datesOff.filter(other => other !== date), ...(off ? [date] : [])].sort().slice(0, 60) });
/** Today's workout made easier, shorter or both, until midnight. */
export function withToday(memory: MitraMemory, now: number, change: 'easier' | 'shorter', why: string): MitraMemory {
  const on = dateKey(now), before = memory.today?.on === on ? memory.today : undefined;
  return { ...memory, today: { ...before, on, [change]: true, why: before && !before[change] && before.why !== why ? `${before.why} and ${why}` : why } };
}
/** Two memories of one person, when an account takes over what was told before it. Its own word wins where both have one. */
export function joinMemories(old: MitraMemory, own: MitraMemory): MitraMemory {
  const life = own.life ?? old.life, path = own.path ?? old.path, sore = [...old.sore ?? [], ...own.sore ?? []].sort((a, b) => a.at - b.at).slice(-MOST_MARKS);
  return { ...own, notes: [...old.notes.filter(note => !own.notes.some(other => other.id === note.id)), ...own.notes].slice(-MOST_NOTES),
    daysOff: [...new Set([...own.daysOff, ...old.daysOff])].sort(), datesOff: [...new Set([...old.datesOff, ...own.datesOff])].sort().slice(-60),
    moves: [...old.moves.filter(move => !own.moves.some(other => other.day === move.day)), ...own.moves].slice(-20),
    ...(life ? { life } : {}), ...(path ? { path } : {}), ...(sore.length ? { sore } : {}) };
}
