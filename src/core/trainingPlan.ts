import type { MuscleGroup, PlanDay, TrainingGoal, TrainingPlan, TrainingSetup } from '@/types/training';
import type { WeightUnit, Workout, WorkoutData } from '@/types/workout';
import { BUILT_IN_EXERCISES } from './exerciseCatalog';
import { dayName, draftFromMuscles, draftFromWorkout, groupFor, GROUPS, lightsFor, plannedExercise, sameLift, withoutExercise, type DraftExercise, type WorkoutDraft } from './liftPlan';

const PUSH: PlanDay = { muscles: ['chest', 'shoulders', 'arms'] }, PULL: PlanDay = { muscles: ['back', 'arms'] }, LEGS: PlanDay = { muscles: ['legs'] };
const UPPER: PlanDay = { muscles: ['chest', 'back', 'shoulders', 'arms'] }, LOWER: PlanDay = { muscles: ['legs', 'core'] }, FULL: PlanDay = { muscles: GROUPS };
const ONE_EACH: readonly PlanDay[] = [{ muscles: ['chest'] }, { muscles: ['back'] }, LEGS, { muscles: ['shoulders'] }, { muscles: ['arms'] }];
const repeat = (count: number, days: readonly PlanDay[]) => Array.from({ length: count }, (_, i) => days[i % days.length]);

export interface Split extends TrainingPlan { readonly note: string }
/** The usual ways to divide a week, by how many days someone lifts. */
export const SPLITS: Readonly<Record<number, readonly Split[]>> = {
  1: [{ name: 'Full body', note: 'Everything in one day', days: [FULL] }],
  2: [{ name: 'Full body', note: 'Everything, twice', days: repeat(2, [FULL]) }, { name: 'Upper, lower', note: 'One day each', days: [UPPER, LOWER] }],
  3: [{ name: 'Push, pull, legs', note: 'One day each', days: [PUSH, PULL, LEGS] }, { name: 'Full body', note: 'Everything, three times', days: repeat(3, [FULL]) }],
  4: [{ name: 'Upper, lower', note: 'Each one twice', days: repeat(4, [UPPER, LOWER]) }, { name: 'Push, pull', note: 'Each one twice, legs with pull', days: repeat(4, [PUSH, { muscles: ['back', 'legs'] }]) }],
  5: [{ name: 'Upper, lower, push, pull, legs', note: 'One day each', days: [UPPER, LOWER, PUSH, PULL, LEGS] }, { name: 'One muscle a day', note: 'Chest, back, legs, shoulders, arms', days: ONE_EACH }],
  6: [{ name: 'Push, pull, legs', note: 'Each one twice', days: repeat(6, [PUSH, PULL, LEGS]) }, { name: 'Arnold split', note: 'Chest and back, shoulders and arms, legs', days: repeat(6, [{ muscles: ['chest', 'back'] }, { muscles: ['shoulders', 'arms'] }, LEGS]) }],
  7: [{ name: 'Push, pull, legs', note: 'On repeat', days: repeat(7, [PUSH, PULL, LEGS]) }, { name: 'One muscle a day', note: 'On repeat', days: repeat(7, ONE_EACH) }],
};
export const OWN_PLAN = 'My own';
export const GOAL_NAMES: Readonly<Record<TrainingGoal, string>> = { strength: 'Get stronger', muscle: 'Build muscle', fitness: 'Stay fit', event: 'Train for an event' };

/** Parts of the body people can ask to go easy on, as saved in `about.injuries`. */
export const CARE_AREAS = ['Knees', 'Hips', 'Lower back', 'Shoulders', 'Elbows', 'Wrists'] as const;
export type CareArea = typeof CARE_AREAS[number];
/** Lifts that commonly load each area most. A plain list, not medical advice. */
const LOADS: Record<CareArea, readonly string[]> = {
  Knees: ['Back squat', 'Front squat', 'Goblet squat', 'Hack squat', 'Bulgarian split squat', 'Lunge', 'Leg press', 'Leg extension'],
  Hips: ['Back squat', 'Front squat', 'Goblet squat', 'Hack squat', 'Bulgarian split squat', 'Lunge', 'Leg press', 'Deadlift', 'Romanian deadlift', 'Hip thrust', 'Leg raise', 'Hanging knee raise'],
  'Lower back': ['Back squat', 'Front squat', 'Deadlift', 'Romanian deadlift', 'Bent-over row', 'One-arm dumbbell row', 'Overhead press', 'Back extension', 'Russian twist', 'Leg raise'],
  Shoulders: ['Bench press', 'Incline bench press', 'Incline dumbbell press', 'Decline bench press', 'Dumbbell fly', 'Overhead press', 'Dumbbell shoulder press', 'Lateral raise', 'Cable lateral raise', 'Front raise', 'Upright row', 'Dip', 'Pull-up', 'Chin-up', 'Overhead triceps extension'],
  Elbows: ['Barbell curl', 'Preacher curl', 'Triceps pushdown', 'Overhead triceps extension', 'Skull crusher', 'Dip', 'Chin-up', 'Pull-up'],
  Wrists: ['Barbell curl', 'Bench press', 'Incline bench press', 'Overhead press', 'Push-up', 'Front squat', 'Upright row', 'Plank'],
};
export function careAreas(injuries: readonly string[] | undefined): CareArea[] { return CARE_AREAS.filter(area => injuries?.includes(area)); }
export function loadsArea(name: string, areas: readonly CareArea[]): boolean { return areas.some(area => LOADS[area].includes(name)); }
/** "knees", "knees and hips", "knees, hips and wrists". */
export function areaWords(areas: readonly string[]): string {
  const words = areas.map(area => area.toLowerCase());
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/** Swaps a trainer would reach for first, where the list below would offer something harder or less alike. */
const FIRST_SWAP: Readonly<Record<string, string>> = { 'Bent-over row': 'Chest-supported row', 'Overhead press': 'Dumbbell shoulder press' };
/** A curl does not replace a triceps lift, though both train the arms. Typed names count by their words. */
const TRICEPS = ['Triceps pushdown', 'Overhead triceps extension', 'Skull crusher', 'Dip'];
const trainsTriceps = (name: string) => TRICEPS.includes(name) || /tricep|skull|push ?down|\bdips?\b/i.test(name);
/** Swaps the named exercises for others that train the same muscles and suit the person, or leaves out any with no match. */
function workAround(exercises: readonly DraftExercise[], history: readonly Workout[], { areas = [], avoid }: Wishes, unwanted: (item: DraftExercise) => boolean): readonly DraftExercise[] {
  const used = new Set(exercises.map(item => item.name));
  let out = exercises;
  for (const item of exercises) {
    if (!unwanted(item)) continue;
    const lights = lightsFor(item.name), shared = (name: string) => lightsFor(name).filter(light => lights.includes(light)).length;
    const fits = BUILT_IN_EXERCISES.filter(other => groupFor(other.name) === groupFor(item.name) && !used.has(other.name) && !loadsArea(other.name, areas)
      && !isAvoided(other.name, avoid) && trainsTriceps(other.name) === trainsTriceps(item.name))
      // Then the closest match by muscles; an equal one keeps the catalog's order.
      .sort((a, b) => Number(b.name === FIRST_SWAP[item.name]) - Number(a.name === FIRST_SWAP[item.name]) || shared(b.name) - shared(a.name))[0];
    if (!fits) { out = withoutExercise(out, item.id); continue; }
    used.add(fits.name);
    const swap = { ...plannedExercise(fits.name, history, item.targetSets, item.targetReps === undefined ? undefined : Math.max(8, item.targetReps)), id: item.id, ...(item.superset === undefined ? {} : { superset: item.superset }) };
    out = out.map(other => other.id === item.id ? swap : other);
  }
  return out;
}

/** Whether the person asked not to be offered this exercise, however the name is written. */
export function isAvoided(name: string, avoid: readonly string[] = []): boolean { return avoid.some(other => sameLift(other, name)); }
/** The training answers with one exercise marked "Don't suggest this", or that mark taken off. */
export function withAvoided(training: TrainingSetup | undefined, name: string, on: boolean): TrainingSetup {
  const others = (training?.avoid ?? []).filter(other => !sameLift(other, name)), avoid = on ? [...others, name] : others;
  return { ...training, avoid: avoid.length ? avoid : undefined };
}
/** Puts another exercise in the place of one the person just asked not to be offered. */
export function swapOut(draft: WorkoutDraft, id: string, history: readonly Workout[], wishes: Wishes): WorkoutDraft {
  return { ...draft, exercises: workAround(draft.exercises, history, wishes, item => item.id === id) };
}
/** An earlier workout offered again, without the exercises the person has since asked not to be offered. */
export function skipAvoided(draft: WorkoutDraft, history: readonly Workout[], wishes: Wishes): WorkoutDraft {
  return { ...draft, exercises: workAround(draft.exercises, history, wishes, item => isAvoided(item.name, wishes.avoid)) };
}

/** What a person asked for, which shapes the workouts the app builds for them. */
export interface Wishes { readonly goal?: TrainingGoal; readonly areas?: readonly CareArea[]; readonly avoid?: readonly string[] }
export function wishesOf({ training, about }: WorkoutData): Wishes { return { goal: training?.goal, areas: careAreas(about?.injuries), avoid: training?.avoid }; }
/** Strength keeps the heavy sets of few reps. The other goals do better with more reps. */
const FEWEST: Partial<Record<TrainingGoal, number>> = { muscle: 8, fitness: 10, event: 8 };

/** A workout for these muscles that follows the goal and goes easy on sore areas. */
export function draftForMuscles(muscles: readonly MuscleGroup[], unit: WeightUnit, history: readonly Workout[], newId: () => string, wishes: Wishes = {}): WorkoutDraft {
  const { goal } = wishes;
  const draft = draftFromMuscles(muscles, unit, history, newId), fewest = goal ? FEWEST[goal] ?? 0 : 0;
  const aimed = draft.exercises.map(item => item.targetReps !== undefined && item.targetReps < fewest ? { ...item, targetReps: fewest } : item);
  return goEasy({ ...draft, exercises: aimed }, history, wishes);
}
function goEasy(draft: WorkoutDraft, history: readonly Workout[], wishes: Wishes): WorkoutDraft {
  const { areas = [], avoid } = wishes, loads = (name: string) => loadsArea(name, areas);
  const exercises = workAround(draft.exercises, history, wishes, item => loads(item.name) || isAvoided(item.name, avoid));
  // Only an area is worth explaining each time; someone who marked an exercise knows why it is gone.
  return { ...draft, exercises, ...(draft.exercises.some(item => loads(item.name)) ? { note: `Goes easy on your ${areaWords(areas)}` } : {}) };
}

export interface NamedDay extends PlanDay { readonly name: string }
const sameDay = (a: PlanDay, b: PlanDay) => dayKey(a) === dayKey(b);
const dayKey = (day: PlanDay) => `${GROUPS.filter(group => day.muscles.includes(group)).join()}|${(day.exercises ?? []).join('|')}`;

/** The different days of a plan, each with its own name: two that would share one become "Full Body A" and "Full Body B". */
export function planDays(plan: TrainingPlan | undefined): NamedDay[] {
  const days: PlanDay[] = [];
  for (const day of plan?.days ?? []) if (!days.some(other => sameDay(day, other))) days.push(day);
  const names = days.map(day => dayName(day.muscles));
  return days.map((day, i) => {
    const alike = names.flatMap((name, at) => name === names[i] ? [at] : []);
    return { ...day, name: alike.length > 1 ? `${names[i]} ${'ABCDEFG'[alike.indexOf(i)]}` : names[i] };
  });
}
/** The plan's day done longest ago; one never done comes first, in the plan's order. */
export function nextPlanDay(plan: TrainingPlan | undefined, history: readonly Workout[]): { day: NamedDay; last?: Workout } | undefined {
  return planDays(plan).map(day => ({ day, last: lastNamed(day.name, history) }))
    .reduce<{ day: NamedDay; last?: Workout } | undefined>((best, item) => !best || (item.last?.finishedAt ?? -Infinity) < (best.last?.finishedAt ?? -Infinity) ? item : best, undefined);
}
/** The latest finished workout with this name. */
export function lastNamed(name: string, history: readonly Workout[]): Workout | undefined {
  return history.filter(workout => workout.finishedAt !== null && workout.name === name).sort((a, b) => b.finishedAt! - a.finishedAt!)[0];
}
/**
 * One day of the plan as a workout: as it was last done, else the exercises the person chose, else the usual ones for
 * its muscles. Exercises they chose by name stay, whatever they load, until they ask not to be offered one.
 */
export function draftFromPlanDay(day: NamedDay, unit: WeightUnit, history: readonly Workout[], newId: () => string, wishes: Wishes = {}): WorkoutDraft {
  const last = lastNamed(day.name, history);
  if (last) { const again = draftFromWorkout(last, newId); return day.exercises ? skipAvoided(again, history, wishes) : goEasy(again, history, wishes); }
  if (day.exercises) return skipAvoided({ name: day.name, unit, exercises: day.exercises.map(name => ({ ...plannedExercise(name, history), id: newId() })) }, history, wishes);
  return { ...draftForMuscles(day.muscles, unit, history, newId, wishes), name: day.name };
}
/** A day someone built: whole muscles, exercises by name, or both. Exact names are kept only when some were chosen. */
export function dayFromChoices(whole: readonly MuscleGroup[], named: ReadonlyArray<{ readonly name: string; readonly muscle: MuscleGroup }>, avoid?: readonly string[]): PlanDay {
  const muscles = GROUPS.filter(group => whole.includes(group) || named.some(item => item.muscle === group));
  if (!named.length) return { muscles };
  let next = 0;
  const usual = whole.length ? draftForMuscles(whole, 'kg', [], () => String(next++), { avoid }).exercises.map(item => item.name) : [];
  return { muscles, exercises: [...new Set([...named.map(item => item.name), ...usual])] };
}

/** Pounds where people weigh in pounds, kilograms everywhere else. */
export function usualUnit(languages: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages ?? []): WeightUnit {
  const region = languages.map(tag => /-([A-Z]{2})\b/.exec(tag)?.[1]).find(Boolean);
  return region === undefined || ['US', 'LR', 'MM'].includes(region) ? 'lb' : 'kg';
}
