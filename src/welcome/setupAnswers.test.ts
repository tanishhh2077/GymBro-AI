import { expect, it } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { fieldsFrom, readAbout, switchUnits } from './aboutFields';
import { topicsFor, withAreas } from './setupAnswers';

const empty = { name: '', height: '', feet: '', inches: '', weight: '', born: '' };

it('asks only for what this device does not have', () => {
  const data = emptyWorkoutData();
  expect(topicsFor(data)).toEqual(['goal', 'days', 'split', 'care', 'voice', 'about']);
  // Training answers sync and personal ones do not, so a second phone has only the first.
  expect(topicsFor({ ...data, training: { goal: 'muscle' } })).toEqual(['care', 'about']);
  expect(topicsFor({ ...data, about: { figure: 'woman' } })).toEqual(['goal', 'days', 'split', 'voice']);
  expect(topicsFor({ ...data, training: { avoid: ['Dip'] } })).toEqual(['goal', 'days', 'split', 'care', 'voice', 'about']);
  expect(topicsFor({ ...data, training: {}, about: {} })).toEqual([]);
});

it('changes the listed areas and keeps anything else that was saved', () => {
  expect(withAreas(['Knees', 'Left ankle'], ['Hips'])).toEqual(['Hips', 'Left ankle']);
  expect(withAreas(['Knees'], [])).toBeUndefined();
});

it('reads details in either system, and nothing from empty fields', () => {
  expect(readAbout(empty, 'kg', 2026)).toEqual({ details: {} });
  expect(readAbout({ ...empty, name: '  Asha  Rao ', height: '172,5', weight: '70', born: '1998' }, 'kg', 2026).details)
    .toEqual({ name: 'Asha Rao', height: 172.5, lengthUnit: 'cm', weight: 70, unit: 'kg', birthYear: 1998 });
  expect(readAbout({ ...empty, feet: '5', inches: '9', weight: '160' }, 'lb', 2026).details).toEqual({ height: 69, lengthUnit: 'in', weight: 160, unit: 'lb' });
});

it.each([[{ height: '17' }, 'kg', 'height'], [{ feet: '5', inches: '12' }, 'lb', 'feet'], [{ weight: '7o' }, 'kg', 'weight'], [{ born: '98' }, 'kg', 'born'], [{ born: '2027' }, 'kg', 'born']] as const)(
  'points at a value that cannot be right: %o', (wrong, unit, field) => {
    expect(readAbout({ ...empty, ...wrong }, unit, 2026).problem?.field).toBe(field);
  });

it('shows the same person in the other units', () => {
  const metric = fieldsFrom({ name: 'Asha', height: 175, lengthUnit: 'cm', weight: 72.5, unit: 'kg' }, 'kg');
  expect(metric).toMatchObject({ height: '175', weight: '72.5' });
  expect(switchUnits(metric, 'lb')).toMatchObject({ name: 'Asha', feet: '5', inches: '9', weight: '159.8' });
  expect(fieldsFrom({ height: 71.8, lengthUnit: 'in' }, 'lb')).toMatchObject({ feet: '6', inches: '0' });
});
