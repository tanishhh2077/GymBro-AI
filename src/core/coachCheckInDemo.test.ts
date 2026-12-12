import { describe, expect, it } from 'vitest';
import {
  buildCoachDemoInput, buildCoachDemoInputFrom, COACH_DEMO_REQUEST_ID, COACH_DEMO_SCENARIOS, createCoachDemoRecords,
  createFakeCoachModel, runCoachDemo, unavailableMealTimingReason,
} from './coachCheckInDemo';
import type { ModelInput } from './modelInput';
import { checkModelResponse } from './modelResponse';

const refOf = (recordId: string) => buildCoachDemoInput().evidence.find(item => item.recordId === recordId)!.ref;
const recordOf = (input: ModelInput, recordId: string) => input.evidence.find(item => item.recordId === recordId)!;
const mealGapOf = (input: ModelInput, recordId: string) =>
  recordOf(input, recordId).measurements.find(measurement => measurement.name === 'time since last logged meal');
const hourMs = 60 * 60 * 1000;

/** The fake model's accepted answer to `input`; fails the test when the checker refuses it. */
async function acceptedFor(input: ModelInput) {
  const raw = await createFakeCoachModel('accepted')({ requestId: 'probe', input }, new AbortController().signal);
  const result = checkModelResponse(input, 'probe', raw);
  if (result.status !== 'accepted') throw new Error(`The fake model's answer was refused: ${JSON.stringify(result.problem)}`);
  return result;
}
/** The scripted inference that compares the runs' efforts with their meal intervals. */
const comparisonText = async (input: ModelInput) =>
  (await acceptedFor(input)).statements.flatMap(statement => statement.kind === 'inference' ? [statement.text.text] : [])[0];

describe('coach check-in demo input', () => {
  it('asks about the comparable runs with the planned run as the question subject', () => {
    const input = buildCoachDemoInput();
    const target = input.evidence.find(item => item.ref === input.question.targetRef)!;
    expect(target).toMatchObject({ recordId: 'run-plan', status: 'planned', domain: 'exercise' });
    expect(input.evidence.filter(item => item.domain === 'exercise' && item.status === 'recorded')).toHaveLength(4);
    expect(input.evidence.filter(item => item.domain === 'nutrition')).toHaveLength(4);
    expect(input.gaps.map(gap => [gap.domain, gap.reason])).toEqual(
      expect.arrayContaining([['nutrition', 'not-recorded'], ['wellbeing', 'not-connected']]));
    expect(input.selection.truncated).toBe(false);
  });

  it('labels every record as synthetic and keeps one origin explicitly unknown', () => {
    const input = buildCoachDemoInput();
    const names = input.evidence.flatMap(item => [item.source.origin, item.source.relay]).filter(Boolean);
    expect(names.every(name => /^(Sample |GymBro AI$)/.test(name!))).toBe(true);
    expect(input.evidence.some(item => item.source.origin === null && item.source.relay !== null)).toBe(true);
  });

  it('builds the same input every time', () => {
    expect(JSON.stringify(buildCoachDemoInput())).toBe(JSON.stringify(buildCoachDemoInput()));
  });
});

describe('coach check-in demo meal timing', () => {
  it('reports the time from each paired meal to the start of its run', () => {
    const input = buildCoachDemoInput();
    expect(['run-dec-02', 'run-dec-04', 'run-dec-07', 'run-dec-10'].map(id => mealGapOf(input, id)?.value))
      .toEqual([9.5, 13.5, 8.5, 14]);
    expect(mealGapOf(input, 'run-dec-02')?.unit).toBe('h');
  });

  it('follows a change in the logged meal time', () => {
    const records = createCoachDemoRecords();
    const dinner = records.meals.find(meal => meal.id === 'meal-dec-03')!;
    if (dinner.time.precision !== 'instant') throw new Error('The demo dinner should have an exact time.');
    dinner.time = { ...dinner.time, at: dinner.time.at - hourMs };

    const input = buildCoachDemoInputFrom(records);
    expect(mealGapOf(input, 'run-dec-04')).toEqual({ name: 'time since last logged meal', value: 14.5, unit: 'h' });
    expect(mealGapOf(input, 'run-dec-10')?.value).toBe(14);
  });

  it('follows a change in the recorded run start', () => {
    const records = createCoachDemoRecords();
    const run = records.runs.find(item => item.id === 'run-dec-07')!;
    if (run.time.precision !== 'interval') throw new Error('The demo run should have a recorded interval.');
    run.time = { ...run.time, start: run.time.start + hourMs / 2, end: run.time.end + hourMs / 2 };

    expect(mealGapOf(buildCoachDemoInputFrom(records), 'run-dec-07')?.value).toBe(9);
  });

  it('withholds the interval and says why when the paired meal has only a date', () => {
    const records = createCoachDemoRecords();
    const dinner = records.meals.find(meal => meal.id === 'meal-dec-03')!;
    dinner.time = { precision: 'day', date: '2026-12-03', timeZone: 'America/Chicago' };

    const input = buildCoachDemoInputFrom(records);
    expect(recordOf(input, 'meal-dec-03').time.precision).toBe('day');
    expect(mealGapOf(input, 'run-dec-04')).toBeUndefined();
    expect(recordOf(input, 'run-dec-04').note).toBe(
      'Time since last logged meal is unavailable: the paired meal has no exact time.');
    expect(mealGapOf(input, 'run-dec-02')?.value).toBe(9.5);
    expect(recordOf(input, 'run-dec-02').note).toBeNull();
  });

  it.each([
    ['meal', 'the paired meal\'s time could not be read.'],
    ['exercise', 'the run\'s start time could not be read.'],
  ] as const)('says an unreadable %s time could not be read rather than that it is inexact', (evidence, clause) => {
    // The demo's own records always pass buildModelInput, so only a hand-built request reaches this reason.
    expect(unavailableMealTimingReason({ status: 'unavailable', reason: 'time-unreadable', evidence })).toBe(clause);
  });
});

describe('coach check-in demo scenarios', () => {
  it('lists the accepted and bad-citation scenarios', () => {
    expect(COACH_DEMO_SCENARIOS.map(scenario => scenario.id)).toEqual(['accepted', 'unknown-reference']);
  });

  it('accepts the grounded answer with code-copied measurements and all gaps', async () => {
    const { input, result } = await runCoachDemo('accepted');
    expect(result.status).toBe('accepted');
    if (result.status !== 'accepted') return;
    expect(result.requestId).toBe(COACH_DEMO_REQUEST_ID);
    expect(result.statements).toContainEqual({ kind: 'observation', ref: refOf('run-dec-10'),
      measurement: { name: 'perceived effort', value: 8, unit: 'of 10' } });
    const suggestion = result.statements.find(statement => statement.kind === 'suggestion');
    expect(suggestion).toMatchObject({ provisional: true, text: { author: 'model', verified: false } });
    expect(suggestion?.kind === 'suggestion' && suggestion.refs).toContain(input.question.targetRef);
    expect(result.statements.filter(statement => statement.kind === 'gap')).toHaveLength(input.gaps.length);
    expect(result.sources.gaps).toEqual(input.gaps);
    expect(result.sources.evidence.map(item => item.recordId)).toEqual(expect.arrayContaining(
      ['run-dec-02', 'run-dec-04', 'run-dec-07', 'run-dec-10', 'meal-dec-01', 'meal-dec-09', 'run-plan']));
  });

  it('falls back with the evidence and gaps when the model cites a record that was never sent', async () => {
    const { input, result } = await runCoachDemo('unknown-reference');
    expect(result).toEqual({ status: 'fallback', reason: 'rejected',
      problem: { code: 'unknown-reference', statement: 6 }, evidence: input.evidence, gaps: input.gaps });
  });

  it('answers from the references in the request it receives', async () => {
    const input = buildCoachDemoInput();
    const raw = await createFakeCoachModel('accepted')({ requestId: 'other-request', input }, new AbortController().signal);
    expect(checkModelResponse(input, 'other-request', raw).status).toBe('accepted');
  });

  it('keeps the default scripted comparison text', async () => {
    const input = buildCoachDemoInput();
    expect(await comparisonText(input)).toBe('The two runs you rated hardest (7 and 8 out of 10) came 13.5 and 14 hours '
      + 'after your last logged meal. The two you rated 4 out of 10 came 8.5 and 9.5 hours after one. Distance was '
      + 'the same and pace was similar on all four.');
  });

  it('quotes the hours measured in the request it receives after a meal time moves', async () => {
    const records = createCoachDemoRecords();
    const dinner = records.meals.find(meal => meal.id === 'meal-dec-03')!;
    if (dinner.time.precision !== 'instant') throw new Error('The demo dinner should have an exact time.');
    dinner.time = { ...dinner.time, at: dinner.time.at - hourMs };
    const input = buildCoachDemoInputFrom(records);
    expect(mealGapOf(input, 'run-dec-04')?.value).toBe(14.5);

    const result = await acceptedFor(input);
    expect(result.statements).toContainEqual({ kind: 'observation', ref: recordOf(input, 'run-dec-04').ref,
      measurement: { name: 'time since last logged meal', value: 14.5, unit: 'h' } });
    expect(await comparisonText(input)).toBe('The two runs you rated hardest (7 and 8 out of 10) came 14.5 and 14 hours '
      + 'after your last logged meal. The two you rated 4 out of 10 came 8.5 and 9.5 hours after one. Distance was '
      + 'the same and pace was similar on all four.');
  });

  it('does not cite an unavailable interval and says it is unavailable when a paired meal has only a date', async () => {
    const records = createCoachDemoRecords();
    records.meals.find(meal => meal.id === 'meal-dec-03')!.time = { precision: 'day', date: '2026-12-03', timeZone: 'America/Chicago' };
    const input = buildCoachDemoInputFrom(records);
    const run04 = recordOf(input, 'run-dec-04');
    expect(mealGapOf(input, 'run-dec-04')).toBeUndefined();

    const result = await acceptedFor(input);
    const mealGapCitations = result.statements.flatMap(statement =>
      statement.kind === 'observation' && statement.measurement?.name === 'time since last logged meal' ? [statement.ref] : []);
    expect(mealGapCitations).toEqual([recordOf(input, 'run-dec-10').ref]);
    // The run is still cited for its effort, so the screen lists it with the note that says why.
    expect(result.sources.evidence).toContainEqual(run04);
    expect(await comparisonText(input)).toBe('The two runs you rated hardest (7 and 8 out of 10): the one rated 8 came '
      + '14 hours after your last logged meal, and the time since a logged meal is unavailable for the one rated 7. '
      + 'The two you rated 4 out of 10 came 8.5 and 9.5 hours after one. Distance was the same and pace was similar '
      + 'on all four.');
    const raw = await createFakeCoachModel('unknown-reference')({ requestId: 'probe', input }, new AbortController().signal);
    expect(checkModelResponse(input, 'probe', raw)).toMatchObject({ status: 'fallback', problem: { code: 'unknown-reference' } });
  });

  it('returns a cancelled fallback without evidence when the run is aborted', async () => {
    const controller = new AbortController();
    const pending = runCoachDemo('accepted', controller.signal);
    controller.abort();
    expect(await pending).toMatchObject({ result: { status: 'fallback', reason: 'cancelled', evidence: [], gaps: [] } });
  });
});
