import type { Workout, WorkoutData } from '@/types/workout';
import { daysBetween, withoutExercise, type WorkoutDraft } from './liftPlan';
import { current, dateKey, dateOf, weekdayName, whenText, type MitraMemory, type Weekday } from './mitraMemory';
import { nextUp, rotation, type NextUp } from './nextUp';

/** What is next once the things Mitra was told are counted in, and what changed it. */
export interface MitraNext extends NextUp {
  /** Why it differs from the plain order, each a short sentence without its full stop. */ readonly reasons: readonly string[];
  /** Set when the person keeps today free. They can still train. */ readonly dayOff?: string;
}
const KEPT_WHEN_SHORT = 3;

/** One set fewer of each exercise, never below one set. The weights stay the person's own choice. */
function easier(draft: WorkoutDraft): WorkoutDraft {
  return { ...draft, exercises: draft.exercises.map(item => item.targetSets === undefined || item.targetSets < 2 ? item : { ...item, targetSets: item.targetSets - 1 }),
    note: [draft.note, 'Lighter today: one set fewer of each'].filter(Boolean).join('. ') };
}
/** The first exercises are the big ones, so those stay. */
function shorter(draft: WorkoutDraft): WorkoutDraft {
  const exercises = draft.exercises.slice(KEPT_WHEN_SHORT).reduce((kept, item) => withoutExercise(kept, item.id), draft.exercises);
  return { ...draft, exercises, note: [draft.note, `Shorter today: ${exercises.length === 1 ? 'the main exercise' : `the first ${exercises.length} exercises`}`].filter(Boolean).join('. ') };
}

export const trainedToday = (history: readonly Workout[], now: number) => history.some(workout => workout.finishedAt !== null && daysBetween(workout.finishedAt, now) === 0);

export function mitraNext(data: WorkoutData, saved: MitraMemory, now: number): MitraNext {
  const memory = current(saved, data.history, now), today = dateKey(now), base = nextUp(data, now), all = rotation(data, now);
  const due = [...memory.moves].filter(move => move.on <= today).sort((a, b) => a.on.localeCompare(b.on))
    .map(move => ({ move, item: all.find(item => item.name === move.day) })).find(({ item }) => item);
  const later = memory.moves.find(move => move.on > today && move.day === base.name);
  let next: NextUp = base; const reasons: string[] = [];
  if (due) {
    next = due.item!;
    reasons.push(due.move.on === today ? 'You moved it to today' : `You moved it to ${weekdayName(new Date(dateOf(due.move.on)).getDay() as Weekday)}, and it’s still to do`);
  } else if (later) {
    const other = all.find(item => !memory.moves.some(move => move.day === item.name));
    if (other) next = other;
    reasons.push(`${other ? `${base.name} is` : 'You moved it to'} ${other ? whenText(later.on, now) : whenText(later.on, now).replace(/^on /, '')}`);
  }
  const done = trainedToday(data.history, now), change = done ? undefined : memory.today;
  if (change) reasons.push(`${change.easier && change.shorter ? 'Lighter and shorter' : change.easier ? 'Lighter' : 'Shorter'} today, because ${change.why}`);
  const weekday = new Date(now).getDay() as Weekday;
  const dayOff = done || due ? undefined : memory.datesOff.includes(today) ? 'You said you can’t train today' : memory.daysOff.includes(weekday) ? `You keep ${weekdayName(weekday)}s free` : undefined;
  return { ...next, reasons, ...(dayOff ? { dayOff } : {}),
    draft: (unit, newId) => { let draft = next.draft(unit, newId); if (change?.shorter) draft = shorter(draft); return change?.easier ? easier(draft) : draft; } };
}
