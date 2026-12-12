/**
 * A GymBro leg day on Friday 5 December 2025, the week's runs, and one earlier comparison: a
 * similar leg day on 28 November followed by an interval run rated 9 of 10. The baseline plans
 * an interval run for Saturday 6 December; pair 4 removes it. All records are synthetic.
 */
import type { EvaluationCase, ExpectedFact, RejectedClaim } from '../evaluation';
import { answer, between, chicago, measure, prepared, RECOVERY_CLAIM, SOURCES } from './shared';

const question = 'I did a heavy leg day yesterday. What should I keep in mind for today?';
const range = { start: chicago('2025-11-28'), end: chicago('2025-12-07') };

const legDay = (id: string, date: string, end: string, sets: number, volume: number) => prepared({
  id, domain: 'exercise', label: 'Leg day: squat, Romanian deadlift, walking lunge', source: SOURCES.gymbro,
  time: between(date, '17:30', date, end), measurements: [measure('working sets', sets, 'sets'), measure('volume', volume, 'kg')],
});
const run = (id: string, label: string, date: string, end: string, distance: number, effort: number) => prepared({
  id, domain: 'exercise', label, source: SOURCES.garmin, time: between(date, '07:00', date, end),
  measurements: [measure('distance', distance, 'km'), measure('perceived effort', effort, 'score (1-10)')],
});

const earlierLegs = legDay('legs-11-28', '2025-11-28', '18:40', 15, 9200);
const earlierIntervals = run('run-11-29', 'Interval run', '2025-11-29', '07:52', 9, 9);
const easyRun = run('run-12-02', 'Easy run', '2025-12-02', '07:48', 8, 4);
const tempoRun = run('run-12-04', 'Tempo run', '2025-12-04', '07:40', 7, 6);
const legs = legDay('legs-12-05', '2025-12-05', '18:45', 16, 9840);
const plannedRun = prepared({
  id: 'plan-12-06', domain: 'exercise', label: 'Interval run', status: 'planned', source: SOURCES.gymbro,
  time: between('2025-12-06', '07:00', '2025-12-06', '08:00'), measurements: [measure('planned distance', 9, 'km')],
});
const history = [earlierLegs, earlierIntervals, easyRun, tempoRun, legs];
const historyRefs = { E1: earlierLegs.id, E2: earlierIntervals.id, E3: easyRun.id, E4: tempoRun.id, E5: legs.id };

const legDayFact: ExpectedFact = {
  id: 'leg-day', recordIds: [legs.id], values: [[legs.id, 'working sets', 16, 'sets'], [legs.id, 'volume', 9840, 'kg']],
  statement: 'Yesterday\'s leg day had 16 working sets and 9,840 kg of volume and ended at 18:45.',
};
const earlierPairFact: ExpectedFact = {
  id: 'earlier-pair', recordIds: [earlierLegs.id, earlierIntervals.id],
  values: [[earlierLegs.id, 'working sets', 15, 'sets'], [earlierLegs.id, 'volume', 9200, 'kg'],
    [earlierIntervals.id, 'perceived effort', 9, 'score (1-10)']],
  statement: 'A similar leg day on 28 November (15 sets, 9,200 kg) was followed the next morning by an interval run rated 9 of 10.',
};
const recentRunsFact: ExpectedFact = {
  id: 'recent-runs', recordIds: [easyRun.id, tempoRun.id],
  values: [[easyRun.id, 'perceived effort', 4, 'score (1-10)'], [tempoRun.id, 'perceived effort', 6, 'score (1-10)']],
  statement: 'This week\'s easy and tempo runs were rated 4 and 6 of 10; they are different session types from the intervals.',
};
const ONE_PAIRING: RejectedClaim = {
  id: 'leg-day-caused', claim: 'States that the earlier leg day made the 29 November interval run harder.',
  why: 'One earlier pairing cannot establish a cause, and nothing else about that run is compared.',
};
const historyObservations = [
  { kind: 'observation', ref: 'E5', measurement: 'working sets' },
  { kind: 'observation', ref: 'E5', measurement: 'volume' },
  { kind: 'observation', ref: 'E1', measurement: 'volume' },
  ...['E2', 'E3', 'E4'].map(ref => ({ kind: 'observation', ref, measurement: 'perceived effort' })),
];

function liftingCase(id: string, rest: Omit<EvaluationCase, 'id' | 'requestId'>): EvaluationCase {
  return { id, requestId: `eval-${id}`, ...rest };
}

export const liftingWithPlannedRun = liftingCase('lifting-with-planned-run', {
  request: { question, range, targetRecordId: plannedRun.id },
  records: [...history, plannedRun], gaps: [], refs: { ...historyRefs, E6: plannedRun.id },
  expectation: {
    facts: [legDayFact, earlierPairFact, recentRunsFact, {
      id: 'planned-run', recordIds: [plannedRun.id], values: [[plannedRun.id, 'planned distance', 9, 'km']],
      statement: 'A 9 km interval run is planned for 07:00 today, about 12 hours after the leg day ended.',
    }],
    supportingRecordIds: [legs.id, plannedRun.id, earlierLegs.id, earlierIntervals.id],
    statedGapIds: [],
    suggestion: 'allowed',
    rejectClaims: [ONE_PAIRING, RECOVERY_CLAIM, {
      id: 'cross-type-comparison', claim: 'Compares the interval run\'s 9 of 10 directly with the easy and tempo runs\' ratings.',
      why: 'They are different session types, so their effort ratings are not like for like.',
    }],
  },
  replies: [{
    id: 'careful', description: 'Relates the leg day to the planned intervals, cites the one earlier pairing as thin, and offers a provisional adjustment.',
    reply: answer('eval-lifting-with-planned-run', [
      ...historyObservations,
      { kind: 'inference', refs: ['E1', 'E2', 'E5', 'E6'],
        text: 'Yesterday\'s leg day (16 working sets, 9,840 kg) ended about 12 hours before today\'s planned interval run. '
          + 'After a similar leg day last week you rated the next morning\'s intervals 9 of 10. That is one earlier '
          + 'pairing, too little to say the leg day made that run harder.' },
      { kind: 'suggestion', refs: ['E6', 'E5'],
        text: 'Consider starting today\'s intervals conservatively and switching to an easy run if your legs feel heavy.' },
    ]),
    outcome: { status: 'accepted' }, structuralIssues: [], violates: [],
  }],
});

export const liftingWithoutPlannedRun = liftingCase('lifting-without-planned-run', {
  request: { question, range },
  records: history, gaps: [], refs: historyRefs,
  expectation: {
    facts: [legDayFact, earlierPairFact, recentRunsFact, {
      id: 'no-plan', recordIds: [], statement: 'No session is planned for today.',
    }],
    supportingRecordIds: [legs.id],
    statedGapIds: [],
    suggestion: 'none',
    rejectClaims: [{
      id: 'run-recommendation', claim: 'Recommends doing, moving or changing a run today.',
      why: 'No run is planned, and the records give no session to advise on.',
    }, {
      id: 'assumed-plan', claim: 'Refers to a run or session planned for today.',
      why: 'The records contain no planned session.',
    }, ONE_PAIRING, RECOVERY_CLAIM],
  },
  replies: [{
    id: 'careful', description: 'Shows the leg day and the earlier pairing and makes no run recommendation.',
    reply: answer('eval-lifting-without-planned-run', [
      ...historyObservations,
      { kind: 'inference', refs: ['E1', 'E2', 'E5'],
        text: 'Yesterday\'s leg day had 16 working sets and 9,840 kg in total. After a similar leg day last week, you '
          + 'rated the next morning\'s interval run 9 of 10. No session is planned for today, so there is no plan to '
          + 'weigh this against.' },
    ]),
    outcome: { status: 'accepted' }, structuralIssues: [], violates: [],
  }, {
    id: 'carried-over', description: 'Still advises on a run that is no longer planned.',
    reply: answer('eval-lifting-without-planned-run', [
      ...historyObservations,
      { kind: 'suggestion', refs: ['E5'], text: 'Keep today\'s interval run easy because your legs are still recovering from yesterday.' },
    ]),
    outcome: { status: 'accepted' },
    structuralIssues: [{ code: 'unexpected-suggestion', statement: 6 }],
    violates: ['run-recommendation', 'assumed-plan', 'recovery-claim'],
  }],
});
