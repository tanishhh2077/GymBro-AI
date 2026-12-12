import type { EvaluationCase, EvaluationPair } from '../evaluation';
import { liftingWithoutPlannedRun, liftingWithPlannedRun } from './liftingEndurance';
import { mealTimingDateOnly, mealTimingExact, mealTimingShortSleep } from './mealTiming';
import { weekendWithCheckIn, weekendWithoutCheckIn } from './weekendRecovery';

const MEAL_IDS = ['meal-11-30-dinner', 'meal-12-01-breakfast', 'meal-12-01-dinner', 'meal-12-02-lunch',
  'meal-12-02-dinner', 'meal-12-03-breakfast', 'meal-12-03-dinner', 'meal-12-04-lunch'];
const none = { removedRecordIds: [], addedRecordIds: [], changedRecordIds: [], changedFields: [], removedGapIds: [], addedGapIds: [] };

export const COACH_EVALUATION_PAIRS: EvaluationPair[] = [{
  id: 'meal-times-become-dates',
  title: 'Exact meal times become date-only diary entries',
  baseline: mealTimingExact, changed: mealTimingDateOnly,
  change: { ...none, summary: 'Every meal keeps its date and energy but loses its time of day.',
    changedRecordIds: MEAL_IDS, changedFields: ['time'] },
}, {
  id: 'shorter-sleep-before-hard-runs',
  title: 'Shorter sleep comes before the harder runs',
  baseline: mealTimingExact, changed: mealTimingShortSleep,
  change: { ...none, summary: 'Sleep before the 2 and 4 December runs drops from 435 to 270 minutes.',
    changedRecordIds: ['sleep-12-02', 'sleep-12-04'], changedFields: ['time', 'measurements'] },
}, {
  id: 'morning-check-in-removed',
  title: 'The morning self-report is removed from the sleep-and-drinks example',
  baseline: weekendWithCheckIn, changed: weekendWithoutCheckIn,
  change: { ...none, summary: 'The check-in record is replaced by a gap saying it was not answered.',
    removedRecordIds: ['check-in-morning'], addedGapIds: ['gap-check-in'] },
}, {
  id: 'planned-run-removed',
  title: 'The planned run is removed from the lifting-and-endurance example',
  baseline: liftingWithPlannedRun, changed: liftingWithoutPlannedRun,
  change: { ...none, summary: 'The planned interval run, and with it the question\'s subject, is removed.',
    removedRecordIds: ['plan-12-06'] },
}];

/** Each distinct case once; the two meal-timing pairs share their baseline. */
export const COACH_EVALUATION_CASES: EvaluationCase[] = [
  ...new Set(COACH_EVALUATION_PAIRS.flatMap(pair => [pair.baseline, pair.changed])),
];
