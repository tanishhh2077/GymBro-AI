import { expect, it } from 'vitest';
import type { TrainingPlan } from '@/types/training';
import type { Workout, WorkoutData } from '@/types/workout';
import { nextUp, unitFor } from './nextUp';
import { planDays } from './trainingPlan';
import { emptyWorkoutData } from './workouts';

const DAY = 86_400_000, now = new Date(2026, 11, 31, 18).getTime();
const done = (name: string, ago: number, exercise: string): Workout => ({ id: `${name}-${ago}`, name, unit: 'lb', startedAt: now - ago * DAY - 1000, finishedAt: now - ago * DAY,
  exercises: [{ id: 'e', name: exercise, sets: [{ id: 's', reps: 5, weight: 100 }] }] });
const data = (more: Partial<WorkoutData>): WorkoutData => ({ ...emptyWorkoutData(), ...more });
const plan: TrainingPlan = { name: 'Two days', days: [{ muscles: ['chest'] }, { muscles: ['legs'] }] };
let count = 0;
const newId = () => `id-${count++}`;

it('starts a new person with the whole body', () => {
  const next = nextUp(data({}), now);
  expect(next).toMatchObject({ why: 'first', name: 'Full Body' });
  expect(next.groups).toHaveLength(6); expect(next.last).toBeUndefined();
  expect(next.draft('kg', newId).exercises.length).toBeGreaterThan(0);
});

it('follows the plan when there is one', () => {
  const next = nextUp(data({ training: { plan }, history: [done(planDays(plan)[0].name, 1, 'Bench press')] }), now);
  expect(next).toMatchObject({ why: 'plan', name: 'Leg Day', groups: ['legs'] });
  expect(next.last).toBeUndefined();
});

it('takes the workout done longest ago, or the only one again', () => {
  const push = done('Push Day', 1, 'Bench press'), legs = done('Leg Day', 5, 'Back squat');
  expect(nextUp(data({ history: [push, legs] }), now)).toMatchObject({ why: 'turn', name: 'Leg Day', groups: ['legs'], last: legs });
  const again = nextUp(data({ history: [push] }), now);
  expect(again).toMatchObject({ why: 'again', name: 'Push Day', last: push });
  expect(again.draft('kg', newId)).toMatchObject({ name: 'Push Day', unit: 'lb' });
});

it('offers a workout again without exercises not to be suggested, but repeats the last one as it was', () => {
  const arms = done('Arm Day', 5, 'Skull crusher'), legs = done('Leg Day', 1, 'Back squat'), training = { avoid: ['skull crusher'] };
  expect(nextUp(data({ history: [legs, arms], training }), now).draft('kg', newId).exercises.map(item => item.name)).toEqual(['Triceps pushdown']);
  expect(nextUp(data({ history: [arms], training }), now).draft('kg', newId).exercises.map(item => item.name)).toEqual(['Skull crusher']);
});

it('uses the unit lifted in last, then the one from About you', () => {
  expect(unitFor(data({ about: { unit: 'kg' }, history: [done('Push Day', 1, 'Bench press')] }))).toBe('lb');
  expect(unitFor(data({ about: { unit: 'kg' } }))).toBe('kg');
  expect(unitFor(data({ about: { lengthUnit: 'cm' } }))).toBe('kg');
});
