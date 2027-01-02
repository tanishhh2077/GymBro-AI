import { daysBetween, regularCount } from '@/core/liftPlan';
import type { MainLift } from '@/core/muscleProgress';
import type { MitraNext } from '@/core/mitraPlan';
import type { NextUp } from '@/core/nextUp';
import { plainNumber } from '@/core/weightDisplay';
import { agoText } from '@/lift/liftText';
import type { CoachVoice } from '@/types/training';
import type { Workout, WorkoutData } from '@/types/workout';

/** From here on, a day and month alone could be taken for the nearer one: "Oct 31" is tomorrow, or a year from now. */
export const needsYear = (at: number) => Math.abs(at - Date.now()) > 300 * 86_400_000;
/** "Oct 31", or "Oct 31, 2027" when that is most of a year away or more. */
export const shortDate = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(needsYear(at) ? { year: 'numeric' } : {}) });
export const measured = (value: number, measure: MainLift['measure']) => `${plainNumber(value)} ${measure === 'reps' && value === 1 ? 'rep' : measure}`;

/** "Today", "Yesterday" or "6 days ago", standing on its own. */
export function sinceText(then: number | undefined, now: number): string {
  if (then === undefined) return 'Not yet';
  const days = daysBetween(then, now);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
}

const NEXT: Record<CoachVoice, (name: string) => string> = { calm: name => `${name} is next`, friend: name => `Up for ${name}?`, tough: name => `${name}. Let’s work`, brief: name => name };
/** The one line above Lift, in the voice chosen for Mitra: what comes next, and the fact behind it. */
export function nextLine(next: NextUp & Partial<MitraNext>, latest: Workout | undefined, now: number, voice: CoachVoice = 'calm', /** Said instead of the last time after short sleep. */ shortSleep = ''): { title: string; note: string } {
  const doneToday = !!latest && daysBetween(latest.finishedAt!, now) === 0;
  if (next.dayOff) return { title: 'Rest day', note: next.dayOff };
  const [reason] = next.reasons ?? [];
  if (reason && !doneToday) return { title: NEXT[voice](next.name), note: reason };
  if (shortSleep && !doneToday) return { title: NEXT[voice](next.name), note: shortSleep };
  if (next.why === 'first') return { title: `Start with ${next.name}`, note: 'A good first workout' };
  if (next.why === 'again') return doneToday ? { title: 'Done for today', note: next.name } : { title: `Repeat ${next.name}`, note: `Done ${agoText(next.last!.finishedAt!, now)}` };
  return { title: NEXT[doneToday ? 'calm' : voice](next.name), note: doneToday ? `${latest.name} done today` : next.last ? `Last done ${agoText(next.last.finishedAt!, now)}` : 'In your plan, not done yet' };
}

const WHY: Record<NextUp['why'], string> = {
  plan: 'Next in your plan', turn: 'The one you did longest ago', again: 'Your last workout', first: 'It works every muscle and helps you find your weights',
};
/** Why this workout: what the person asked for, else the plain rule that chose it. */
export const whyText = (next: NextUp & Partial<MitraNext>) => next.dayOff ? `${next.dayOff}. ${next.name} can wait` : next.reasons?.length ? next.reasons.join('. ') : next.why === 'plan' && !next.last ? 'A day in your plan you haven’t done yet' : WHY[next.why];

/** The muscles the reasons name. With nothing logged, every line would only say so again. */
export const sheetGroups = (data: WorkoutData, next: NextUp) => data.history.length ? next.groups.slice(0, 3) : [];
/** The class that fits the reasons sheet, and the figure above it, to its number of lines. */
export const nextSheetSize = (data: WorkoutData, next: NextUp, /** Lines more, for the time of day and a second row of buttons. */ more = 0) => `home-next-${sheetGroups(data, next).length + 1 + more}`;

/** How a lift moved over the points shown: "Back squat, up 17.5 kg since 1 Nov". */
export function trendText({ name, measure, points }: MainLift): string {
  const first = points[0], change = points.at(-1)!.value - first.value;
  if (points.length === 1) return name;
  return `${name}, ${change === 0 ? 'the same' : `${change > 0 ? 'up' : 'down'} ${measured(Math.abs(change), measure)}`} since ${shortDate(first.at)}`;
}

/** "4 of 13 sets done", or only the count when some exercise has no planned number. */
export function progressText(workout: Workout): string {
  const done = workout.exercises.reduce((sum, exercise) => sum + regularCount(exercise), 0);
  const planned = workout.exercises.every(exercise => exercise.targetSets !== undefined)
    ? workout.exercises.reduce((sum, exercise) => sum + Math.max(exercise.targetSets!, regularCount(exercise)), 0) : 0;
  return planned ? `${done} of ${planned} sets done` : done === 1 ? '1 set done' : `${done} sets done`;
}
