import { expect, it } from 'vitest';
import { plannedTarget } from './plannedTarget';

it('names one planned set and one planned rep in the singular', () => {
  expect(plannedTarget({ targetSets: 1, targetReps: 1, targetWeight: 185 }, 'lb')).toBe('1 set · 1 rep per set · 185 lb');
  expect(plannedTarget({ targetSets: 3, targetReps: 8 }, 'kg')).toBe('3 sets · 8 reps per set');
});
