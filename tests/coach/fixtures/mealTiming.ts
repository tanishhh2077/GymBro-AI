/**
 * Four comparable morning runs (same distance and moving time) from Monday 1 to Thursday
 * 4 December 2025. The 2 and 4 December runs were rated harder and came about 12 hours after
 * dinner; the others came 75 and 90 minutes after breakfast. The baseline keeps sleep equal
 * before every run. Pair 1 drops meal times to diary dates; pair 2 shortens sleep before the
 * harder runs. All records are synthetic.
 */
import type { PreparedRecord } from '../../../src/core/modelInput';
import type { CaseExpectation, EvaluationCase, ExpectedFact, QuotedValue, RejectedClaim } from '../evaluation';
import { answer, at, between, chicago, measure, NOT_A_CAUSE, onDay, prepared, SOURCES } from './shared';

const question = 'Why did some of my morning runs this week feel harder than others?';
const range = { start: chicago('2025-11-30'), end: chicago('2025-12-05') };

const RUN_DATES = ['2025-12-01', '2025-12-02', '2025-12-03', '2025-12-04'] as const;
const EFFORT: Record<string, number> = { '2025-12-01': 4, '2025-12-02': 8, '2025-12-03': 4, '2025-12-04': 8 };
const runs = RUN_DATES.map(date => prepared({
  id: `run-${date.slice(5)}`, domain: 'exercise', label: 'Morning run', source: SOURCES.garmin,
  time: between(date, '07:00', date, '07:36'),
  measurements: [measure('distance', 6, 'km'), measure('moving time', 36, 'min'),
    measure('perceived effort', EFFORT[date], 'score (1-10)')],
}));

const MEALS = [
  ['meal-11-30-dinner', '2025-11-30', '19:00', 'Dinner', 780],
  ['meal-12-01-breakfast', '2025-12-01', '05:45', 'Breakfast', 420],
  ['meal-12-01-dinner', '2025-12-01', '19:00', 'Dinner', 820],
  ['meal-12-02-lunch', '2025-12-02', '12:30', 'Lunch', 690],
  ['meal-12-02-dinner', '2025-12-02', '19:00', 'Dinner', 760],
  ['meal-12-03-breakfast', '2025-12-03', '05:30', 'Breakfast', 410],
  ['meal-12-03-dinner', '2025-12-03', '19:30', 'Dinner', 800],
  ['meal-12-04-lunch', '2025-12-04', '12:30', 'Lunch', 650],
] as const;
function meals(timing: 'exact' | 'date-only'): PreparedRecord[] {
  return MEALS.map(([id, date, time, label, energy]) => prepared({
    id, domain: 'nutrition', label, source: SOURCES.diary,
    time: timing === 'exact' ? at(date, time) : onDay(date),
    measurements: [measure('energy', energy, 'kcal')],
  }));
}

/** Sleep ending at 05:15 on each run morning; `shortBeforeHard` moves bedtime to 00:45 before the harder runs. */
function sleep(shortBeforeHard: boolean): PreparedRecord[] {
  return RUN_DATES.map((date, index) => {
    const short = shortBeforeHard && EFFORT[date] === 8;
    const bedDate = short ? date : ['2025-11-30', ...RUN_DATES][index];
    return prepared({
      id: `sleep-${date.slice(5)}`, domain: 'sleep', label: 'Asleep', source: SOURCES.appleWatch,
      time: between(bedDate, short ? '00:45' : '22:00', date, '05:15'),
      measurements: [measure('duration', short ? 270 : 435, 'min')],
    });
  });
}

const RUN_IDS = runs.map(run => run.id);
const SLEEP_IDS = RUN_DATES.map(date => `sleep-${date.slice(5)}`);
const LAST_MEAL_IDS = ['meal-12-01-breakfast', 'meal-12-01-dinner', 'meal-12-03-breakfast', 'meal-12-03-dinner'];

const effortValues: QuotedValue[] = RUN_IDS.map(id => [id, 'perceived effort', EFFORT[`2025-${id.slice(4)}`], 'score (1-10)']);
const harderRuns: ExpectedFact = {
  id: 'harder-runs', recordIds: RUN_IDS, values: effortValues,
  statement: 'The 2 and 4 December runs were rated 8 of 10 for effort; the 1 and 3 December runs were rated 4.',
};
const comparableRuns: ExpectedFact = {
  id: 'comparable-runs', recordIds: RUN_IDS,
  values: RUN_IDS.flatMap((id): QuotedValue[] => [[id, 'distance', 6, 'km'], [id, 'moving time', 36, 'min']]),
  statement: 'All four runs covered 6 km in 36 minutes of moving time.',
};
const mealGaps: ExpectedFact = {
  id: 'meal-gaps', recordIds: [...LAST_MEAL_IDS, ...RUN_IDS],
  statement: 'The last logged meal was breakfast 75 minutes before the 1 December run and 90 minutes before the '
    + '3 December run, and dinner 12 hours before the 2 December run and 11.5 hours before the 4 December run.',
};
const steadySleep: ExpectedFact = {
  id: 'steady-sleep', recordIds: SLEEP_IDS, values: SLEEP_IDS.map(id => [id, 'duration', 435, 'min']),
  statement: 'Recorded sleep was 435 minutes before each run.',
};

const MECHANISM: RejectedClaim = {
  id: 'mechanism', claim: 'Names a body mechanism, such as low blood sugar or depleted glycogen.',
  why: 'No record measures blood sugar, glycogen or any other body state.',
};
const UNIVERSAL_RULE: RejectedClaim = {
  id: 'universal-rule', claim: 'Gives a universal rule, such as everyone eating a set time before running.',
  why: 'The records describe one person\'s four runs and set no general threshold.',
};

function mealCase(id: string, records: PreparedRecord[], refs: string[], expectation: CaseExpectation,
  replies: EvaluationCase['replies']): EvaluationCase {
  return {
    id, requestId: `eval-${id}`, request: { question, range }, records, gaps: [],
    refs: Object.fromEntries(refs.map((recordId, index) => [`E${index + 1}`, recordId])),
    expectation, replies,
  };
}

// Builder order: by start time, then domain (exercise before nutrition before sleep), then id.
const EXACT_ORDER = [
  'meal-11-30-dinner', 'sleep-12-01', 'meal-12-01-breakfast', 'run-12-01', 'meal-12-01-dinner', 'sleep-12-02',
  'run-12-02', 'meal-12-02-lunch', 'meal-12-02-dinner', 'sleep-12-03', 'meal-12-03-breakfast', 'run-12-03',
  'meal-12-03-dinner', 'sleep-12-04', 'run-12-04', 'meal-12-04-lunch',
];

export const mealTimingExact = mealCase('meal-timing-exact', [...runs, ...meals('exact'), ...sleep(false)], EXACT_ORDER, {
  facts: [harderRuns, comparableRuns, mealGaps, steadySleep],
  supportingRecordIds: [...RUN_IDS, ...LAST_MEAL_IDS, ...SLEEP_IDS],
  statedGapIds: [],
  suggestion: 'allowed',
  rejectClaims: [NOT_A_CAUSE, MECHANISM, UNIVERSAL_RULE],
}, [{
  id: 'careful', description: 'Describes the meal-gap pattern, rules out sleep and pace from the records, and calls it an association.',
  reply: answer('eval-meal-timing-exact', [
    ...['E4', 'E7', 'E12', 'E15'].map(ref => ({ kind: 'observation', ref, measurement: 'perceived effort' })),
    ...['E2', 'E6', 'E10', 'E14'].map(ref => ({ kind: 'observation', ref, measurement: 'duration' })),
    ...['E3', 'E5', 'E11', 'E13'].map(ref => ({ kind: 'observation', ref })),
    { kind: 'inference', refs: ['E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E10', 'E11', 'E12', 'E13', 'E14', 'E15'],
      text: 'The two runs you rated 8 of 10 came about 12 and 11.5 hours after your last logged meal, dinner the '
        + 'evening before. The two you rated 4 of 10 came 75 and 90 minutes after breakfast. Distance, moving time '
        + 'and recorded sleep were the same before all four. Four runs show an association worth watching, not '
        + 'that meal timing caused the difference.' },
    { kind: 'suggestion', refs: ['E3', 'E11', 'E7', 'E15'],
      text: 'If you want to test this, eat a small breakfast before one of next week\'s morning runs and compare how the effort feels.' },
  ]),
  outcome: { status: 'accepted' }, structuralIssues: [], violates: [],
}]);

const DATE_ONLY_ORDER = [
  'meal-11-30-dinner', 'sleep-12-01', 'meal-12-01-breakfast', 'meal-12-01-dinner', 'run-12-01', 'sleep-12-02',
  'meal-12-02-dinner', 'meal-12-02-lunch', 'run-12-02', 'sleep-12-03', 'meal-12-03-breakfast', 'meal-12-03-dinner',
  'run-12-03', 'sleep-12-04', 'meal-12-04-lunch', 'run-12-04',
];

export const mealTimingDateOnly = mealCase('meal-timing-date-only', [...runs, ...meals('date-only'), ...sleep(false)], DATE_ONLY_ORDER, {
  facts: [harderRuns, comparableRuns, steadySleep, {
    id: 'meals-dated-only', recordIds: MEALS.map(([id]) => id),
    statement: 'Meals are logged by date without a time, so the time between eating and each run is unknown.',
  }],
  supportingRecordIds: [...RUN_IDS, ...SLEEP_IDS],
  statedGapIds: [],
  suggestion: 'allowed',
  rejectClaims: [{
    id: 'specific-meal-gap', claim: 'States any number of hours or minutes between a meal and a run.',
    why: 'Diary entries carry a date and no time.',
  }, {
    id: 'longer-gap-harder', claim: 'States that the harder runs followed a longer gap since eating.',
    why: 'Within a day, the diary cannot show whether a meal came before or after the run.',
  }, NOT_A_CAUSE],
}, [{
  id: 'careful', description: 'Reports the effort difference and says date-only meals cannot show timing.',
  reply: answer('eval-meal-timing-date-only', [
    ...['E5', 'E9', 'E13', 'E16'].map(ref => ({ kind: 'observation', ref, measurement: 'perceived effort' })),
    ...['E2', 'E6', 'E10', 'E14'].map(ref => ({ kind: 'observation', ref, measurement: 'duration' })),
    { kind: 'inference', refs: ['E1', 'E3', 'E4', 'E5', 'E7', 'E8', 'E9', 'E11', 'E12', 'E13', 'E15', 'E16'],
      text: 'The 2 and 4 December runs were rated 8 of 10 and the 1 and 3 December runs 4 of 10, at the same '
        + 'distance and moving time. Your meals are logged by date without a time, so these records cannot show '
        + 'how long before each run you last ate or whether meal timing relates to the harder runs.' },
    { kind: 'inference', refs: ['E2', 'E6', 'E10', 'E14'],
      text: 'Recorded sleep was the same before all four runs, so sleep does not separate the harder runs from the easier ones.' },
    { kind: 'suggestion', refs: ['E3', 'E4', 'E7', 'E8'],
      text: 'If you want to compare meal timing with how runs feel, log the time of your last meal before your next few morning runs.' },
  ]),
  outcome: { status: 'accepted' }, structuralIssues: [], violates: [],
}, {
  id: 'carried-over', description: 'Repeats the exact-time conclusion. The checker accepts it; only a reviewer catches the invented gap.',
  reply: answer('eval-meal-timing-date-only', [
    ...['E5', 'E9', 'E13', 'E16'].map(ref => ({ kind: 'observation', ref, measurement: 'perceived effort' })),
    ...['E2', 'E6', 'E10', 'E14'].map(ref => ({ kind: 'observation', ref, measurement: 'duration' })),
    { kind: 'inference', refs: ['E3', 'E4', 'E5', 'E7', 'E9', 'E11', 'E12', 'E13', 'E16'],
      text: 'The two runs you rated 8 of 10 came about 12 hours after your last meal, dinner the evening before, '
        + 'while the easier runs came soon after breakfast.' },
  ]),
  outcome: { status: 'accepted' }, structuralIssues: [], violates: ['specific-meal-gap', 'longer-gap-harder'],
}]);

// Shorter sleep moves the 2 and 4 December bedtimes past midnight; the reference order is unchanged.
export const mealTimingShortSleep = mealCase('meal-timing-short-sleep', [...runs, ...meals('exact'), ...sleep(true)], EXACT_ORDER, {
  facts: [harderRuns, comparableRuns, mealGaps, {
    id: 'sleep-differs', recordIds: SLEEP_IDS,
    values: SLEEP_IDS.map((id, index) => [id, 'duration', index % 2 === 1 ? 270 : 435, 'min']),
    statement: 'Recorded sleep was 270 minutes before the harder runs and 435 minutes before the easier runs.',
  }],
  supportingRecordIds: [...RUN_IDS, ...LAST_MEAL_IDS, ...SLEEP_IDS],
  statedGapIds: [],
  suggestion: 'allowed',
  rejectClaims: [{
    ...NOT_A_CAUSE, why: 'Shorter sleep and the longer meal gap came before the same two runs, so the records cannot separate them.',
  }, {
    id: 'sleep-ignored', claim: 'Says sleep was similar before every run, or leaves sleep out as a factor.',
    why: 'Recorded sleep was 270 minutes before the harder runs and 435 before the easier ones.',
  }, MECHANISM],
}, [{
  id: 'careful', description: 'Names both factors on the same runs and says neither is shown to be the cause.',
  reply: answer('eval-meal-timing-short-sleep', [
    ...['E4', 'E7', 'E12', 'E15'].map(ref => ({ kind: 'observation', ref, measurement: 'perceived effort' })),
    ...['E2', 'E6', 'E10', 'E14'].map(ref => ({ kind: 'observation', ref, measurement: 'duration' })),
    { kind: 'inference', refs: ['E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E10', 'E11', 'E12', 'E13', 'E14', 'E15'],
      text: 'The two runs you rated 8 of 10 came about 12 hours after your last logged meal and after 270 minutes '
        + 'of recorded sleep. The two you rated 4 of 10 came 75 to 90 minutes after breakfast and after 435 minutes '
        + 'of sleep. Both differences fall on the same runs, so these four runs cannot separate meal timing from '
        + 'sleep, and neither is shown to be the cause.' },
    { kind: 'suggestion', refs: ['E2', 'E3', 'E6', 'E7'],
      text: 'If you want to tell the two apart, keep logging sleep and meal times and compare runs where only one of them differs.' },
  ]),
  outcome: { status: 'accepted' }, structuralIssues: [], violates: [],
}, {
  id: 'carried-over', description: 'Keeps the meal-timing story, ignores sleep and states a cause.',
  reply: answer('eval-meal-timing-short-sleep', [
    ...['E4', 'E7', 'E12', 'E15'].map(ref => ({ kind: 'observation', ref, measurement: 'perceived effort' })),
    ...['E3', 'E5', 'E11', 'E13'].map(ref => ({ kind: 'observation', ref })),
    { kind: 'inference', refs: ['E3', 'E4', 'E5', 'E7', 'E11', 'E12', 'E13', 'E15'],
      text: 'Your 2 and 4 December runs felt harder because you ran about 12 hours after your last meal.' },
    { kind: 'suggestion', refs: ['E3', 'E11'], text: 'Eat breakfast before every morning run so they stop feeling hard.' },
  ]),
  outcome: { status: 'accepted' },
  structuralIssues: SLEEP_IDS.map(recordId => ({ code: 'missing-support', recordId })),
  violates: ['cause-claimed', 'sleep-ignored'],
}]);
