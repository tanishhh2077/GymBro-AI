import { expect, it } from 'vitest';
import type { Workout } from '@/types/workout';
import { BUILT_IN_EXERCISES } from './exerciseCatalog';
import { groupFor, GROUPS } from './liftPlan';
import { CARE_AREAS, dayFromChoices, draftForMuscles, draftFromPlanDay, loadsArea, isAvoided, nextPlanDay, planDays, SPLITS, swapOut, usualUnit, withAvoided } from './trainingPlan';
import { greeting } from './greeting';

let ids = 0;
const newId = () => `n${ids++}`;
const done = (name: string, finishedAt: number, exercises: Workout['exercises'] = []): Workout => ({ id: `${name}${finishedAt}`, name, unit: 'kg', startedAt: finishedAt - 1, finishedAt, exercises });
const names = (draft: { exercises: readonly { name: string }[] }) => draft.exercises.map(item => item.name);

it('offers splits that fill the chosen number of days', () => {
  for (let days = 1; days <= 7; days++) {
    expect(SPLITS[days].length).toBeGreaterThan(0);
    for (const split of SPLITS[days]) expect(split.days, `${split.name} in ${days} days`).toHaveLength(days);
  }
});

it('lists each different day once and names days that would share a name', () => {
  expect(planDays(SPLITS[6][0]).map(day => day.name)).toEqual(['Push Day', 'Pull Day', 'Leg Day']);
  const [a, b] = planDays({ name: 'My own', days: [{ muscles: ['legs'], exercises: ['Back squat'] }, { muscles: ['legs'], exercises: ['Lunge'] }] });
  expect([a.name, b.name]).toEqual(['Leg Day A', 'Leg Day B']);
});

it('moves to the day never done, then to the one done longest ago', () => {
  const [push, pull, legs] = planDays(SPLITS[3][0]).map(day => day.name);
  expect(nextPlanDay(undefined, [])).toBeUndefined();
  expect(nextPlanDay(SPLITS[3][0], [])!.day.name).toBe(push);
  expect(nextPlanDay(SPLITS[3][0], [done(push, 10)])!.day.name).toBe(pull);
  expect(nextPlanDay(SPLITS[3][0], [done(push, 10), done(pull, 20), done(legs, 30)])).toMatchObject({ day: { name: push }, last: { finishedAt: 10 } });
});

it.each(CARE_AREAS)('builds every muscle’s workout without lifts that load the %s', area => {
  for (const group of GROUPS) {
    const draft = draftForMuscles([group], 'kg', [], newId, { areas: [area] });
    expect(draft.exercises.length, `${group} still has something to do`).toBeGreaterThan(0);
    expect(names(draft).filter(name => loadsArea(name, [area]))).toEqual([]);
    expect(new Set(names(draft)).size).toBe(draft.exercises.length);
  }
});

it('swaps like for like', () => {
  const push = names(draftForMuscles(['chest', 'shoulders', 'arms'], 'kg', [], newId, { areas: ['Elbows'] }));
  expect(push.filter(name => /curl/i.test(name)), 'no curls in place of triceps').toEqual([]);
  expect(names(draftForMuscles(['back'], 'kg', [], newId, { areas: ['Lower back'] }))[0]).toBe('Chest-supported row');
});

it('never builds a workout with an exercise not to be suggested, and keeps to the same muscle', () => {
  for (const { name } of BUILT_IN_EXERCISES) for (const group of GROUPS) {
    const usual = draftForMuscles([group], 'kg', [], newId), draft = draftForMuscles([group], 'kg', [], newId, { avoid: [name] });
    expect(names(draft)).not.toContain(name);
    expect(draft.exercises, `${group} without ${name}`).toHaveLength(usual.exercises.length);
    expect(names(draft).map(groupFor)).toEqual(names(usual).map(groupFor));
    expect(draft.note).toBeUndefined();
  }
});

it('replaces triceps lifts with other triceps lifts, until none is left', () => {
  const triceps = ['Skull crusher', 'Overhead triceps extension'];
  const push = names(draftForMuscles(['chest', 'shoulders', 'arms'], 'kg', [], newId, { avoid: triceps }));
  expect(push).toContain('Triceps pushdown'); expect(push.filter(name => triceps.includes(name) || /curl/i.test(name))).toEqual([]);
  const list = { name: 'Arms', unit: 'kg' as const, exercises: [{ id: 'a', name: 'Skullcrushers', targetSets: 4, targetReps: 10 }, { id: 'b', name: 'Barbell curl' }] };
  expect(swapOut(list, 'a', [], { avoid: ['Skullcrushers'] }).exercises).toMatchObject([{ id: 'a', name: 'Triceps pushdown', targetSets: 4, targetReps: 10 }, { id: 'b' }]);
  expect(names(swapOut(list, 'a', [], { avoid: ['Skullcrushers', ...triceps, 'Triceps pushdown', 'Dip'] }))).toEqual(['Barbell curl']);
});

it('does not swap one sore area for another exercise that loads it', () => {
  const list = { name: 'Legs', unit: 'kg' as const, exercises: [{ id: 'a', name: 'Romanian deadlift' }] };
  const [swap] = swapOut(list, 'a', [], { avoid: ['Romanian deadlift'], areas: ['Knees'] }).exercises;
  expect(loadsArea(swap.name, ['Knees'])).toBe(false);
});

it('leaves marked exercises out of whole muscles in a plan, and out of a plan made before the mark', () => {
  const avoid = ['Skull crusher', 'Triceps pushdown'];
  const built = dayFromChoices(['arms'], [{ name: 'Skull crusher', muscle: 'arms' }], avoid);
  expect(built.exercises).toContain('Skull crusher'); expect(built.exercises).not.toContain('Triceps pushdown');
  const day = planDays({ name: 'x', days: [built] })[0];
  expect(names(draftFromPlanDay(day, 'kg', [], newId))).toContain('Skull crusher');
  expect(names(draftFromPlanDay(day, 'kg', [], newId, { avoid }))).not.toContain('Skull crusher');
  const last = done(day.name, 5, [{ id: 'a', name: 'Skull crusher', sets: [{ id: 's', reps: 8, weight: 30 }] }]);
  expect(names(draftFromPlanDay(day, 'kg', [last], newId, { avoid }))).toEqual(['Overhead triceps extension']);
});

it.each([['Pull ups', 'Pull-up'], ['Bench Press (Barbell)', 'Bench press'], ['Triceps Pushdown (Cable)', 'Triceps pushdown'], ['Squat', 'Back squat'],
  ['Squat (Barbell)', 'Back squat'], ['Bench Press (Dumbbell)', 'Dumbbell bench press'], ['Overhead Triceps Extension (Dumbbell)', 'Overhead triceps extension'], ['RDL', 'Romanian deadlift']])('knows that %s is %s', (typed, name) => {
  expect(isAvoided(name, [typed])).toBe(true); expect(isAvoided(typed, [name])).toBe(true);
  expect(names(swapOut({ name: 'x', unit: 'kg', exercises: [{ id: 'a', name: typed }] }, 'a', [], { avoid: [typed] }))).not.toContain(name);
});

it('does not take a similar exercise for the marked one', () => {
  for (const [marked, other] of [['Bench Press (Dumbbell)', 'Bench press'], ['Triceps Pushdown (Band)', 'Triceps pushdown'], ['Nordic curl', 'Lying leg curl'], ['Triceps', 'Dip'], ['Front squat', 'Back squat'], ['Sled push', 'Push-up']]) expect(isAvoided(other, [marked]), `${marked}, ${other}`).toBe(false);
  for (const a of BUILT_IN_EXERCISES) for (const b of BUILT_IN_EXERCISES) expect(isAvoided(a.name, [b.name])).toBe(a === b);
});

it('marks an exercise once, whatever its case, and takes the mark off', () => {
  const one = withAvoided({ goal: 'muscle' }, 'Skull crusher', true);
  expect(withAvoided(one, 'skull crusher', true).avoid).toEqual(['skull crusher']);
  expect(isAvoided('SKULL CRUSHER', one.avoid)).toBe(true); expect(isAvoided('Skull', one.avoid)).toBe(false);
  expect(withAvoided(one, 'skull Crusher', false)).toEqual({ goal: 'muscle', avoid: undefined });
});

it('says so only when something was swapped', () => {
  expect(draftForMuscles(['legs'], 'kg', [], newId, { areas: ['Knees'] }).note).toBe('Goes easy on your knees');
  expect(draftForMuscles(['chest'], 'kg', [], newId, { areas: ['Knees'] }).note).toBeUndefined();
});

it('asks for more reps unless the goal is strength', () => {
  const least = (goal: 'strength' | 'fitness') => Math.min(...draftForMuscles(['legs'], 'kg', [done('Any', 1)], newId, { goal }).exercises.flatMap(item => item.targetReps ?? []));
  expect(least('strength')).toBeLessThan(8);
  expect(least('fitness')).toBeGreaterThanOrEqual(10);
});

it('repeats a plan day as last done, still going easy on an area named since', () => {
  const day = planDays({ name: 'x', days: [{ muscles: ['legs'] }] })[0];
  const last = done(day.name, 5, [{ id: 'a', name: 'Back squat', targetSets: 4, targetReps: 5, sets: [{ id: 's', reps: 5, weight: 80 }] }, { id: 'b', name: 'Standing calf raise', targetSets: 3, targetReps: 12, sets: [{ id: 't', reps: 12, weight: 40 }] }]);
  expect(names(draftFromPlanDay(day, 'kg', [last], newId))).toEqual(['Back squat', 'Standing calf raise']);
  const easy = draftFromPlanDay(day, 'kg', [last], newId, { areas: ['Knees'] });
  expect(names(easy)).not.toContain('Back squat');
  expect(names(easy)).toContain('Standing calf raise');
});

it('keeps exercises a person chose by name, whatever they load', () => {
  const day = planDays({ name: 'x', days: [dayFromChoices([], [{ name: 'Back squat', muscle: 'legs' }, { name: 'Sled push', muscle: 'legs' }])] })[0];
  expect(names(draftFromPlanDay(day, 'kg', [], newId, { areas: ['Knees'] }))).toEqual(['Back squat', 'Sled push']);
});

it('keeps whole muscles open, and spells them out beside chosen exercises', () => {
  expect(dayFromChoices(['chest', 'legs'], [])).toEqual({ muscles: ['legs', 'chest'].sort((a, b) => GROUPS.indexOf(a as 'legs') - GROUPS.indexOf(b as 'legs')) });
  const both = dayFromChoices(['chest'], [{ name: 'Barbell curl', muscle: 'arms' }]);
  expect(both.muscles).toEqual(expect.arrayContaining(['chest', 'arms']));
  expect(both.exercises![0]).toBe('Barbell curl');
  expect(both.exercises!.length).toBeGreaterThan(1);
});

it('starts in pounds only where people weigh in pounds', () => {
  expect(usualUnit(['en-US'])).toBe('lb'); expect(usualUnit(['en-IN', 'en-US'])).toBe('kg'); expect(usualUnit(['en'])).toBe('lb');
});

it('greets by first name, by the moment, and never the same way twice in a row', () => {
  const at = (hour: number) => new Date(2026, 11, 31, hour).getTime();
  expect(greeting({ name: ' Asha Rao ', now: at(9), first: true })).toBe('Welcome, Asha');
  expect(greeting({ now: at(9), first: true })).toBe('Welcome');
  expect(greeting({ name: '$&', now: at(9), first: true })).toBe('Welcome, $&');
  expect(greeting({ now: at(18), lastFinishedAt: at(12), random: () => 0 })).toBe('Good work today');
  expect(greeting({ now: at(18), lastFinishedAt: at(12) - 9 * 86_400_000, random: () => 0 })).toBe('Welcome back');
  for (let i = 0; i < 10; i++) expect(greeting({ name: 'Asha', now: at(9), before: 'Good morning, Asha', random: () => i / 10 })).not.toBe('Good morning, Asha');
});

it('never answers a sore shoulder with another lift that raises the arm', () => {
  for (const muscles of [['chest', 'back', 'shoulders', 'arms', 'legs', 'core'], ['chest', 'shoulders', 'arms'], ['shoulders']] as const) {
    const names = draftForMuscles(muscles, 'lb', [], () => 'id', { areas: ['Shoulders'] }).exercises.map(item => item.name);
    expect(names).not.toEqual(expect.arrayContaining([expect.stringMatching(/lateral raise|front raise|overhead|shoulder press/i)]));
    expect(names.length).toBeGreaterThan(0);
  }
});
