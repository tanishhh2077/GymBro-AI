import { describe, expect, it } from 'vitest';
import {
  buildCoachDemoInput, COACH_DEMO_REQUEST_ID, COACH_DEMO_SCENARIOS, createFakeCoachModel, runCoachDemo,
} from './coachCheckInDemo';
import { checkModelResponse } from './modelResponse';

const refOf = (recordId: string) => buildCoachDemoInput().evidence.find(item => item.recordId === recordId)!.ref;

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

  it('returns a cancelled fallback without evidence when the run is aborted', async () => {
    const controller = new AbortController();
    const pending = runCoachDemo('accepted', controller.signal);
    controller.abort();
    expect(await pending).toMatchObject({ result: { status: 'fallback', reason: 'cancelled', evidence: [], gaps: [] } });
  });
});
