// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ANALYSIS_EXERCISES, analysisExercise } from './analysisExercises';

it('matches the Python catalog through the shared fixture', () => {
  const golden = JSON.parse(readFileSync(new URL('../../ml/fixtures/app/exercise-catalog.json', import.meta.url), 'utf8'));
  expect(ANALYSIS_EXERCISES).toEqual(golden);
  expect(ANALYSIS_EXERCISES).toHaveLength(31);
});
it('rejects unknown ids instead of silently assuming bench', () => {
  expect(() => analysisExercise('unknown')).toThrow(RangeError);
  expect(analysisExercise('back-squat').primaryJoint).toBe('knee');
});
