import type { WeightUnit } from '@/types/workout';
import { formatWeight } from './weightDisplay';

/** How deep a filmed back squat was at each moment, as the form check reads it. */
export interface SquatTrace {
  readonly version: 1;
  readonly seconds: readonly number[];
  /** 0 standing to 1 in a full deep squat, on the same scale for every video. */ readonly depth: readonly number[];
  readonly reps: readonly { readonly start: number; readonly bottom: number; readonly end: number }[];
}
/** One squat out of a video: the day and the movement, never the picture. */
export interface KeptSquat {
  readonly id: string;
  /** The day it was filmed, such as "2026-10-03". */ readonly on: string;
  /** Seconds from the bottom, so two squats meet there. */ readonly seconds: readonly number[];
  readonly depth: readonly number[];
  readonly load?: { readonly weight: number; readonly unit: WeightUnit };
}
export const MOST_SQUATS = 60;
// Thirty pictures a second for the longest video the app takes.
const MOST_MOMENTS = 1800, MONTHS_BACK = 3, DAY = 86_400_000;
/** Smaller differences can come from the camera alone. This much depth is very roughly 9 cm at the hips. */
const SAME_DEPTH = .2, SAME_SECONDS = .3;

const thousandth = (x: number) => Math.round(x * 1000) / 1000;
/** The deepest squat in a video, or null when there is none to keep. */
export function deepestSquat(trace: SquatTrace): Pick<KeptSquat, 'seconds' | 'depth'> | null {
  const at = trace.seconds.map((time, i) => [time, trace.depth[i]] as const).filter(pair => pair.every(Number.isFinite));
  let best: { moments: typeof at; bottom: number; depth: number } | null = null;
  for (const { start, end } of trace.reps) {
    const moments = at.filter(([time]) => time >= start && time <= end);
    if (moments.length < 3) continue;
    const low = moments.reduce((a, b) => b[1] > a[1] ? b : a);
    if (!best || low[1] > best.depth) best = { moments, bottom: low[0], depth: low[1] };
  }
  if (!best || best.moments.length > MOST_MOMENTS) return null;
  const { moments, bottom } = best;
  return { seconds: moments.map(([time]) => thousandth(time - bottom)), depth: moments.map(([, depth]) => thousandth(Math.min(1, Math.max(0, depth)))) };
}

/** How deep a squat is, this many seconds from its bottom. It waits at the top before and after. */
export function depthAt({ seconds, depth }: Pick<KeptSquat, 'seconds' | 'depth'>, time: number): number {
  const next = seconds.findIndex(moment => moment >= time);
  if (next === 0) return depth[0];
  if (next < 0) return depth[depth.length - 1];
  const share = (time - seconds[next - 1]) / (seconds[next] - seconds[next - 1]);
  return depth[next - 1] + (depth[next] - depth[next - 1]) * share;
}

export interface SquatNumbers { readonly depth: number; readonly down: number; readonly up: number }
/** Standing still before or after the squat isn't part of it, so both times start and end a little below the top. */
export function squatNumbers({ seconds, depth }: Pick<KeptSquat, 'seconds' | 'depth'>): SquatNumbers {
  const bottom = Math.max(...depth), low = depth.indexOf(bottom), moving = (top: number) => top + (bottom - top) * .1;
  const before = depth.slice(0, low + 1), from = before.length - 1 - [...before].reverse().findIndex(value => value <= moving(Math.min(...before)));
  const after = depth.slice(low), to = after.findIndex(value => value <= moving(Math.min(...after)));
  return { depth: bottom, down: seconds[low] - seconds[from], up: seconds[low + to] - seconds[low] };
}

const dayTime = (on: string) => { const [year, month, day] = on.split('-').map(Number); return new Date(year, month - 1, day).getTime(); };
/** "Today", "Oct 3" or, when that could be another October, "Oct 3, 2025". */
export function filmedText(on: string, now: number): string {
  const day = new Date(dayTime(on)), today = new Date(now);
  return day.toDateString() === today.toDateString() ? 'Today' : day.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(now - day.getTime() < 300 * DAY ? {} : { year: 'numeric' }) });
}
export const loadText = ({ load }: Pick<KeptSquat, 'load'>) => load ? formatWeight(load.weight, load.unit) : undefined;

/** The earlier squat to start with: the one filmed closest to three months before. */
export function pastOf(now: Pick<KeptSquat, 'on'>, others: readonly KeptSquat[]): KeptSquat | undefined {
  const day = new Date(dayTime(now.on)); day.setMonth(day.getMonth() - MONTHS_BACK);
  const away = (squat: KeptSquat) => Math.abs(dayTime(squat.on) - day.getTime());
  return others.length ? others.reduce((a, b) => away(b) < away(a) ? b : a) : undefined;
}

/** What differs, as facts. Whether it is better is for the person to say. */
export function differenceText(then: KeptSquat, now: Omit<KeptSquat, 'id'>, today: number): string {
  const a = squatNumbers(then), b = squatNumbers(now), said: string[] = [];
  if (then.load && now.load && then.load.unit === now.load.unit && then.load.weight !== now.load.weight)
    said.push(`${formatWeight(Math.round(Math.abs(now.load.weight - then.load.weight) * 100) / 100, now.load.unit)} ${now.load.weight > then.load.weight ? 'heavier' : 'lighter'}`);
  if (Math.abs(b.depth - a.depth) >= SAME_DEPTH) said.push(b.depth > a.depth ? 'deeper' : 'shallower');
  if (Math.abs(b.down - a.down) >= SAME_SECONDS) said.push(`${b.down > a.down ? 'slower' : 'faster'} on the way down`);
  if (Math.abs(b.up - a.up) >= SAME_SECONDS) said.push(`${b.up > a.up ? 'slower' : 'faster'} on the way up`);
  const same = then.on === now.on, since = same ? 'the other one' : filmedText(then.on, today);
  if (!said.length) return `About the same as ${same ? since : `on ${since}`}.`;
  const list = said.length === 1 ? said[0] : `${said.slice(0, -1).join(', ')} and ${said.at(-1)}`;
  return `${list[0].toUpperCase()}${list.slice(1)} than ${same ? since : `on ${since}`}.`;
}

const plain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const realDay = (on: unknown): on is string => {
  if (typeof on !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(on)) return false;
  const day = new Date(dayTime(on)), [year, month, date] = on.split('-').map(Number);
  return day.getFullYear() === year && day.getMonth() === month - 1 && day.getDate() === date;
};
function squatIn(value: unknown): KeptSquat {
  const bad = () => new Error('The kept squats could not be read.');
  if (!plain(value) || typeof value.id !== 'string' || !value.id || !realDay(value.on)) throw bad();
  const { id, on, seconds, depth, load } = value;
  const numbers = (list: unknown): list is number[] => Array.isArray(list) && list.length >= 3 && list.length <= MOST_MOMENTS && list.every(Number.isFinite);
  if (!numbers(seconds) || !numbers(depth) || seconds.length !== depth.length || seconds.some((time, i) => i > 0 && time <= seconds[i - 1]) || depth.some(at => at < 0 || at > 1)) throw bad();
  if (load === undefined) return { id, on, seconds, depth };
  if (!plain(load) || !Number.isFinite(load.weight) || (load.weight as number) < 0 || (load.unit !== 'kg' && load.unit !== 'lb')) throw bad();
  return { id, on, seconds, depth, load: { weight: load.weight as number, unit: load.unit } };
}
/** Reads what this device kept, or throws, so a file it can't read is never written over. */
export function parseSquats(raw: string): readonly KeptSquat[] {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { value = null; }
  if (!plain(value) || value.version !== 1 || !Array.isArray(value.squats) || value.squats.length > MOST_SQUATS) throw new Error('The kept squats could not be read.');
  const squats = value.squats.map(squatIn);
  if (new Set(squats.map(squat => squat.id)).size !== squats.length) throw new Error('The kept squats could not be read.');
  return squats;
}
export const writeSquats = (squats: readonly KeptSquat[]) => JSON.stringify({ version: 1, squats });
/** Newest first, whatever order they were added in. */
export const byDay = (squats: readonly KeptSquat[]) => [...squats].sort((a, b) => b.on.localeCompare(a.on));
