import { beforeEach, expect, it } from 'vitest';
import { NO_MEMORY } from '@/core/mitraMemory';
import { mitraNext } from '@/core/mitraPlan';
import type { WorkoutDraft } from '@/core/liftPlan';
import { emptyWorkoutData } from '@/core/workouts';
import type { Workout, WorkoutData } from '@/types/workout';
import { rememberLeftOut, rememberUsualSets, withUsualSets } from './usualSets';

const now = new Date(2027, 0, 1, 12).getTime(), DAY = 86_400_000;
beforeEach(() => localStorage.clear());
const names = ['Back squat', 'Romanian deadlift', 'Leg press', 'Standing calf raise', 'Leg extension'];
const row = (name: string, superset?: string) => ({ id: `old-${name}`, name, targetSets: 4, targetReps: 5, ...(superset ? { superset } : {}), sets: [{ id: `s-${name}`, reps: 5, weight: 50 }] });
const library = (exercises = names.map(name => row(name))): WorkoutData => ({ ...emptyWorkoutData(), history: [{ id: 'w0', name: 'Leg Day', unit: 'kg', startedAt: now - 4 * DAY, finishedAt: now - 4 * DAY + 1, exercises }] });
let n = 0; const newId = () => `n${++n}`;
const draftOf = (data: WorkoutData, today?: { easier?: true; shorter?: true }) => mitraNext(withUsualSets(data, 'a'), { ...NO_MEMORY, ...(today ? { today: { on: '2027-01-01', why: 'you slept badly', ...today } } : {}) }, now).draft('kg', newId);
/** Does the workout as the app does: starts it, logs a set of each and finishes. */
function train(data: WorkoutData, draft: WorkoutDraft): WorkoutData {
  const done: Workout = { id: newId(), name: draft.name, unit: draft.unit, startedAt: now - DAY, finishedAt: now - DAY + 1, exercises: draft.exercises.map(item => ({ ...item, id: newId(), sets: [{ id: newId(), reps: 5, weight: 50 }] })) };
  rememberUsualSets('a', draft, done.exercises); rememberLeftOut('a', draft, done);
  return { ...data, history: [done, ...data.history] };
}
const plan = (draft: WorkoutDraft) => draft.exercises.map(item => [item.name, item.targetSets]);

it.each([[{ easier: true as const }], [{ shorter: true as const }], [{ easier: true as const, shorter: true as const }]])('goes back to the whole workout after a day that was %o', today => {
  const data = library(), usual = plan(draftOf(data)), eased = draftOf(data, today);
  expect(plan(eased)).not.toEqual(usual);
  let next = train(data, eased); expect(plan(draftOf(next))).toEqual(usual);
  next = train(next, draftOf(next, today)); expect(plan(draftOf(next))).toEqual(usual);
});
it('keeps what the person changed by hand on that day', () => {
  const data = library(), eased = draftOf(data, { easier: true, shorter: true });
  const own = { ...eased, exercises: [{ ...eased.exercises[0], targetSets: 6 }, ...eased.exercises.slice(1), { id: 'back', name: 'Leg extension', targetSets: 2, targetReps: 12 }] };
  expect(plan(draftOf(train(data, own)))).toEqual([['Back squat', 6], ['Romanian deadlift', 4], ['Leg press', 4], ['Leg extension', 2], ['Standing calf raise', 4]]);
});
it('never splits a superset, and leaves the log itself alone', () => {
  const data = library(names.map((name, i) => row(name, i === 2 || i === 3 ? 'p' : undefined))), short = draftOf(data, { shorter: true });
  expect(short.exercises.map(item => item.name)).toEqual(names.slice(0, 4)); expect(short.note).toBe('Shorter today: the first 4 exercises');
  const next = train(data, short); expect(next.history[0].exercises).toHaveLength(4); expect(withUsualSets(next, 'b')).toBe(next);
  localStorage.setItem('gymbro-ai:left-out:a', '{broken'); expect(withUsualSets(next, 'a')).toBe(next);
});
