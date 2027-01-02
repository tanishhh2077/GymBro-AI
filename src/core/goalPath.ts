import type { CardioKind, HealthReading } from './health';
import type { MuscleGroup } from '@/types/training';
import type { WeightUnit, Workout, WorkoutData, WorkoutSet } from '@/types/workout';
import { ageGate, bodyNumbers, shapeAllowed } from './bodyNumbers';
import { forecastLifts, futureDates, goalSteps, mainFirst, plannedDays, plateStep, recentDays, weightFor, type ForecastLift } from './forecast';
import { cardioSessions } from './health';
import { groupFor, nameInSentence, sameLift } from './liftPlan';
import { dateKey, type GoalPathId, type MitraMemory } from './mitraMemory';
import { lifeText } from './mitraPlan';
import { unitFor } from './nextUp';
import { areaWords, careAreas, isAvoided, loadsArea, type CareArea } from './trainingPlan';
import { plainNumber } from './weightDisplay';
import { weeklyMuscleTraining } from './weeklyMuscleTraining';

/**
 * Goals from this week to the end of the year, for what someone trains for. They start below what the log shows and end
 * at a stretch. Lifts come from the forecast; runs, swims, reps and holds climb the tables below. What published plans and
 * studies say about them, and where they are only our judgment, is in docs/ADVICE_SOURCES.md. Nothing is stored but the choice of path and a distance the person gave.
 */
export const PATHS: readonly { readonly id: GoalPathId; readonly name: string; readonly note: string }[] = [
  { id: 'lift', name: 'Strength', note: 'Your two main lifts' },
  { id: 'athlete', name: 'All-round athlete', note: 'Run, pull-ups and strong legs' },
  { id: 'run', name: 'Running', note: 'Longer runs and strong legs' },
  { id: 'swim', name: 'Swimming', note: 'Longer swims and a strong back' },
  { id: 'yoga', name: 'Yoga', note: 'Handstand, push-ups and plank' },
  { id: 'trainer', name: 'Training other people', note: 'Lifts you can show anyone' },
  { id: 'desk', name: 'A desk job', note: 'More days, a first pull-up, plank' },
];
export const pathName = (id: GoalPathId) => PATHS.find(path => path.id === id)!.name;
/** What the goals follow until the person chooses. */
export const pathOf = (data: WorkoutData, memory: Pick<MitraMemory, 'path'>): GoalPathId => memory.path?.id ?? (data.training?.goal === 'fitness' || data.training?.goal === 'event' ? 'athlete' : 'lift');

export type Stage = 'week' | 'soon' | 'season' | 'year';
export const STAGES: readonly Stage[] = ['week', 'soon', 'season', 'year'];
export interface Goal { readonly id: string; readonly text: string; readonly note?: string; readonly done: boolean; /** What the log shows so far, while it is not done. */ readonly soFar?: string }
export interface GoalStage { readonly stage: Stage; /** Absent for this week. */ readonly date?: number; readonly goals: readonly Goal[] }
export interface GoalPlan {
  readonly path: GoalPathId; readonly stages: readonly GoalStage[];
  /** Why some goals are missing or wait, in whole sentences. */ readonly waiting: readonly string[];
  /** The path has distances, and nothing recorded says how far the person goes now. */ readonly asksDistance?: 'run' | 'swim';
  readonly groups: readonly MuscleGroup[];
}

const DAY = 86_400_000, LATELY = 90 * DAY, METRES_PER = { mile: 1609.344, yard: .9144 } as const;
/**
 * Goals are worked out from the log as it was two weeks before a month ends, and then stay put for a month, so that
 * reaching one shows as done instead of moving it further away.
 */
export function goalsFrom(now: number): number {
  const { year, month } = { year: new Date(now).getFullYear(), month: new Date(now).getMonth() };
  const fixed = (ahead: number) => new Date(year, month + ahead + 1, 0, 12).getTime() - 14 * DAY;
  return fixed(0) < now ? fixed(0) : fixed(-1);
}
/** The ends of the coming month, the season and the year, which hold still as long as the goals do. */
const goalDates = (now: number) => futureDates(goalsFrom(now) + 15 * DAY);
/** When the last goals are due. */
export const goalsEnd = (now: number) => goalDates(now)[2];

/** From at least this much, the goals for the end of the month, the season and the year. */
type Table = readonly (readonly [from: number, soon: number, season: number, year: number])[];
const HALF = 21_100, MARATHON = 42_200;
/** The longest run asked of anyone under 18, and under 16, by birth year. */
const MOST_UNDER_18 = 10_000, MOST_UNDER_16 = 5000;
/** Beginners' marathon plans stop here, 20 miles, so no run between this and the marathon itself is a goal. */
const LONGEST_TRAINING_RUN = 32_000;
const RUN: Table = [[0, 1000, 5000, 10_000], [2000, 2500, 5000, 10_000], [3000, 3500, 6000, 10_000], [5000, 6000, 10_000, HALF], [8000, 9000, 13_000, HALF], [12_000, 14_000, 18_000, HALF], [16_000, 18_000, HALF, MARATHON], [HALF, 23_000, 28_000, MARATHON], [28_000, 30_000, LONGEST_TRAINING_RUN, MARATHON]];
const SWIM: Table = [[0, 100, 300, 750], [200, 300, 600, 1500], [400, 500, 1000, 2000], [1000, 1200, 1600, 3000], [1500, 1800, 2400, 3800], [3000, 3300, 3800, 5000]];
const PULL: Table = [[1, 2, 3, 5], [3, 4, 6, 8], [5, 6, 8, 10], [8, 9, 11, 14], [12, 13, 15, 18]];
const PUSH: Table = [[0, 5, 8, 15], [5, 8, 12, 20], [10, 13, 18, 25], [20, 23, 28, 35], [30, 33, 38, 45]];
const PLANK: Table = [[0, 20, 40, 60], [20, 30, 45, 75], [45, 55, 70, 90], [60, 70, 90, 120]];
const STAND: Table = [[1, 5, 10, 20], [10, 15, 20, 30], [20, 25, 30, 45], [30, 35, 45, 60]];
/** The three goals above `now`, each past the one before it; a top already reached leaves nothing to add. */
export function climb(now: number, table: Table, least: number, most: number): readonly [number?, number?, number?] {
  const row = table.filter(([from]) => from <= now + 1e-9).at(-1) ?? table[0];
  let before = now;
  return row.slice(1).map(value => {
    const goal = Math.min(most, before ? Math.max(value, before + least) : value);
    if (goal < before + least / 2) return undefined;
    before = goal; return goal;
  }) as [number?, number?, number?];
}

/** Where the top comes before the year's end, it becomes the year's goal, not one to reach twice. */
const topLast = ([soon, season, year]: readonly (number | undefined)[]) => year ? [soon, season, year] : season ? [soon, undefined, season] : [undefined, undefined, soon];

/** What people who lift in pounds call a distance, and everyone else. */
export function farText(metres: number, unit: WeightUnit, kind: 'run' | 'swim'): string {
  if (kind === 'swim') return unit === 'lb' ? `${(Math.round(metres / METRES_PER.yard / 50) * 50).toLocaleString('en')} yards` : `${(Math.round(metres / 50) * 50).toLocaleString('en')} m`;
  return unit === 'lb' ? `${plainNumber(Math.max(.5, Math.round(metres / METRES_PER.mile * 2) / 2))} mi` : `${plainNumber(Math.max(.5, Math.round(metres / 500) / 2))} km`;
}
/** Half a mile or kilometre, and 50 yards or metres. */
const stepOf = (unit: WeightUnit, kind: 'run' | 'swim') => kind === 'run' ? unit === 'lb' ? METRES_PER.mile / 2 : 500 : unit === 'lb' ? METRES_PER.yard * 50 : 50;
/** A goal as it is written, so that doing what it says always counts. */
function asWritten(metres: number, unit: WeightUnit, kind: 'run' | 'swim'): number {
  if (kind === 'run' && [5000, 10_000, HALF, MARATHON].includes(metres)) return metres;
  const step = stepOf(unit, kind);
  return Math.max(1, Math.round(metres / step)) * step;
}
/** Rounded down, so a run that falls short never reads like the goal. */
const soFarText = (metres: number, unit: WeightUnit, kind: 'run' | 'swim') => kind === 'run' ? `${plainNumber(Math.floor(metres / (unit === 'lb' ? METRES_PER.mile : 1000) * 10) / 10)} ${unit === 'lb' ? 'mi' : 'km'}` : `${(Math.floor(metres / (unit === 'lb' ? METRES_PER.yard : 1) / 10) * 10).toLocaleString('en')} ${unit === 'lb' ? 'yards' : 'm'}`;
const runText = (metres: number, unit: WeightUnit) => metres === 5000 ? 'Run 5K' : metres === 10_000 ? 'Run 10K' : metres === HALF ? 'Run a half marathon' : metres === MARATHON ? 'Run a marathon' : `Run ${farText(metres, unit, 'run')}`;
const spoken = (at: number, count: string) => `${at} ${count}${at === 1 ? '' : 's'}`;

interface Track { readonly groups: readonly MuscleGroup[]; readonly goals: Partial<Record<Stage, Goal>> }
/** Everything the tracks are worked out from. `at` is when the goals were fixed. */
interface Facts { readonly data: WorkoutData; readonly now: number; readonly at: number; readonly week: number; readonly unit: WeightUnit; readonly health: HealthReading | null; readonly said?: number; readonly areas: readonly CareArea[]; readonly dates: readonly number[] }

/** Counted from the birth year alone, so up to a year too many. */
const yearsOld = ({ about }: WorkoutData, now: number) => about?.birthYear === undefined ? undefined : new Date(now).getFullYear() - about.birthYear;

/** The best a person did between two moments, in reps or seconds, without help. */
function bestSet(history: readonly Workout[], is: (name: string) => boolean, value: (set: WorkoutSet) => number | undefined, from: number, to: number): number {
  let best = 0;
  for (const { finishedAt: when, exercises } of history) if (when !== null && when > from && when <= to)
    for (const { name, sets } of exercises) if (is(name)) for (const set of sets) if (set.kind !== 'warmup' && set.weight >= 0) best = Math.max(best, value(set) ?? 0);
  return best;
}
const reps = (set: WorkoutSet) => set.reps, seconds = (set: WorkoutSet) => set.seconds;

interface Skill {
  readonly id: string; readonly groups: readonly MuscleGroup[]; /** A name for what loads the body the same way. */ readonly loads: string; /** Whether the person asked not to be given it. */ readonly unwanted: (avoid: readonly string[]) => boolean; readonly is: (name: string) => boolean;
  readonly value: typeof reps | typeof seconds; readonly table: Table; readonly least: number; readonly most: number; readonly text: (value: number) => string; readonly soFar: (value: number) => string;
  /** The first week for someone with nothing logged. */ readonly start: { readonly text: string; readonly note?: string; readonly is?: (name: string) => boolean };
  /** Who should leave it out. Shown with the first goal, whatever the log says. */ readonly caution?: string;
  /** Goals for someone who can't do one yet. */ readonly before?: (facts: Facts, skill: Skill) => Partial<Record<Stage, Goal>>;
}
const named = (...names: string[]) => (name: string) => names.some(other => sameLift(other, name));
const logged = (facts: Facts, is: (name: string) => boolean, from: number) => facts.data.history.some(({ finishedAt: when, exercises }) => when !== null && when > from && when <= facts.now && exercises.some(({ name, sets }) => is(name) && sets.some(set => set.kind !== 'warmup')));
function skillTrack(skill: Skill, facts: Facts): Track {
  const { data: { history }, at, now, week } = facts, { id, is, value, text } = skill;
  const before = bestSet(history, is, value, at - LATELY, at), since = bestSet(history, is, value, at, now), thisWeek = bestSet(history, is, value, week, now);
  const goal = (wanted: number, best = since): Goal => ({ id, text: text(wanted), done: best >= wanted, ...(best > 0 && best < wanted ? { soFar: skill.soFar(best) } : {}) });
  const firstNote = [skill.start.note, skill.caution].filter(Boolean).join(' ');
  const first: Goal = { id, text: skill.start.text, ...(firstNote ? { note: firstNote } : {}), done: logged(facts, skill.start.is ?? is, week) };
  if (!before && skill.before) return { groups: skill.groups, goals: { week: first, ...skill.before(facts, skill) } };
  const [soon, season, year] = topLast(climb(before, skill.table, skill.least, skill.most));
  return { groups: skill.groups, goals: { week: before ? { ...goal(Math.max(1, Math.round(before * .6)), thisWeek), ...(skill.caution ? { note: skill.caution } : {}) } : first,
    ...(soon ? { soon: goal(soon) } : {}), ...(season ? { season: goal(season) } : {}), year: year ? goal(year) : { ...goal(skill.most), note: 'You’re there. Keep it.' } } };
}
const isPull = named('Pull-up', 'Chin-up'), isWall = (name: string) => /hand ?-?stand/i.test(name) && /wall/i.test(name), isFree = (name: string) => /hand ?-?stand/i.test(name) && !/wall|push|walk/i.test(name);
const SKILLS = {
  pull: { id: 'pull', groups: ['back', 'arms'], loads: 'Pull-up', unwanted: avoid => isAvoided('Pull-up', avoid), is: isPull, value: reps, table: PULL, least: 1, most: 20, text: n => `Do ${spoken(n, 'pull-up')}`, soFar: n => `Most so far: ${n}`,
    start: { text: 'Try assisted pull-ups', note: 'Or a lat pulldown.', is: name => isPull(name) || sameLift(name, 'Lat pulldown') },
    before: (facts, skill) => {
      const since = bestSet(facts.data.history, isPull, reps, facts.at, facts.now);
      const practised = (from: number, to = facts.now) => facts.data.history.filter(({ finishedAt: when, exercises }) => when !== null && when > from && when <= to && exercises.some(({ name, sets }) => (isPull(name) || sameLift(name, 'Lat pulldown')) && sets.some(set => set.kind !== 'warmup'))).length;
      const often = (wanted: number, times: number, note?: string): Goal => ({ id: skill.id, text: `Practise pull-ups in ${wanted} workouts`, ...(note ? { note } : {}), done: times >= wanted || since > 0, ...(since === 0 && times > 0 && times < wanted ? { soFar: `${times} so far` } : {}) });
      // Every 20 workouts count, and the next 20 are never done before this month's four.
      const wanted = Math.ceil((practised(-Infinity, facts.at) + 4) / 20) * 20;
      return { soon: often(4, practised(facts.at), 'Assisted ones and lat pulldowns count.'), season: often(wanted, practised(-Infinity)), year: { id: skill.id, text: skill.text(1), note: 'Without help. Many people need longer.', done: since > 0 } };
    } },
  push: { id: 'push', groups: ['chest', 'arms'], loads: 'Bench press', unwanted: avoid => isAvoided('Push-up', avoid), is: named('Push-up'), value: reps, table: PUSH, least: 2, most: 50, text: n => `Do ${spoken(n, 'push-up')} in a row`, soFar: n => `Most so far: ${n}`, start: { text: 'Try a set of push-ups', note: 'Hands on a bench makes them easier.' } },
  plank: { id: 'plank', groups: ['core'], loads: 'Plank', unwanted: avoid => isAvoided('Plank', avoid), is: named('Plank'), value: seconds, table: PLANK, least: 5, most: 120, text: n => `Hold a plank for ${n} seconds`, soFar: n => `Longest so far: ${n} s`, start: { text: 'Hold a plank for 10 seconds' } },
  stand: { id: 'stand', groups: ['shoulders', 'core'], loads: 'Overhead press', unwanted: avoid => avoid.some(name => /hand ?-?stand/i.test(name)), is: isFree, value: seconds, table: STAND, least: 5, most: 60, text: n => `Hold a handstand for ${n} seconds`, soFar: n => `Longest so far: ${n} s`,
    caution: 'No handstands if you’re pregnant or have glaucoma or high blood pressure.',
    start: { text: 'Hold a downward dog for 20 seconds', note: 'Or a wall handstand, if you already do them.', is: name => isWall(name) || isFree(name) || /downward dog/i.test(name) },
    before: (facts, skill) => {
      const wall = bestSet(facts.data.history, name => isWall(name) || isFree(name), seconds, facts.at, facts.now), free = bestSet(facts.data.history, isFree, seconds, facts.at, facts.now);
      const goal = (n: number, best: number, text: string, note?: string): Goal => ({ id: skill.id, text, ...(note ? { note } : {}), done: best >= n, ...(best > 0 && best < n ? { soFar: skill.soFar(best) } : {}) });
      return { soon: goal(10, wall, 'Hold a wall handstand for 10 seconds', 'Clear the space around you, and log it in seconds.'), season: goal(20, wall, 'Hold a wall handstand for 20 seconds'), year: goal(5, free, skill.text(5), 'Without the wall. Many people need longer.') };
    } },
} satisfies Record<string, Skill>;

const KINDS: Record<'run' | 'swim', readonly CardioKind[]> = { run: ['run'], swim: ['swim'] };
const farthest = (facts: Facts, kind: 'run' | 'swim', from: number, to: number) => facts.health ? cardioSessions(facts.health).filter(session => KINDS[kind].includes(session.kind) && session.start > from && session.start <= to).reduce((most, session) => Math.max(most, session.metres ?? 0), 0) : 0;
function distanceTrack(kind: 'run' | 'swim', facts: Facts): Track & { readonly unknown: boolean } {
  const { at, now, week, unit, said, data } = facts, recorded = farthest(facts, kind, at - LATELY, at), years = yearsOld(data, now), most = kind === 'swim' ? 5000 : years === undefined || years >= 18 ? MARATHON : years >= 16 ? MOST_UNDER_18 : MOST_UNDER_16, before = Math.min(most, recorded || said || 0);
  const since = farthest(facts, kind, at, now), sessions = facts.health ? cardioSessions(facts.health).filter(session => session.start >= week && (KINDS[kind].includes(session.kind) || (kind === 'run' && session.kind === 'walk'))) : [];
  const text = (metres: number) => kind === 'run' ? runText(metres, unit) : `Swim ${farText(metres, unit, 'swim')} in one session`;
  // A watch that stops a few metres short still counts.
  const goal = (wanted: number, best = since): Goal => { const metres = asWritten(wanted, unit, kind), done = best >= metres * .98; return { id: kind, text: text(metres), done, ...(best > 0 && !done ? { soFar: `Longest so far: ${soFarText(best, unit, kind)}` } : {}) }; };
  const least = kind === 'swim' ? 50 : 500;
  // Rounding must not make two goals read the same, so the later one goes a step further.
  let last = 0;
  const [soon, season, year] = topLast(climb(before, kind === 'run' ? RUN : SWIM, least, most).map(metres => {
    if (!metres || (kind === 'run' && metres > LONGEST_TRAINING_RUN && metres < MARATHON)) return undefined;
    const written = asWritten(metres, unit, kind), next = written > last ? written : asWritten(last + stepOf(unit, kind), unit, kind);
    if (next > most) return undefined;
    last = next; return next;
  })), easy = Math.round(before * .5 / least) * least;
  return { groups: kind === 'run' ? ['legs'] : ['back', 'shoulders'], unknown: !before && !since, goals: {
    week: before ? { ...goal(Math.max(least, easy), farthest(facts, kind, week, now)), note: 'Easy enough to talk.', ...(kind === 'swim' ? { note: 'Rest at the wall whenever you like.' } : {}) }
      : { id: kind, text: kind === 'run' ? 'Walk and run for 20 minutes' : 'Swim for 20 minutes', note: kind === 'run' ? 'Walk whenever you want to.' : 'Where a lifeguard is on duty, with rests at the wall. If you can’t swim yet, take lessons first.', done: sessions.some(session => session.seconds >= 1150) },
    ...(soon ? { soon: { ...goal(soon), ...(kind === 'run' ? { note: 'Make your longest run only a little longer each time.' } : {}) } } : {}), ...(season ? { season: goal(season) } : {}), year: year ? { ...goal(year), ...(kind === 'run' && year === MARATHON ? { note: 'Follow a marathon plan for the last 18 weeks.' } : {}) } : { ...goal(most), note: 'You’ve done it before. Do it again.' } } };
}

/** What someone new to a lift might do for five reps by the end of the year, as a share of their weight: our judgment, for people under 30. */
const SHARE: Readonly<Record<string, readonly [man: number, woman: number]>> = { 'Back squat': [1, .75], Deadlift: [1.25, .95], 'Bench press': [.7, .45], 'Bent-over row': [.6, .4] };
/** How much of that is left from this age on, by the middle bench press of each age group at the Cooper Institute. */
const SHARE_BY_AGE: readonly (readonly [years: number, share: number])[] = [[60, .64], [50, .7], [40, .8], [30, .88], [0, 1]];
const USUAL: Readonly<Partial<Record<MuscleGroup, readonly string[]>>> = { legs: ['Back squat', 'Deadlift', 'Leg press', 'Hip thrust', 'Seated leg curl'], back: ['Bent-over row', 'Seated cable row', 'Machine row', 'Lat pulldown'], chest: ['Bench press', 'Chest press', 'Dumbbell bench press'] };
/** No lift goal is further above a recent best than this share by the year's end, and less before, whatever the trend: our judgment, within what people gain in a first year. */
const MOST_GAIN = { adult: .4, under18: .2 } as const;
const KG_PER_LB = .45359237;
const weighted = (weight: number, unit: WeightUnit, count: number) => `${plainNumber(Math.round(weight * 100) / 100)} ${unit} for ${count === 1 ? '1 rep' : `${count} reps`}`;
const liftDone = (history: readonly Workout[], lift: { name: string; unit: WeightUnit }, weight: number, count: number, from: number, to: number) => history.some(({ finishedAt: when, unit, exercises }) => when !== null && when > from && when <= to && unit === lift.unit
  && exercises.some(({ name, bodyweight, sets }) => name === lift.name && !bodyweight && sets.some(set => set.kind !== 'warmup' && (set.reps ?? 0) >= count && set.weight >= weight - 1e-9)));

/** Goals for a lift the log says enough about. */
function liftTrack(name: string, unit: WeightUnit, facts: Facts): Track | null {
  const { data, now, at, week, dates } = facts, find = (lifts: readonly ForecastLift[]) => lifts.find(lift => lift.name === name && lift.unit === unit);
  const then = data.history.filter(({ finishedAt: when }) => when !== null && when <= at), early = find(forecastLifts(then, at));
  // Someone newer gets goals at the first workout that says enough, and those hold until the month is over too.
  let from = at, history = then, lift = early;
  for (const moment of data.history.flatMap(({ finishedAt: when }) => when !== null && when > at && when <= now ? [when] : []).sort((a, b) => a - b)) {
    if (lift) break;
    from = moment; history = data.history.filter(({ finishedAt: when }) => when !== null && when <= moment); lift = find(forecastLifts(history, moment));
  }
  if (!lift) return null;
  const known = lift, days = Math.max(plannedDays(data) ?? 0, recentDays(history, from));
  const steps = goalSteps(lift, { days }, from, dates), last = lift.sessions.at(-1)!, best = Math.max(...lift.sessions.filter(session => last.at - session.at <= 42 * DAY).map(session => weightFor(session.strength, lift.reps)));
  const group = groupFor(name), id = `lift ${unit} ${name}`, done = (weight: number, since = at) => liftDone(data.history, known, weight, known.reps, since, now);
  // A steep start says little about a whole year.
  const gain = ageGate(data.about?.birthYear, now) === 'under' ? MOST_GAIN.under18 : MOST_GAIN.adult;
  let before = best;
  const step = plateStep(best * .85, unit), easy = Math.max(step, Math.floor(best * .85 / step) * step), body = bodyNumbers(data, now).weight, kilos = unit === 'kg' ? 1 : KG_PER_LB;
  const goals: Partial<Record<Stage, Goal>> = { week: { id, text: `${name}, ${weighted(easy, unit, lift.reps)}`, note: 'Lighter than your best.', done: done(easy, week) } };
  for (const { date, weight: likely } of steps) {
    const ceiling = best * (1 + gain * [.3, .6, 1][dates.indexOf(date)]), size = plateStep(ceiling, unit), weight = Math.min(likely, Math.floor(ceiling / size + 1e-9) * size);
    if (weight <= before) continue;
    before = weight;
    const stage = STAGES[dates.indexOf(date) + 1], times = body ? Math.round(weight * kilos / body * 10) / 10 : 0;
    goals[stage] = { id, text: `${name}, ${weighted(weight, unit, lift.reps)}`, done: done(weight), ...(stage === 'year' && times >= .5 ? { note: times === 1 ? 'About what you weigh.' : `About ${plainNumber(times)} times what you weigh.` } : {}) };
  }
  return { groups: group ? [group] : [], goals };
}
/** Goals for a lift with too little in the log: get used to it, then a share of what the person weighs. */
function newLiftTrack(name: string, group: MuscleGroup, facts: Facts): Track {
  const { data, now, at, week, unit } = facts, id = `lift ${unit} ${name}`, is = named(name), { weight, height } = bodyNumbers(data, now), shares = SHARE[name];
  const times = data.history.filter(({ finishedAt: when, exercises }) => when !== null && when <= now && exercises.some(item => is(item.name) && item.sets.some(set => set.kind !== 'warmup'))).length, called = nameInSentence(name);
  const often = (count: number, note?: string): Goal => ({ id, text: `Do ${called} in ${count} workouts`, ...(note ? { note } : {}), done: times >= count, ...(times > 0 && times < count ? { soFar: `${times} so far` } : {}) });
  const goals: Partial<Record<Stage, Goal>> = { week: { id, text: `Try ${called} with a light weight`, note: 'Stop with a few reps left in you.', done: logged(facts, is, week) }, soon: often(4, 'Then your own log sets the weights.'), season: often(12), year: often(50) };
  // A weight to lift is only for adults, and never grows with weight beyond what the height explains.
  if (weight && shares && shapeAllowed(data.about?.birthYear, false, now)) {
    const counted = Math.min(weight, height ? 25 * (height / 100) ** 2 : weight), byAge = SHARE_BY_AGE.find(([from]) => yearsOld(data, now)! >= from)![1], target = counted * byAge * shares[data.about?.figure === 'man' ? 0 : 1] / (unit === 'kg' ? 1 : KG_PER_LB);
    for (const [stage, share] of [['season', .7], ['year', 1]] as const) {
      // All four are barbell lifts, so a goal is one that plates can make.
      const step = unit === 'kg' ? 2.5 : 5, goal = Math.max(step, Math.round(target * share / step) * step);
      goals[stage] = { id, text: `${name}, ${weighted(goal, unit, 5)}`, done: liftDone(data.history, { name, unit }, goal, 5, at, now), ...(stage === 'year' ? { note: height ? 'Worked out from your age, height and weight.' : 'Worked out from your age and weight.' } : {}) };
    }
  }
  return { groups: [group], goals };
}
function daysTrack(facts: Facts, all: boolean): Track {
  const { data, now, at, week } = facts, planned = plannedDays(data), lately = recentDays(data.history.filter(({ finishedAt: when }) => when !== null && when < week), now), first = Math.max(1, Math.min(planned ?? 7, Math.ceil(lately - .05))), done = weeklyMuscleTraining(data.history, now, 1)[0].daysTrained;
  const goals: Partial<Record<Stage, Goal>> = { week: { id: 'days', text: first === 1 ? 'Train once' : `Train on ${first} days`, done: done >= first, ...(done > 0 && done < first ? { soFar: `${done} done so far` } : {}) } };
  if (all) {
    const from = Math.max(1, Math.round(recentDays(data.history.filter(({ finishedAt: when }) => when !== null && when <= at), at))), most = Math.max(planned ?? 3, 2), lately6 = recentDays(data.history, now);
    let before = from;
    for (const stage of ['soon', 'season'] as const) if (before < most) { before++; goals[stage] = { id: 'days', text: `Train ${before} days a week`, note: 'On average, over six weeks.', done: lately6 >= before - .05 }; }
  }
  return { groups: [], goals };
}

const PATH_TRACKS: Readonly<Record<GoalPathId, readonly (keyof typeof SKILLS | 'run' | 'swim' | 'lifts' | 'legs' | 'back' | 'days')[]>> = {
  lift: ['lifts'], athlete: ['run', 'pull', 'legs'], run: ['run', 'legs'], swim: ['swim', 'back'], yoga: ['stand', 'push', 'plank'], trainer: ['legs', 'pull', 'push'], desk: ['days', 'pull', 'plank'] };

export function goalPlan({ data, memory, now, health = null, lift: wanted }: { data: WorkoutData; memory: Pick<MitraMemory, 'path' | 'life'>; now: number; health?: HealthReading | null; /** A lift to have goals for, whatever the path. */ lift?: Pick<ForecastLift, 'name' | 'unit'> }): GoalPlan {
  const path = pathOf(data, memory), at = goalsFrom(now), dates = goalDates(now), areas = careAreas(data.about?.injuries), avoid = data.training?.avoid, [{ start }] = weeklyMuscleTraining([], now, 1);
  const facts: Facts = { data, now, at, week: start - 1, unit: unitFor(data), health, said: memory.path?.from, areas, dates };
  const fine = (name: string) => !isAvoided(name, avoid) && !loadsArea(name, areas), tracks: Track[] = [], held = new Set<CareArea>();
  const hold = (...names: readonly CareArea[]) => areas.filter(area => names.includes(area)).map(area => held.add(area)).length > 0;
  let asksDistance: GoalPlan['asksDistance'];
  const known = mainFirst(forecastLifts(data.history, now), now).filter(lift => fine(lift.name)), used = new Set<string>();
  const addLift = (group?: MuscleGroup) => {
    const lift = known.find(item => !used.has(item.name) && (!group || groupFor(item.name) === group)), track = lift && liftTrack(lift.name, lift.unit, facts);
    if (track) { used.add(lift.name); tracks.push(track); return; }
    for (const area of group ? [group] : ['legs', 'chest', 'back'] as const) { const name = USUAL[area]!.find(other => fine(other) && !used.has(other)); if (name) { used.add(name); tracks.push(newLiftTrack(name, area, facts)); return; } }
  };
  const chosen = wanted && liftTrack(wanted.name, wanted.unit, facts);
  if (chosen) { used.add(wanted.name); tracks.push(chosen); }
  for (const part of PATH_TRACKS[path]) {
    if (part === 'lifts') { addLift(); if (!chosen) addLift(); }
    else if (part === 'legs' || part === 'back') { if (!chosen) addLift(part); }
    else if (part === 'days') tracks.push(daysTrack(facts, true));
    else if (part === 'run' || part === 'swim') {
      if (hold(...(part === 'run' ? ['Knees', 'Hips'] as const : ['Shoulders'] as const))) continue;
      const track = distanceTrack(part, facts); tracks.push(track);
      if (track.unknown || (!farthest(facts, part, at - LATELY, now) && memory.path?.from !== undefined)) asksDistance = part;
    } else {
      const skill: Skill = SKILLS[part], sore = areas.filter(area => loadsArea(skill.loads, [area]));
      if (sore.length) { sore.forEach(area => held.add(area)); continue; }
      if (!skill.unwanted(avoid ?? [])) tracks.push(skillTrack(skill, facts));
    }
  }
  const { life } = memory, waits = life && life.from <= dateKey(now), week = PATH_TRACKS[path][0] === 'days' ? [] : [daysTrack(facts, false)];
  const first = tracks.find(track => track.goals.week && track.goals.week.id !== 'days'), stages = STAGES.map((stage, i): GoalStage => ({ stage, ...(i ? { date: dates[i - 1] } : {}),
    goals: stage === 'week' ? waits ? [] : [...week, ...(week.length ? [] : tracks.filter(track => track.goals.week?.id === 'days')), ...(first ? [first] : [])].flatMap(track => track.goals.week ?? []) : tracks.flatMap(track => track.goals[stage] ?? []) }));
  const sore = [...held];
  return { path, stages: stages.filter(({ goals }) => goals.length), ...(asksDistance ? { asksDistance } : {}), groups: [...new Set(tracks.flatMap(track => track.groups))],
    waiting: [...(waits ? [`${lifeText(life, now)}, so this week has no goal.`] : []), ...(sore.length ? [`You marked your ${areaWords(sore)} as sore, so goals that load ${sore.length === 1 && !areaWords(sore).endsWith('s') ? 'it' : 'them'} wait until you mark ${sore.length === 1 && !areaWords(sore).endsWith('s') ? 'it' : 'them'} better.`] : [])] };
}

/** Distances to pick from when nothing is recorded, in metres; 0 is not yet. */
export const DISTANCES: Readonly<Record<'run' | 'swim', readonly number[]>> = { run: [0, 3000, 5000, 10_000, HALF], swim: [0, 200, 400, 1000, 1500] };
