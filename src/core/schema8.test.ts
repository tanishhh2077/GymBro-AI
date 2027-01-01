import { expect, it } from 'vitest';
import { createWorkoutBackup, mergeWorkoutBackup, parseWorkoutBackup } from './workoutBackup';
import { emptyWorkoutData, validateWorkoutData } from './workouts';

const library = (avoid: unknown, version = 8) => ({ ...emptyWorkoutData(), version, training: { goal: 'muscle', avoid } });

it('stores the exercises not to suggest, and refuses them in an earlier schema', () => {
  expect(validateWorkoutData(library(['Skull crusher']))).toEqual(library(['Skull crusher']));
  expect(() => validateWorkoutData(library(['Skull crusher'], 7))).toThrow();
  // The same answers object checked under one version must not pass under another.
  const { training } = library(['Dip']);
  validateWorkoutData({ ...emptyWorkoutData(), training });
  expect(() => validateWorkoutData({ ...emptyWorkoutData(), version: 7, training })).toThrow();
});

it('opens a schema7 library unchanged apart from its version', () => {
  const legacy = { ...emptyWorkoutData(), version: 7, training: { goal: 'muscle' } };
  expect(validateWorkoutData(legacy)).toEqual({ ...legacy, version: 8 });
});

it.each([['an empty list', []], ['text', 'Dip'], ['a repeated name', ['Dip', 'Dip']], ['an untrimmed name', [' Dip']], ['a number', [5]],
  ['201 names', Array.from({ length: 201 }, (_, i) => `Exercise ${i}`)]])('rejects %s', (_label, avoid) => {
  expect(() => validateWorkoutData(library(avoid))).toThrow();
});

it('adds a backup’s marks to the ones on this device, once', () => {
  const backup = parseWorkoutBackup(createWorkoutBackup(validateWorkoutData(library(['Skull crusher', 'Dip'])), 1));
  const merge = mergeWorkoutBackup({ ...emptyWorkoutData(), training: { avoid: ['Dip', 'Lunge'] } }, backup);
  expect(merge.data.training).toEqual({ goal: 'muscle', avoid: ['Dip', 'Lunge', 'Skull crusher'] }); expect(merge.addedDetails).toBe(true);
  expect(mergeWorkoutBackup(merge.data, backup).addedDetails).toBe(false);
});
