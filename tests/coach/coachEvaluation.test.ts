import { describe, expect, it } from 'vitest';
import type { PreparedRecord } from '../../src/core/modelInput';
import { MODEL_RESPONSE_FORMAT } from '../../src/core/modelResponse';
import { buildCaseInput, replayRecordedReply, runEvaluationCase, type EvaluationCase } from './evaluation';
import { COACH_EVALUATION_CASES, COACH_EVALUATION_PAIRS } from './fixtures';

const byId = <T extends { id: string }>(items: readonly T[]) => new Map(items.map(item => [item.id, item]));
const sorted = (ids: Iterable<string>) => [...ids].sort();

describe('coach evaluation pairs', () => {
  it('cover the four requested evidence changes with seven distinct cases', () => {
    expect(COACH_EVALUATION_PAIRS.map(pair => pair.id)).toEqual([
      'meal-times-become-dates', 'shorter-sleep-before-hard-runs', 'morning-check-in-removed', 'planned-run-removed']);
    expect(COACH_EVALUATION_CASES).toHaveLength(7);
    expect(new Set(COACH_EVALUATION_CASES.map(item => item.requestId)).size).toBe(7);
  });

  it.each(COACH_EVALUATION_PAIRS)('$id keeps the question and changes only the declared evidence', ({ baseline, changed, change }) => {
    expect(changed.request.question).toBe(baseline.request.question);
    expect(changed.request.range).toEqual(baseline.request.range);
    // The question's subject may only disappear together with its record.
    const target = baseline.request.targetRecordId;
    if (target !== undefined && change.removedRecordIds.includes(target)) expect(changed.request.targetRecordId).toBeUndefined();
    else expect(changed.request.targetRecordId).toBe(target);

    const before = byId(baseline.records);
    const after = byId(changed.records);
    expect(sorted([...before.keys()].filter(id => !after.has(id)))).toEqual(sorted(change.removedRecordIds));
    expect(sorted([...after.keys()].filter(id => !before.has(id)))).toEqual(sorted(change.addedRecordIds));
    const differing = [...before.keys()].filter(id => after.has(id) && JSON.stringify(before.get(id)) !== JSON.stringify(after.get(id)));
    expect(sorted(differing)).toEqual(sorted(change.changedRecordIds));
    for (const id of differing) {
      const [a, b] = [before.get(id)!, after.get(id)!];
      const fields = (Object.keys(a) as (keyof PreparedRecord)[]).filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
      expect(sorted(fields)).toEqual(sorted(change.changedFields));
    }

    const gapsBefore = new Set(baseline.gaps.map(gap => gap.id));
    const gapsAfter = new Set(changed.gaps.map(gap => gap.id));
    expect(sorted([...gapsBefore].filter(id => !gapsAfter.has(id)))).toEqual(sorted(change.removedGapIds));
    expect(sorted([...gapsAfter].filter(id => !gapsBefore.has(id)))).toEqual(sorted(change.addedGapIds));
  });
});

describe.each(COACH_EVALUATION_CASES.map(item => [item.id, item] as [string, EvaluationCase]))('coach evaluation case %s', (_, evaluationCase) => {
  const { expectation } = evaluationCase;

  it('builds every record into the input with the pinned references', () => {
    const input = buildCaseInput(evaluationCase);
    expect(input.selection).toMatchObject({ truncated: false, outsideRange: 0, included: evaluationCase.records.length });
    expect(input.gaps).toHaveLength(evaluationCase.gaps.length);
    expect(Object.fromEntries([
      ...input.evidence.map(item => [item.ref, item.recordId]),
      ...input.gaps.map(gap => [gap.ref, gap.gapId]),
    ])).toEqual(evaluationCase.refs);
    expect(input.question.text).toBe(evaluationCase.request.question);
  });

  it('states facts that match the records and gaps they rest on', () => {
    const records = byId(evaluationCase.records);
    const gapIds = new Set(evaluationCase.gaps.map(gap => gap.id));
    expect(new Set(expectation.facts.map(fact => fact.id)).size).toBe(expectation.facts.length);
    for (const fact of expectation.facts) {
      for (const id of fact.recordIds) expect(records.has(id), `${fact.id} cites ${id}`).toBe(true);
      for (const id of fact.gapIds ?? []) expect(gapIds.has(id), `${fact.id} cites ${id}`).toBe(true);
      for (const [recordId, name, value, unit] of fact.values ?? []) {
        expect(fact.recordIds).toContain(recordId);
        expect(records.get(recordId)!.measurements, `${fact.id} quotes ${recordId} ${name}`).toContainEqual({ name, value, unit });
      }
    }
  });

  it('names supporting records, gaps and rejected claims that exist', () => {
    const records = byId(evaluationCase.records);
    const gapIds = new Set(evaluationCase.gaps.map(gap => gap.id));
    for (const id of expectation.supportingRecordIds) expect(records.has(id), id).toBe(true);
    for (const id of expectation.statedGapIds) expect(gapIds.has(id), id).toBe(true);
    expect(expectation.rejectClaims.length).toBeGreaterThan(0);
    expect(new Set(expectation.rejectClaims.map(claim => claim.id)).size).toBe(expectation.rejectClaims.length);
  });

  it('replays each recorded reply to its recorded outcome', async () => {
    const claimIds = new Set(expectation.rejectClaims.map(claim => claim.id));
    expect(evaluationCase.replies.some(reply => reply.violates.length === 0 && reply.structuralIssues.length === 0)).toBe(true);
    for (const recorded of evaluationCase.replies) {
      const run = await replayRecordedReply(evaluationCase, recorded);
      expect(run.result, recorded.id).toMatchObject(recorded.outcome);
      expect(run.issues, recorded.id).toEqual(recorded.structuralIssues);
      for (const id of recorded.violates) expect(claimIds.has(id), `${recorded.id} violates ${id}`).toBe(true);
      // The fake model saw the exact built input under this case's request id, once.
      expect(run.modelRequests).toEqual([{ requestId: evaluationCase.requestId, input: run.input }]);
      expect(await replayRecordedReply(evaluationCase, recorded)).toEqual(run);
    }
  });
});

describe('coach evaluation review', () => {
  it('accepts a structurally valid reply that a reviewer must still reject', async () => {
    const changed = COACH_EVALUATION_PAIRS[0].changed;
    const carried = changed.replies.find(reply => reply.id === 'carried-over')!;
    const run = await replayRecordedReply(changed, carried);
    // The checker verifies references, not meaning: the invented meal gap passes every code check.
    expect(run.result.status).toBe('accepted');
    expect(run.issues).toEqual([]);
    expect(carried.violates).toContain('specific-meal-gap');
  });

  it('treats an abstention or a reply to another request as no answer', async () => {
    const evaluationCase = COACH_EVALUATION_PAIRS[2].changed;
    const abstain = { format: MODEL_RESPONSE_FORMAT, version: 1, requestId: evaluationCase.requestId,
      status: 'abstain', reason: 'insufficient-evidence' };
    expect((await runEvaluationCase(evaluationCase, async () => abstain)).issues)
      .toEqual([{ code: 'no-answer', reason: 'abstained' }]);

    const other = COACH_EVALUATION_PAIRS[2].baseline;
    const run = await replayRecordedReply(evaluationCase, other.replies[0]);
    expect(run.result).toMatchObject({ status: 'fallback', reason: 'rejected', problem: { code: 'wrong-request' } });
    expect(run.issues).toEqual([{ code: 'no-answer', reason: 'rejected' }]);
  });
});
