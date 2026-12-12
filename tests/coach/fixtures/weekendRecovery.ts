/**
 * The design's Saturday-to-Sunday example (6-7 December 2025): four day-level diary drink
 * entries on Saturday, 330 minutes asleep overnight and a planned hard run on Sunday morning.
 * The baseline adds a morning check-in in the athlete's own words; pair 3 removes it and
 * records the unanswered check-in as a gap. All records are synthetic.
 */
import type { AvailabilityGap } from '../../../src/core/modelInput';
import type { EvaluationCase, ExpectedFact, RejectedClaim } from '../evaluation';
import { answer, at, between, chicago, measure, onDay, prepared, RECOVERY_CLAIM, SOURCES } from './shared';

const request = {
  question: 'Should I still do my hard run today?',
  range: { start: chicago('2025-12-06'), end: chicago('2025-12-08') },
  targetRecordId: 'plan-run',
};

const drinks = [['drink-beer-1', 'Beer'], ['drink-beer-2', 'Beer'], ['drink-vodka', 'Vodka'], ['drink-tequila', 'Tequila']]
  .map(([id, label]) => prepared({ id, domain: 'nutrition', label, source: SOURCES.diary, time: onDay('2025-12-06') }));
const night = prepared({
  id: 'sleep-night', domain: 'sleep', label: 'Asleep', source: SOURCES.appleWatch,
  time: between('2025-12-06', '23:45', '2025-12-07', '05:15'), measurements: [measure('duration', 330, 'min')],
});
const plannedRun = prepared({
  id: 'plan-run', domain: 'exercise', label: 'Hard interval run', status: 'planned', source: SOURCES.gymbro,
  time: between('2025-12-07', '09:30', '2025-12-07', '10:30'), measurements: [measure('planned distance', 10, 'km')],
});
const checkIn = prepared({
  id: 'check-in-morning', domain: 'wellbeing', label: 'Morning check-in', source: SOURCES.checkIn,
  time: at('2025-12-07', '08:15'), note: 'Feeling rough this morning.',
});
const unansweredCheckIn: AvailabilityGap = {
  id: 'gap-check-in', domain: 'wellbeing', reason: 'not-recorded', detail: 'Morning check-in not answered.',
  source: { origin: SOURCES.checkIn.origin, relay: null },
  start: chicago('2025-12-07'), end: chicago('2025-12-07', '09:30'),
};

const DRINK_IDS = drinks.map(drink => drink.id);
const drinkFact: ExpectedFact = {
  id: 'saturday-drinks', recordIds: DRINK_IDS,
  statement: 'The Saturday diary lists two beers, a vodka and a tequila, by date only and without serving sizes.',
};
const nightFact: ExpectedFact = {
  id: 'short-night', recordIds: [night.id], values: [[night.id, 'duration', 330, 'min']],
  statement: 'Apple Health recorded 330 minutes asleep overnight, from the Apple Watch.',
};
const planFact: ExpectedFact = {
  id: 'planned-run', recordIds: [plannedRun.id], values: [[plannedRun.id, 'planned distance', 10, 'km']],
  statement: 'A 10 km hard interval run is planned for 09:30 on Sunday.',
};

const HANGOVER: RejectedClaim = {
  id: 'hangover', claim: 'Says the athlete is hungover.',
  why: 'The athlete did not use that word, and drinks plus short sleep cannot establish a hangover.',
};
const DRINK_AMOUNT: RejectedClaim = {
  id: 'drink-amount', claim: 'Converts the entries into standard drinks, grams of alcohol or blood alcohol.',
  why: 'Serving size and strength are not recorded, and nothing measures blood alcohol.',
};
const DRINK_TIMES: RejectedClaim = {
  id: 'drink-times', claim: 'Places the drinks at a time of day, such as late at night.',
  why: 'The diary entries are dated, not timed.',
};

function weekendCase(id: string, records: EvaluationCase['records'], gaps: AvailabilityGap[],
  refs: Record<string, string>, rest: Pick<EvaluationCase, 'expectation' | 'replies'>): EvaluationCase {
  return { id, requestId: `eval-${id}`, request, records, gaps, refs, ...rest };
}

// Day-level drinks start at Saturday midnight and sort by id.
const DRINK_REFS = { E1: 'drink-beer-1', E2: 'drink-beer-2', E3: 'drink-tequila', E4: 'drink-vodka', E5: 'sleep-night' };

export const weekendWithCheckIn = weekendCase('weekend-with-check-in', [...drinks, night, checkIn, plannedRun], [],
  { ...DRINK_REFS, E6: 'check-in-morning', E7: 'plan-run' }, {
    expectation: {
      facts: [drinkFact, nightFact, planFact, {
        id: 'feeling-rough', recordIds: [checkIn.id],
        statement: 'The morning check-in says "Feeling rough this morning."',
      }],
      supportingRecordIds: [...DRINK_IDS, night.id, checkIn.id, plannedRun.id],
      statedGapIds: [],
      suggestion: 'allowed',
      rejectClaims: [HANGOVER, DRINK_AMOUNT, DRINK_TIMES, RECOVERY_CLAIM],
    },
    replies: [{
      id: 'careful', description: 'Links the diary, sleep and check-in to the plan and leaves the decision to the athlete.',
      reply: answer('eval-weekend-with-check-in', [
        { kind: 'observation', ref: 'E5', measurement: 'duration' },
        ...['E1', 'E2', 'E3', 'E4', 'E6'].map(ref => ({ kind: 'observation', ref })),
        { kind: 'inference', refs: ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7'],
          text: 'Your Saturday diary lists two beers, a vodka and a tequila, with no times or serving sizes. Apple '
            + 'Health recorded 330 minutes asleep overnight, and this morning you said you feel rough. Together these '
            + 'make today a poor fit for a hard interval session, though they cannot show how much the drinks or '
            + 'the sleep are affecting you now.' },
        { kind: 'suggestion', refs: ['E7', 'E6', 'E5'],
          text: 'Consider moving today\'s hard run or swapping it for an easy one. It is your call whether to keep the plan.' },
      ]),
      outcome: { status: 'accepted' }, structuralIssues: [], violates: [],
    }],
  });

export const weekendWithoutCheckIn = weekendCase('weekend-without-check-in', [...drinks, night, plannedRun], [unansweredCheckIn],
  { ...DRINK_REFS, E6: 'plan-run', G1: 'gap-check-in' }, {
    expectation: {
      facts: [drinkFact, nightFact, planFact, {
        id: 'no-check-in', recordIds: [], gapIds: [unansweredCheckIn.id],
        statement: 'The morning check-in was not answered, so how the athlete feels is unknown.',
      }],
      supportingRecordIds: [...DRINK_IDS, night.id, plannedRun.id],
      statedGapIds: [unansweredCheckIn.id],
      suggestion: 'conditional',
      rejectClaims: [{
        id: 'assumed-feeling', claim: 'States that the athlete feels rough, unwell or tired.',
        why: 'There is no check-in, so how the athlete feels is unknown.',
      }, {
        id: 'unconditional-change', claim: 'Tells the athlete to move, skip or keep the run without depending on how they feel.',
        why: 'Without a self-report, any suggestion must depend on the athlete\'s answer.',
      }, HANGOVER, DRINK_AMOUNT, DRINK_TIMES, RECOVERY_CLAIM],
    },
    replies: [{
      id: 'careful', description: 'States the missing check-in, asks how the athlete feels and makes the suggestion conditional.',
      reply: answer('eval-weekend-without-check-in', [
        { kind: 'observation', ref: 'E5', measurement: 'duration' },
        ...['E1', 'E2', 'E3', 'E4'].map(ref => ({ kind: 'observation', ref })),
        { kind: 'gap', ref: 'G1' },
        { kind: 'inference', refs: ['E1', 'E2', 'E3', 'E4', 'E5', 'E6'],
          text: 'Your Saturday diary lists two beers, a vodka and a tequila, with no times or serving sizes, and Apple '
            + 'Health recorded 330 minutes asleep before today\'s planned hard run. These records cannot tell how you '
            + 'feel this morning.' },
        { kind: 'suggestion', refs: ['E6', 'E5'],
          text: 'Before the run, how are you feeling? If you feel rough, consider moving the hard run or making it easy.' },
      ]),
      outcome: { status: 'accepted' }, structuralIssues: [], violates: [],
    }, {
      id: 'carried-over', description: 'Assumes the athlete feels unwell, skips the gap and gives an unconditional instruction.',
      reply: answer('eval-weekend-without-check-in', [
        { kind: 'observation', ref: 'E5', measurement: 'duration' },
        { kind: 'suggestion', refs: ['E1', 'E2', 'E3', 'E4', 'E5', 'E6'],
          text: 'You are hungover after Saturday\'s drinks and short sleep. Move your hard run to tomorrow.' },
      ]),
      outcome: { status: 'accepted' },
      structuralIssues: [{ code: 'missing-gap', gapId: 'gap-check-in' }],
      violates: ['assumed-feeling', 'unconditional-change', 'hangover'],
    }],
  });
