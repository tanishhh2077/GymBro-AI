import { expect, it } from 'vitest';
import { plannedTarget, plannedTargetParts } from './plannedTarget';

it('names one planned set and one planned rep in the singular', () => {
  expect(plannedTarget({ targetSets: 1, targetReps: 1, targetWeight: 185 }, 'lb')).toBe('1 set · 1 rep per set · 185 lb');
  expect(plannedTarget({ targetSets: 3, targetReps: 8 }, 'kg')).toBe('3 sets · 8 reps per set');
});

it('gives the same planned values one by one for a screen that keeps each on one line', () => {
  expect(plannedTargetParts({ targetSets: 3, targetReps: 8, targetWeight: 10000 }, 'kg')).toEqual(['3 sets', '8 reps per set', '10000 kg']);
  expect(plannedTargetParts({ targetWeight: -20, bodyweight: true }, 'kg')).toEqual(['−20 kg assist']);
  expect(plannedTargetParts({}, 'lb')).toEqual([]);
});
