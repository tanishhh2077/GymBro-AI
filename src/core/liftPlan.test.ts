import { expect, it } from 'vitest';
import type { Workout, WorkoutExercise, WorkoutSet } from '@/types/workout';
import { emptyWorkoutData } from './workouts';
import { BUILT_IN_EXERCISES } from './exerciseCatalog';
import { afterSet, bestWeight, dayName, daysBetween, draftFromMuscles, draftFromWorkout, GROUPS, groupFor, isDone, lightsFor, nameInSentence, nextExercise, nextTime,
  suggestedSet, usualRest, warmupWeight, withoutExercise, workoutOffers } from './liftPlan';

let n = 0;
const id = () => `id${++n}`;
const DAY = 86_400_000, NOW = new Date(2026, 11, 28, 12).getTime();
const sets = (...values: [reps: number, weight: number, kind?: 'warmup'][]): WorkoutSet[] => values.map(([reps, weight, kind]) => ({ id: id(), reps, weight, ...(kind ? { kind } : {}) }));
const exercise = (name: string, extra: Partial<WorkoutExercise> = {}): WorkoutExercise => ({ id: id(), name, sets: [], ...extra });
const workout = (name: string, exercises: WorkoutExercise[], ago = 1): Workout => ({ id: id(), name, unit: 'kg', startedAt: NOW - ago * DAY - 3_600_000, finishedAt: NOW - ago * DAY, exercises });

it('builds a day a trainer would recognise: main lifts first, arms and core last', () => {
  const push = draftFromMuscles(['chest', 'shoulders', 'arms'], 'kg', [], id);
  expect(push.name).toBe('Push Day');
  expect(push.exercises.map(item => item.name)).toEqual(['Bench press', 'Overhead press', 'Incline dumbbell press', 'Lateral raise', 'Triceps pushdown', 'Overhead triceps extension']);
  const lower = draftFromMuscles(['legs', 'core'], 'kg', [], id);
  expect(lower.exercises.map(item => groupFor(item.name))).toEqual(['legs', 'legs', 'legs', 'core', 'core']);
  expect(lower.exercises.find(item => item.name === 'Plank')).toMatchObject({ timed: true, targetSeconds: 45 });
});

it('starts someone new on three sets of eight or more', () => {
  const squat = (history: Workout[]) => draftFromMuscles(['legs'], 'kg', history, id).exercises[0];
  expect(squat([])).toMatchObject({ name: 'Back squat', targetSets: 3, targetReps: 8 });
  expect(squat([workout('Any', [])])).toMatchObject({ targetSets: 4, targetReps: 5 });
});

it('only plans exercises from the catalog, whichever muscles are chosen', () => {
  const known = new Set(BUILT_IN_EXERCISES.map(item => item.name));
  for (let mask = 1; mask < 64; mask++) {
    const groups = GROUPS.filter((_, i) => mask & (1 << i)), draft = draftFromMuscles(groups, 'kg', [], id);
    expect(draft.name).toBe(dayName(groups));
    expect(draft.exercises.length).toBeGreaterThanOrEqual(3);
    expect(new Set(draft.exercises.map(item => item.name)).size).toBe(draft.exercises.length);
    for (const item of draft.exercises) expect(known.has(item.name), item.name).toBe(true);
  }
});

it('lights the muscles of catalog exercises and of plain names people type', () => {
  for (const item of BUILT_IN_EXERCISES) expect(lightsFor(item.name).length, item.name).toBeGreaterThan(0);
  expect(lightsFor('Squat')).toEqual([1, 2]);
  expect(groupFor('Barbell row')).toBe('back');
  expect(groupFor('DB shoulder press')).toBe('shoulders');
  expect(lightsFor('Sled push')).toEqual([]); expect(groupFor('Sled push')).toBeNull();
});

it.each([
  ['Chest supported row', 'back'], ['Incline bench rows', 'back'], ['Lateral pulldown', 'back'], ['BENT OVER ROWS', 'back'],
  ['Nordic curl', 'legs'], ['Nordic hamstring curls', 'legs'], ['Leg curls', 'legs'], ['Lateral lunge', 'legs'], ['Single-leg RDL', 'legs'],
  ['Hanging leg raises', 'core'], ['Leg lifts', 'core'], ['Weighted crunches', 'core'],
  ['Upright rows', 'shoulders'], ['Rear delt row', 'shoulders'], ['Lat raise', 'shoulders'], ['Lateral raises', 'shoulders'],
  ['Dips', 'arms'], ['Bench dips', 'arms'], ['Tricep pulldown', 'arms'], ['Wrist curl', 'arms'], ['Chest dips', 'chest'], ['Close grip bench', 'chest'],
])('counts a typed %s as %s', (name, group) => {
  expect(groupFor(name)).toBe(group);
});

it('finds the same group for a catalog exercise typed in lower case, in the plural or without hyphens', () => {
  for (const { name } of BUILT_IN_EXERCISES) {
    const typed = name.toLowerCase().replace(/-/g, ' ');
    expect([typed, groupFor(typed), groupFor(`${typed}s`)]).toEqual([typed, groupFor(name), groupFor(name)]);
  }
});

it('repeats a workout as a plan, never as logged sets', () => {
  const draft = draftFromWorkout(workout('Legs', [exercise('Squat', { sets: sets([5, 50, 'warmup'], [5, 100], [4, 100]) })]), id);
  expect(draft.exercises[0]).toMatchObject({ name: 'Squat', targetSets: 2, targetReps: 5 });
  expect(draft.exercises[0]).not.toHaveProperty('sets');
});

it('offers the last workout and the one that comes round next', () => {
  const history = [workout('Pull', [], 1), workout('Push', [], 3), workout('Legs', [], 5), workout('Pull', [], 8), workout('Old plan', [], 90)];
  const { last, next } = workoutOffers(history, NOW);
  expect([last?.name, next?.name]).toEqual(['Pull', 'Legs']);
  expect(workoutOffers([history[0]], NOW).next).toBeUndefined();
  expect(workoutOffers([], NOW)).toEqual({});
});

it('counts calendar days, not 24-hour blocks', () => {
  expect(daysBetween(new Date(2026, 11, 27, 23, 50).getTime(), new Date(2026, 11, 28, 0, 10).getTime())).toBe(1);
  expect(daysBetween(NOW, NOW - 5 * DAY)).toBe(0);
});

it('leads through the sets of an exercise, then back to the list', () => {
  const squat = exercise('Squat', { targetSets: 2, sets: sets([5, 100]) }), press = exercise('Leg press', { targetSets: 3 });
  expect(afterSet(workout('Legs', [squat, press]), squat.id, 'regular')).toEqual({ exerciseId: squat.id, rest: true });
  const full = { ...squat, sets: sets([5, 100], [5, 100]) };
  expect(afterSet(workout('Legs', [full, press]), full.id, 'regular')).toEqual({ rest: true });
  expect(afterSet(workout('Legs', [full]), full.id, 'regular')).toEqual({ rest: false });
  expect(nextExercise(workout('Legs', [full, press]))).toBe(press);
  // Without a planned number the person decides when it is enough.
  const open = exercise('Curl', { sets: sets([10, 20]) });
  expect(afterSet(workout('Arms', [open]), open.id, 'regular')).toEqual({ exerciseId: open.id, rest: true });
  expect(isDone(open)).toBe(true);
});

it('alternates a superset and rests only after the pair', () => {
  const a = exercise('Curl', { superset: 'g', targetSets: 2, sets: sets([10, 20]) }), b = exercise('Pushdown', { superset: 'g', targetSets: 2 });
  expect(afterSet(workout('Arms', [a, b]), a.id, 'regular')).toEqual({ exerciseId: b.id, rest: false });
  const both = { ...b, sets: sets([10, 30]) };
  expect(afterSet(workout('Arms', [a, both]), both.id, 'regular')).toEqual({ exerciseId: a.id, rest: true });
});

it('fills in the set from today, then last time, then the plan', () => {
  const item = exercise('Back squat', { targetReps: 5, targetWeight: 90 }), before = sets([5, 100], [5, 102.5]);
  expect(suggestedSet({ ...item, sets: sets([5, 105]) }, before, 'kg')).toEqual({ weight: 105, amount: 5 });
  expect(suggestedSet(item, before, 'kg').weight).toBe(100);
  expect(suggestedSet(item, [], 'kg').weight).toBe(90);
  expect(suggestedSet(exercise('Back squat'), [], 'kg')).toEqual({ weight: 20, amount: 10 });
  expect(suggestedSet(exercise('Pull-up', { bodyweight: true }), [], 'lb').weight).toBe(0);
  expect(warmupWeight(102.5, 'kg')).toBe(52.5);
  expect(usualRest(item)).toBe(120); expect(usualRest(exercise('Curl', { targetReps: 12 }))).toBe(60);
});

it('suggests more weight only when every planned rep was done at one weight', () => {
  const squat = (...done: [number, number][]) => workout('Legs', [exercise('Back squat', { targetSets: 2, targetReps: 5, sets: sets(...done) })]);
  expect(nextTime(squat([5, 100], [5, 100]))).toEqual({ exercise: 'Back squat', weight: 102.5, more: true });
  expect(nextTime(squat([5, 100], [4, 100]))).toMatchObject({ weight: 100, more: false });
  expect(nextTime(squat([5, 90], [5, 100]))).toMatchObject({ weight: 100, more: false });
  expect(nextTime(workout('Legs', [exercise('Back squat', { sets: sets([5, 100]) })]))).toBeNull();
  expect(nameInSentence('Back squat')).toBe('back squat'); expect(nameInSentence('Romanian deadlift')).toBe('Romanian deadlift'); expect(nameInSentence('Squat PR')).toBe('Squat PR');
});

it('finds the best weight per unit, leaving warm-ups out', () => {
  const squat = exercise('Squat', { sets: sets([1, 200, 'warmup'], [5, 100]) }), data = { ...emptyWorkoutData(), history: [workout('Legs', [squat])] };
  expect(bestWeight(data, squat, 'kg')).toBe(100); expect(bestWeight(data, squat, 'lb')).toBeUndefined();
});

it('ends a superset when its partner is removed', () => {
  const pair = [{ id: 'a', name: 'Curl', superset: 'g' }, { id: 'b', name: 'Pushdown', superset: 'g' }, { id: 'c', name: 'Row' }];
  expect(withoutExercise(pair, 'b')).toEqual([{ id: 'a', name: 'Curl' }, { id: 'c', name: 'Row' }]);
});

it('starts a raise far lighter than other lifts', () => {
  const raise = exercise('Lateral raise');
  expect(suggestedSet(raise, [], 'lb').weight).toBe(5); expect(suggestedSet(exercise('Reverse dumbbell fly'), [], 'kg').weight).toBe(2.5);
  expect(suggestedSet(raise, sets([12, 20]), 'lb').weight).toBe(20); expect(suggestedSet(exercise('Dumbbell bench press'), [], 'lb').weight).toBe(20);
});
