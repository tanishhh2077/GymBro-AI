import type { Workout, WorkoutData } from '@/types/workout';
import type { WeightUnit } from '@/types/workout';
import { daysBetween, groupsOf, plannedExercise, withoutExercise, type WorkoutDraft } from './liftPlan';
import { current, dateKey, dateOf, weekdayName, whenText, type LifeKind, type MitraLife, type MitraMemory, type Weekday } from './mitraMemory';
import { ANYWHERE, nextUp, rotation, type NextUp } from './nextUp';
import { isAvoided, loadsArea, wishesOf } from './trainingPlan';

/** What is next once the things Mitra was told are counted in, and what changed it. */
export interface MitraNext extends NextUp {
  /** Why it differs from the plain order, each a short sentence without its full stop. */ readonly reasons: readonly string[];
  /** Set when the person keeps today free. They can still train. */ readonly dayOff?: string;
  /** What is going on in their life now. The weekly target waits until it is over. */ readonly life?: MitraLife;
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

/** Exercises that need some floor and nothing else, the ones that do the most first. */
const ON_THE_FLOOR = ['Lunge', 'Push-up', 'Glute bridge', 'Plank', 'Bulgarian split squat', 'Leg raise', 'Side plank', 'Crunch'] as const;
function anywhere(data: WorkoutData): Pick<NextUp, 'name' | 'groups' | 'draft'> {
  const { areas = [], avoid } = wishesOf(data), names = ON_THE_FLOOR.filter(name => !loadsArea(name, areas) && !isAvoided(name, avoid)).slice(0, 5);
  return { name: ANYWHERE, groups: groupsOf(names.map(name => ({ name }))), draft: (unit: WeightUnit, newId) => ({ name: ANYWHERE, unit, note: 'No equipment: only some floor',
    exercises: names.map(name => ({ ...plannedExercise(name, [], 3, name.includes('lank') ? 30 : 12), bodyweight: true as const, id: newId() })) }) };
}

export const LIFE_NAMES: Readonly<Record<LifeKind, string>> = { exams: 'Exams', travel: 'Travel', fasting: 'Fasting', period: 'Period', other: 'A busy time' };
/** "until Friday", or "until Fri, Jan 15" further away. */
export const untilText = (date: string, now: number) => `until ${whenText(date, now).replace(/^on /, '')}`;
/** "Exams until Friday". */
export const lifeText = ({ kind, from, until }: MitraLife, now: number) => until === dateKey(now) ? `${LIFE_NAMES[kind]}, last day today` : `${LIFE_NAMES[kind]} ${from > dateKey(now) ? `${whenText(from, now).replace(/^on /, 'from ').replace(/^tomorrow/, 'from tomorrow')} ` : ''}${untilText(until, now)}`;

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
  const done = trainedToday(data.history, now), change = done ? undefined : memory.today, life = memory.life && memory.life.from <= today ? memory.life : undefined, train = done ? undefined : life?.train;
  if (train === 'anywhere') { next = { ...next, ...anywhere(data), last: undefined }; reasons.length = 0; }
  if (life && train && train !== 'rest') reasons.push(`${lifeText(life, now)}, so ${train === 'shorter' ? 'it’s shorter' : train === 'lighter' ? 'it’s lighter' : 'nothing here needs a gym'}`);
  if (change) reasons.push(`${change.easier && change.shorter ? 'Lighter and shorter' : change.easier ? 'Lighter' : 'Shorter'} today, because ${change.why}`);
  const weekday = new Date(now).getDay() as Weekday;
  const dayOff = done || due ? undefined : life && train === 'rest' ? lifeText(life, now) : memory.datesOff.includes(today) ? 'You said you can’t train today' : memory.daysOff.includes(weekday) ? `You keep ${weekdayName(weekday)}s free` : undefined;
  return { ...next, reasons, ...(dayOff ? { dayOff } : {}), ...(life ? { life } : {}),
    draft: (unit, newId) => { let draft = next.draft(unit, newId); if (change?.shorter || train === 'shorter') draft = shorter(draft); return change?.easier || train === 'lighter' ? easier(draft) : draft; } };
}
